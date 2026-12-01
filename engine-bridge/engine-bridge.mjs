#!/usr/bin/env node
// Bastion engine bridge
// ---------------------
// Runs a UCI chess engine (Stockfish, Lc0, ...) on this machine and lets the
// Bastion app use it over a WebSocket, for example across your Tailscale
// network. One file, no dependencies, Node 18 or newer.
//
//   ENGINE_BRIDGE_TOKEN=some-long-secret \
//     node engine-bridge.mjs --host 100.101.102.103 --port 8765 -- /usr/local/bin/stockfish
//
// Everything after "--" is the engine command and its arguments.
//
// Safety:
// - Every connection must send the access token first. Without a token the
//   bridge generates one and prints it.
// - Only the UCI commands analysis needs are passed to the engine, with
//   limits. Options that touch files (log files, network weights paths,
//   tablebase paths) are refused, so a client can never make the engine read
//   or write files on this machine.
// - It listens on 127.0.0.1 unless you choose a host. Use your Tailscale IP
//   (100.x.y.z) to make it reachable only from your tailnet.

import { spawn } from "node:child_process";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { createServer } from "node:http";
import { createInterface } from "node:readline";
import { pathToFileURL } from "node:url";

const WS_GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";
const MAX_MESSAGE = 64 * 1024;

// ---------------------------------------------------------------- commands

const DEFAULT_LIMITS = { maxThreads: 64, maxHashMb: 4096, maxMultiPv: 5, maxMovetimeMs: 120_000, maxDepth: 99 };

/** Options a client may set, with how to check the value. Anything else is refused. */
function optionRule(name, limits) {
  const int = (min, max) => (v) => /^\d+$/.test(v) && Number(v) >= min && Number(v) <= max;
  switch (name.toLowerCase()) {
    case "multipv":
      return int(1, limits.maxMultiPv);
    case "threads":
      return int(1, limits.maxThreads);
    case "hash":
      return int(1, limits.maxHashMb);
    case "uci_showwdl":
    case "uci_limitstrength":
      return (v) => v === "true" || v === "false";
    case "uci_elo":
      return int(100, 4000);
    case "skill level":
      return int(0, 20);
    case "move overhead":
      return int(0, 5000);
    case "clear hash":
      return (v) => v === "";
    default:
      return null;
  }
}

const SQUARE_MOVE = /^[a-h][1-8][a-h][1-8][qrbn]?$/;
const FEN_FIELD = /^[pnbrqkPNBRQK1-8/]+$/;

/**
 * Checks one command from a client. Returns the command to send to the engine,
 * or null to drop it. Exported for tests.
 */
export function filterCommand(raw, limits = DEFAULT_LIMITS) {
  const line = String(raw).trim();
  if (!line || line.length > 4096 || /[\x00-\x1f]/.test(line)) return null;
  const t = line.split(/\s+/);
  switch (t[0]) {
    case "uci":
    case "isready":
    case "ucinewgame":
    case "stop":
    case "ponderhit":
      return t.length === 1 ? t[0] : null;

    case "setoption": {
      // setoption name <name words> [value <value words>]
      if (t[1] !== "name") return null;
      const vi = t.indexOf("value");
      const name = t.slice(2, vi < 0 ? undefined : vi).join(" ");
      const value = vi < 0 ? "" : t.slice(vi + 1).join(" ");
      const ok = optionRule(name, limits);
      if (!ok || !ok(value)) return null;
      return vi < 0 ? `setoption name ${name}` : `setoption name ${name} value ${value}`;
    }

    case "position": {
      let i = 1;
      const out = ["position"];
      if (t[1] === "startpos") {
        out.push("startpos");
        i = 2;
      } else if (t[1] === "fen") {
        const fen = t.slice(2, 8);
        if (fen.length !== 6 || !FEN_FIELD.test(fen[0]) || !/^[wb]$/.test(fen[1])) return null;
        if (!/^(-|[KQkqA-Ha-h]{1,4})$/.test(fen[2]) || !/^(-|[a-h][36])$/.test(fen[3])) return null;
        if (!/^\d+$/.test(fen[4]) || !/^\d+$/.test(fen[5])) return null;
        out.push("fen", ...fen);
        i = 8;
      } else return null;
      if (i < t.length) {
        if (t[i] !== "moves") return null;
        const moves = t.slice(i + 1);
        if (moves.length > 600 || !moves.every((m) => SQUARE_MOVE.test(m))) return null;
        out.push("moves", ...moves);
      }
      return out.join(" ");
    }

    case "go": {
      const out = ["go"];
      for (let i = 1; i < t.length; i++) {
        const key = t[i];
        const num = (max) => {
          const v = t[++i];
          return /^\d+$/.test(v ?? "") && Number(v) >= 1 && Number(v) <= max ? v : null;
        };
        if (key === "infinite") out.push("infinite");
        else if (key === "depth") {
          const v = num(limits.maxDepth);
          if (!v) return null;
          out.push("depth", v);
        } else if (key === "movetime") {
          const v = num(limits.maxMovetimeMs);
          if (!v) return null;
          out.push("movetime", v);
        } else if (key === "nodes") {
          const v = num(10_000_000_000);
          if (!v) return null;
          out.push("nodes", v);
        } else return null;
      }
      return out.join(" ");
    }

    default:
      return null;
  }
}

// --------------------------------------------------------------- websocket

function acceptKey(key) {
  return createHash("sha1").update(key + WS_GUID).digest("base64");
}

function frame(opcode, payload) {
  const len = payload.length;
  let header;
  if (len < 126) {
    header = Buffer.from([0x80 | opcode, len]);
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[0] = 0x80 | opcode;
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x80 | opcode;
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  return Buffer.concat([header, payload]);
}

/** A minimal RFC 6455 server connection: text messages, ping/pong, close. */
function wsConnection(socket, { onMessage, onClose }) {
  let buffer = Buffer.alloc(0);
  let fragments = [];
  let closed = false;

  const close = (code = 1000, reason = "") => {
    if (closed) return;
    closed = true;
    const body = Buffer.alloc(2 + Buffer.byteLength(reason));
    body.writeUInt16BE(code, 0);
    body.write(reason, 2);
    try {
      socket.write(frame(0x8, body));
    } catch {}
    socket.end();
    onClose(code, reason);
  };

  socket.on("data", (chunk) => {
    buffer = Buffer.concat([buffer, chunk]);
    while (buffer.length >= 2) {
      const fin = (buffer[0] & 0x80) !== 0;
      const opcode = buffer[0] & 0x0f;
      const masked = (buffer[1] & 0x80) !== 0;
      let len = buffer[1] & 0x7f;
      let offset = 2;
      if (len === 126) {
        if (buffer.length < 4) return;
        len = buffer.readUInt16BE(2);
        offset = 4;
      } else if (len === 127) {
        if (buffer.length < 10) return;
        const big = buffer.readBigUInt64BE(2);
        if (big > BigInt(MAX_MESSAGE)) return close(1009, "message too big");
        len = Number(big);
        offset = 10;
      }
      if (!masked) return close(1002, "client frames must be masked");
      if (len > MAX_MESSAGE) return close(1009, "message too big");
      if (buffer.length < offset + 4 + len) return;
      const mask = buffer.subarray(offset, offset + 4);
      const payload = Buffer.from(buffer.subarray(offset + 4, offset + 4 + len));
      for (let i = 0; i < payload.length; i++) payload[i] ^= mask[i % 4];
      buffer = buffer.subarray(offset + 4 + len);

      if (opcode === 0x8) return close(1000);
      if (opcode === 0x9) {
        if (socket.writable && !socket.destroyed) {
          try {
            socket.write(frame(0xa, payload));
          } catch {}
        }
        continue;
      }
      if (opcode === 0xa) continue;
      if (opcode === 0x1 || opcode === 0x0) {
        fragments.push(payload);
        const size = fragments.reduce((n, f) => n + f.length, 0);
        if (size > MAX_MESSAGE) return close(1009, "message too big");
        if (fin) {
          const text = Buffer.concat(fragments).toString("utf8");
          fragments = [];
          onMessage(text);
        }
        continue;
      }
      return close(1003, "unsupported data");
    }
  });
  socket.on("close", () => {
    if (!closed) {
      closed = true;
      onClose(1006, "");
    }
  });
  socket.on("error", () => socket.destroy());

  return {
    send: (text) => {
      if (!closed && socket.writable && !socket.destroyed) {
        try {
          socket.write(frame(0x1, Buffer.from(text, "utf8")));
        } catch {}
      }
    },
    close,
  };
}

// ------------------------------------------------------------------ bridge

function tokensMatch(a, b) {
  const ha = createHash("sha256").update(String(a)).digest();
  const hb = createHash("sha256").update(String(b)).digest();
  return timingSafeEqual(ha, hb);
}

/**
 * Starts the bridge. Returns { port, close() }. Exported so tests can run it.
 * Options: host, port, token, engine: [command, ...args], maxClients,
 * allowedOrigins (array, empty = any), limits, log.
 */
export function startBridge(options) {
  const {
    host = "127.0.0.1",
    port = 8765,
    token,
    engine,
    maxClients = 2,
    allowedOrigins = [],
    limits = DEFAULT_LIMITS,
    // Commands from whoever starts the bridge (not from clients), sent to each engine as it starts, e.g. a tablebase folder.
    initCommands = [],
    log = (msg) => console.log(`[bridge] ${msg}`),
  } = options;
  if (!token || token.length < 16) throw new Error("A token of at least 16 characters is required.");
  if (!engine?.length) throw new Error("No engine command given.");

  let clients = 0;
  const server = createServer((req, res) => {
    res.writeHead(426, { "content-type": "text/plain" });
    res.end("Bastion engine bridge. Connect with a WebSocket.\n");
  });

  const sockets = new Set();
  server.on("upgrade", (req, socket) => {
    socket.on("error", () => socket.destroy());
    sockets.add(socket);
    socket.on("close", () => sockets.delete(socket));
    const key = req.headers["sec-websocket-key"];
    const origin = req.headers.origin ?? "";
    const reject = (status, text) => {
      if (socket.writable && !socket.destroyed) {
        try {
          socket.end(`HTTP/1.1 ${status} ${text}\r\nConnection: close\r\n\r\n`);
        } catch {}
      }
    };
    if (String(req.headers.upgrade).toLowerCase() !== "websocket" || typeof key !== "string") return reject(400, "Bad Request");
    if (allowedOrigins.length && !allowedOrigins.includes(origin)) {
      log(`refused connection from origin ${origin || "(none)"}`);
      return reject(403, "Forbidden");
    }
    try {
      socket.write(
        "HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n" +
          `Sec-WebSocket-Accept: ${acceptKey(key)}\r\n\r\n`,
      );
    } catch {
      socket.destroy();
      return;
    }
    socket.setNoDelay(true);

    const peer = `${req.socket.remoteAddress}`;
    let child = null;
    let rl = null;
    let authed = false;
    let pending = [];
    let flushTimer = null;

    const flush = () => {
      flushTimer = null;
      if (pending.length) ws.send(pending.join("\n"));
      pending = [];
    };

    const ws = wsConnection(socket, {
      onMessage(text) {
        if (!authed) {
          const [cmd, ...rest] = text.trim().split(" ");
          if (cmd !== "auth" || !tokensMatch(rest.join(" "), token)) {
            log(`wrong token from ${peer}`);
            return ws.close(4001, "unauthorized");
          }
          if (clients >= maxClients) return ws.close(4003, "busy");
          authed = true;
          clients++;
          clearTimeout(authTimer);
          child = spawn(engine[0], engine.slice(1), { stdio: ["pipe", "pipe", "ignore"], windowsHide: true });
          child.on("error", (e) => {
            log(`engine failed to start: ${e.message}`);
            ws.close(1011, "engine failed to start");
          });
          child.on("exit", () => ws.close(1011, "engine exited"));
          child.stdin.on("error", () => {});
          for (const c of initCommands) {
            if (child.stdin.writable && !child.stdin.destroyed) child.stdin.write(`${c}\n`);
          }
          rl = createInterface({ input: child.stdout });
          rl.on("line", (line) => {
            pending.push(line);
            if (pending.length >= 200) flush();
            else flushTimer ??= setTimeout(flush, 15);
          });
          log(`client connected from ${peer} (${clients}/${maxClients})`);
          ws.send("authok");
          return;
        }
        for (const raw of text.split("\n")) {
          const cmd = filterCommand(raw, limits);
          if (cmd) {
            if (child && child.exitCode === null && child.stdin.writable && !child.stdin.destroyed) {
              try {
                child.stdin.write(cmd + "\n");
              } catch {}
            }
          } else if (raw.trim()) ws.send(`info string bridge: refused "${raw.trim().slice(0, 60)}"`);
        }
      },
      onClose() {
        clearTimeout(authTimer);
        if (flushTimer) clearTimeout(flushTimer);
        if (rl) {
          rl.close();
          rl = null;
        }
        if (authed) {
          clients--;
          log(`client from ${peer} left (${clients}/${maxClients})`);
        }
        if (child && child.exitCode === null) {
          if (child.stdin.writable && !child.stdin.destroyed) {
            try {
              child.stdin.write("quit\n");
            } catch {}
          }
          setTimeout(() => child.exitCode === null && child.kill(), 1000).unref();
        }
      },
    });
    const authTimer = setTimeout(() => !authed && ws.close(4001, "no token sent"), 5000);
  });

  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, host, () => {
      server.removeListener("error", reject);
      server.on("error", (e) => log(`server error: ${e.message}`));
      const actual = server.address().port;
      resolve({
        port: actual,
        // Closing also drops open connections (each one's engine is then told to quit), so it never waits on a client.
        close: () =>
          new Promise((r) => {
            server.close(() => r());
            for (const s of sockets) s.destroy();
          }),
      });
    });
  });
}

// --------------------------------------------------------------------- CLI

function parseArgs(argv) {
  const sep = argv.indexOf("--");
  const flags = sep < 0 ? argv : argv.slice(0, sep);
  const engine = sep < 0 ? [] : argv.slice(sep + 1);
  const opts = { engine, allowedOrigins: [], limits: { ...DEFAULT_LIMITS } };
  for (let i = 0; i < flags.length; i++) {
    const f = flags[i];
    if (f === "--help" || f === "-h") {
      opts.help = true;
      continue;
    }
    const v = flags[++i];
    if (v === undefined) throw new Error(`${f} needs a value`);
    switch (f) {
      case "--host":
        opts.host = v;
        break;
      case "--port":
        opts.port = Number(v);
        break;
      case "--max-clients":
        opts.maxClients = Number(v);
        break;
      case "--allow-origin":
        opts.allowedOrigins.push(v);
        break;
      case "--max-threads":
        opts.limits.maxThreads = Number(v);
        break;
      case "--max-hash":
        opts.limits.maxHashMb = Number(v);
        break;
      case "--syzygy":
        opts.syzygy = v;
        break;
      default:
        throw new Error(`Unknown option ${f}`);
    }
  }
  return opts;
}

async function main() {
  let opts;
  try {
    opts = parseArgs(process.argv.slice(2));
  } catch (e) {
    console.error(e.message);
    process.exit(2);
  }
  if (opts.help || opts.engine.length === 0) {
    console.log(`Usage: ENGINE_BRIDGE_TOKEN=<secret> node engine-bridge.mjs [options] -- <engine command> [engine args]

Options:
  --host <ip>            Address to listen on (default 127.0.0.1). Use your Tailscale IP.
  --port <n>             Port (default 8765)
  --max-clients <n>      Simultaneous connections, each gets its own engine (default 2)
  --max-threads <n>      Highest Threads value a client may set (default 64)
  --max-hash <mb>        Highest Hash value a client may set (default 4096)
  --syzygy <dir>         Syzygy tablebase folder passed to the engine via SyzygyPath
  --allow-origin <url>   Only accept browsers from this origin (repeatable)`);
    process.exit(opts.help ? 0 : 2);
  }
  let token = process.env.ENGINE_BRIDGE_TOKEN;
  if (!token) {
    token = randomBytes(18).toString("base64url");
    console.log(`No ENGINE_BRIDGE_TOKEN set. Using this token for this run:\n\n  ${token}\n`);
  }
  const initCommands = opts.syzygy ? [`setoption name SyzygyPath value ${opts.syzygy}`] : [];
  const { port } = await startBridge({ ...opts, token, initCommands });
  const host = opts.host ?? "127.0.0.1";
  console.log(`[bridge] ${opts.engine.join(" ")}`);
  console.log(`[bridge] listening on ws://${host}:${port}`);
  if (host === "127.0.0.1") console.log("[bridge] only this machine can connect. Pass --host <tailscale-ip> to share it.");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();

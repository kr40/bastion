import "server-only";
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, readdirSync, statSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { createInterface } from "node:readline";
import { startBridge } from "../../engine-bridge/engine-bridge.mjs";
import type { LocalEngine } from "@/lib/engine/config";

interface Running {
  signature: string;
  port: number;
  host: string;
  token: string;
  close: () => Promise<void>;
}

// Kept on globalThis so a dev-server reload doesn't leave orphaned bridges behind.
const g = globalThis as unknown as {
  __outpostLocalEngines?: Map<string, Running>;
  __outpostLocalEnginesStarting?: Map<string, Promise<{ url: string; token: string }>>;
};
const running = (g.__outpostLocalEngines ??= new Map());
const starting = (g.__outpostLocalEnginesStarting ??= new Map());

const LIMITS = { maxThreads: 512, maxHashMb: 65536, maxMultiPv: 5, maxMovetimeMs: 3_600_000, maxDepth: 99 };

/** How to run an engine file: a JavaScript build (like the bundled Stockfish) runs under Node, anything else directly. */
export function engineCommand(file: string): string[] {
  return /\.[cm]?js$/i.test(file) ? [process.execPath, file] : [file];
}

/** Checks the program exists and is a file; returns a plain-language problem, or null. */
export function checkPath(file: string): string | null {
  if (!path.isAbsolute(file)) return "Give the full path to the engine program, starting from the drive or /.";
  try {
    const st = statSync(file);
    if (!st.isFile()) return "That path is a folder, not a program.";
  } catch {
    return "There's no file at that path.";
  }
  return null;
}

/**
 * Starts (or reuses) a bridge for a local engine and returns how the browser
 * reaches it. The bridge listens on this computer only, unless Bastion was
 * opened from another device, in which case it listens on 0.0.0.0 (still behind
 * a fresh random token). When served behind HTTPS (e.g. `tailscale serve`),
 * returns `wss://` (or `OUTPOST_BRIDGE_PUBLIC_URL`) so browsers never hit
 * mixed-content errors.
 */
export async function ensureLocalBridge(e: LocalEngine, requestHost: string, opts?: { secure?: boolean }): Promise<{ url: string; token: string }> {
  const problem = checkPath(e.path);
  if (problem) throw new Error(problem);
  const hostname = requestHost.split(",")[0].trim().replace(/:\d+$/, "").replace(/^\[|\]$/g, "");
  const loopback = hostname === "localhost" || hostname === "127.0.0.1" || hostname === "::1";
  const urlHost = loopback ? "127.0.0.1" : hostname.includes(":") ? `[${hostname}]` : hostname;
  const proto = !loopback && opts?.secure ? "wss" : "ws";
  const publicOverride = !loopback ? (process.env.BASTION_BRIDGE_PUBLIC_URL ?? process.env.OUTPOST_BRIDGE_PUBLIC_URL)?.trim().replace(/\/+$/, "") : undefined;
  const formatUrl = (port: number) => publicOverride || `${proto}://${urlHost}:${port}`;
  const bind = loopback || opts?.secure ? "127.0.0.1" : "0.0.0.0";
  const baseSig = [e.path, e.syzygy ?? ""].join("|");
  const canReuse = (b: { signature: string; host: string }) => b.signature === baseSig && (bind === "127.0.0.1" || b.host === "0.0.0.0");
  const have = running.get(e.id);
  if (have && canReuse(have)) return { url: formatUrl(have.port), token: have.token };
  // Deduplicate concurrent start calls for the same engine so we never leak an extra bridge server.
  const inflight = starting.get(e.id);
  if (inflight) return inflight;
  const job = (async () => {
    const existing = running.get(e.id);
    if (existing && canReuse(existing)) {
      return { url: formatUrl(existing.port), token: existing.token };
    }
    if (existing) {
      running.delete(e.id);
      await existing.close().catch(() => {});
    }
    const envPort = Number(process.env.BASTION_BRIDGE_PORT ?? process.env.OUTPOST_BRIDGE_PORT) || 0;
    // If a pinned bridge port (e.g. 8765 behind Tailscale Serve) is held by a previously active
    // local engine, stop that bridge so the newly selected engine cleanly takes over the proxied port.
    if (envPort > 0) {
      for (const [otherId, other] of [...running.entries()]) {
        if (otherId !== e.id && other.port === envPort) {
          running.delete(otherId);
          await other.close().catch(() => {});
        }
      }
    }
    const fixedPort = envPort;
    const token = randomBytes(24).toString("hex");
    const initCommands = e.syzygy && existsSync(e.syzygy) ? [`setoption name SyzygyPath value ${e.syzygy}`] : [];
    const bridge = await startBridge({
      host: bind,
      port: fixedPort,
      token,
      engine: engineCommand(e.path),
      maxClients: 4,
      limits: LIMITS,
      initCommands,
      log: () => {},
    });
    running.set(e.id, { signature: baseSig, port: bridge.port, host: bind, token, close: bridge.close });
    return { url: formatUrl(bridge.port), token };
  })();
  starting.set(e.id, job);
  try {
    return await job;
  } finally {
    if (starting.get(e.id) === job) starting.delete(e.id);
  }
}

export async function stopLocalBridge(id: string) {
  const have = running.get(id);
  if (!have) return;
  running.delete(id);
  await have.close().catch(() => {});
}

export async function stopAllLocalBridges() {
  const all = [...running.values()];
  running.clear();
  await Promise.all(all.map((b) => b.close().catch(() => {})));
}

/** Starts the program, asks it "uci", and reports its name and options. Stops it again within a few seconds. */
export function probeEngine(file: string, timeoutMs = 6000): Promise<{ name: string | null; author: string | null; options: string[] }> {
  const problem = checkPath(file);
  if (problem) return Promise.reject(new Error(problem));
  return new Promise((resolve, reject) => {
    let name: string | null = null;
    let author: string | null = null;
    const options: string[] = [];
    let done = false;
    const [cmd, ...args] = engineCommand(file);
    const child = spawn(cmd, args, { stdio: ["pipe", "pipe", "ignore"], windowsHide: true });
    child.stdin.on("error", () => {});
    const rl = createInterface({ input: child.stdout });
    const finish = (err?: Error) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      rl.close();
      try {
        if (child.stdin.writable && !child.stdin.destroyed) child.stdin.write("quit\n");
      } catch {}
      setTimeout(() => child.exitCode === null && child.kill(), 500).unref();
      if (err) reject(err);
      else resolve({ name, author, options });
    };
    const timer = setTimeout(() => finish(new Error("The program started but didn't answer as a UCI chess engine.")), timeoutMs);
    child.on("error", (e) => finish(new Error(`Couldn't start it: ${e.message}`)));
    child.on("exit", (code) => finish(new Error(`The program exited (code ${code ?? "unknown"}) before answering as a UCI chess engine.`)));
    rl.on("line", (line) => {
      if (line.startsWith("id name ")) name = line.slice(8).trim();
      else if (line.startsWith("id author ")) author = line.slice(10).trim();
      else if (line.startsWith("option name ")) options.push(line.slice(12).split(" type ")[0]);
      else if (line.trim() === "uciok") finish();
    });
    child.stdin.write("uci\n");
  });
}

const ENGINE_NAME = /^(stockfish|lc0|leela|komodo|dragon|berserk|ethereal|rubichess|koivisto|obsidian|caissa|torch|igel|seer|clover|alexandria|viridithas|rofchade|arasan|fritz|houdini|shredder)[\w.\-]*?(\.exe)?$/i;

/** Engine programs in the usual places: on the PATH, and in common download and program folders (a couple of levels deep). */
export function findEngines(): string[] {
  const found = new Set<string>();
  // The full Stockfish 19 that ships with Bastion (stronger than the browser's lite one), run under Node.
  const bundled = path.join(process.cwd(), "node_modules", "stockfish", "bin", "stockfish-19-single.js");
  if (existsSync(bundled)) found.add(bundled);
  const win = process.platform === "win32";
  const isProgram = (file: string) => {
    const base = path.basename(file);
    if (!ENGINE_NAME.test(base)) return false;
    if (win) return base.toLowerCase().endsWith(".exe");
    if (/\.(txt|md|nnue|pb|gz|zip|json|html?)$/i.test(base)) return false;
    try {
      return (statSync(file).mode & 0o111) !== 0;
    } catch {
      return false;
    }
  };
  const scan = (dir: string, depth: number) => {
    if (found.size >= 30) return;
    let entries: import("node:fs").Dirent[];
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const d of entries) {
      const full = path.join(dir, d.name);
      if (d.isFile() && isProgram(full)) found.add(full);
      else if (d.isDirectory() && depth > 0 && !d.name.startsWith(".") && d.name !== "node_modules") scan(full, depth - 1);
    }
  };
  for (const dir of (process.env.PATH ?? "").split(path.delimiter)) if (dir) scan(dir, 0);
  const home = os.homedir();
  const places = [
    path.join(home, "Downloads"),
    path.join(home, "Desktop"),
    path.join(home, "Documents"),
    path.join(home, "chess"),
    path.join(home, "Documents", "ChessBase", "Engines"),
    path.join(home, "Documents", "ChessBase", "Engines.uci"),
    ...(win ? [process.env.ProgramFiles, process.env["ProgramFiles(x86)"], "C:\\Engines", "C:\\Chess"].filter((x): x is string => !!x) : ["/usr/games", "/usr/local/bin", "/opt/homebrew/bin"]),
  ];
  for (const p of places) scan(p, 3);
  return [...found].slice(0, 30);
}

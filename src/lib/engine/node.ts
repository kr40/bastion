import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { createInterface } from "node:readline";
import type { Engine, EngineTransport } from "./types";
import { UciEngine } from "./uci-engine";

export type NodeFlavor = "lite-single" | "lite" | "single";

/** Path to a Stockfish build in node_modules, whether or not this code has been bundled. */
function findEngineFile(flavor: NodeFlavor): string {
  const file = `stockfish-19-${flavor}.js`;
  const candidates: string[] = [];
  try {
    const require = createRequire(import.meta.url);
    candidates.push(path.join(path.dirname(require.resolve("stockfish/package.json")), "bin", file));
  } catch {}
  candidates.push(path.join(process.cwd(), "node_modules", "stockfish", "bin", file));
  const found = candidates.find((c) => existsSync(c));
  if (!found) throw new Error(`Couldn't find ${file}. Run npm install.`);
  return found;
}

function spawnUciProcess(command: string, args: string[], setup: string[]): Engine {
  const child = spawn(command, args, { stdio: ["pipe", "pipe", "ignore"], windowsHide: true });

  let listener: (line: string) => void = () => {};
  let closeListener: (reason: string) => void = () => {};
  // Prevent unhandled EPIPE / ERR_STREAM_DESTROYED crashes if the child exits right before a write.
  child.stdin.on("error", () => {});
  const rl = createInterface({ input: child.stdout });
  rl.on("line", (line) => listener(line));
  child.on("exit", (code) => {
    rl.close();
    closeListener(`engine process exited (${code ?? "signal"})`);
  });
  child.on("error", (e) => {
    rl.close();
    closeListener(e.message);
  });

  const safeWrite = (text: string) => {
    if (child.exitCode === null && child.stdin.writable && !child.stdin.destroyed) {
      try {
        child.stdin.write(text);
      } catch {}
    }
  };

  const transport: EngineTransport = {
    send: (cmd) => safeWrite(cmd + "\n"),
    onLine: (l) => {
      listener = l;
    },
    onClose: (l) => {
      closeListener = l;
    },
    terminate: () => {
      rl.close();
      if (child.exitCode === null) {
        safeWrite("quit\n");
        setTimeout(() => child.exitCode === null && child.kill(), 500).unref();
      }
    },
  };
  return new UciEngine(transport, setup);
}

/**
 * Stockfish 19 for scripts and server-side batch analysis. It runs in its own
 * child process so a long search never blocks the web server's event loop.
 * Same npm package and same UciEngine as the browser.
 */
export function createNodeEngine(
  flavor: NodeFlavor = "lite-single",
  { threads, hashMb = 64 }: { threads?: number; hashMb?: number } = {},
): Engine {
  const enginePath = findEngineFile(flavor);
  const setup = [`setoption name Hash value ${hashMb}`];
  if (threads && flavor === "lite") setup.push(`setoption name Threads value ${threads}`);
  return spawnUciProcess(process.execPath, [enginePath], setup);
}

/** Runs a user-configured UCI engine binary (e.g. native Stockfish .exe) directly as a child process for server-side analysis. */
export function createLocalProcessEngine(
  file: string,
  { threads, hashMb = 128, syzygy }: { threads?: number; hashMb?: number; syzygy?: string } = {},
): Engine {
  const isJs = /\.[cm]?js$/i.test(file);
  const setup: string[] = [];
  if (threads && threads >= 1) setup.push(`setoption name Threads value ${threads}`);
  if (hashMb && hashMb >= 1) setup.push(`setoption name Hash value ${hashMb}`);
  if (syzygy && existsSync(/*turbopackIgnore: true*/ syzygy)) setup.push(`setoption name SyzygyPath value ${syzygy}`);
  return spawnUciProcess(isJs ? process.execPath : file, isJs ? [file] : [], setup);
}

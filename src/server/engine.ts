import "server-only";
import { type ChildProcessWithoutNullStreams, spawn } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, statSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import readline from "node:readline";

/**
 * The Rust database engine (engine/), run as a helper process and spoken to
 * with one JSON object per line on stdin and stdout. Started on the first
 * request, restarted if it stops, and checked for the protocol version it
 * speaks. The built program is copied to a temporary folder before it runs,
 * so `npm run engine:build` can replace it while the app is up; the new build
 * is picked up on the next request.
 */

import { dataPath } from "./paths";

export const ENGINE_PROTOCOL = 1;

const EXE =
  process.env.BASTION_ENGINE_BIN ??
  process.env.OUTPOST_ENGINE_BIN ??
  path.join(/*turbopackIgnore: true*/ process.cwd(), "engine", "target", "release", process.platform === "win32" ? "bastion-engine.exe" : "bastion-engine");
/** Where reference databases live. Read each time the engine starts (not when this module loads), so tests can point it elsewhere. */
export const refdbDir = () => path.resolve(/*turbopackIgnore: true*/ process.env.BASTION_REFDB_DIR ?? process.env.OUTPOST_REFDB_DIR ?? dataPath("refdb"));

export class EngineUnavailable extends Error {}

type Pending = { resolve: (v: unknown) => void; reject: (e: Error) => void; timer: NodeJS.Timeout };

interface State {
  proc: ChildProcessWithoutNullStreams | null;
  build: string | null;
  ready: Promise<void> | null;
  pending: Map<number, Pending>;
  nextId: number;
  failures: number[];
  problem: string | null;
}

const g = globalThis as unknown as { __outpostEngine?: State };
const state: State = (g.__outpostEngine ??= { proc: null, build: null, ready: null, pending: new Map(), nextId: 1, failures: [], problem: null });

/** Size and time of the built program: changes whenever it's rebuilt. */
function buildStamp(): string | null {
  try {
    const s = statSync(EXE);
    return `${s.size}-${Math.floor(s.mtimeMs)}`;
  } catch {
    return null;
  }
}

function stop(reason: string) {
  const p = state.proc;
  state.proc = null;
  state.ready = null;
  for (const [, w] of state.pending) {
    clearTimeout(w.timer);
    w.reject(new EngineUnavailable(reason));
  }
  state.pending.clear();
  if (p && p.exitCode === null) {
    p.stdin.end();
    setTimeout(() => p.exitCode === null && p.kill(), 3000).unref();
  }
}

function start(): Promise<void> {
  const stamp = buildStamp();
  if (!stamp) {
    state.problem = "The database engine isn't built yet. Install Rust (rustup.rs), then run npm run engine:build.";
    return Promise.reject(new EngineUnavailable(state.problem));
  }
  // Too many crashes in a short time: stop trying until the build changes.
  const now = Date.now();
  state.failures = state.failures.filter((t) => now - t < 60_000);
  if (state.failures.length >= 5 && state.build === stamp) {
    return Promise.reject(new EngineUnavailable(state.problem ?? "The database engine keeps stopping. Check the server log."));
  }

  const dir = path.join(os.tmpdir(), "outpost-engine");
  mkdirSync(dir, { recursive: true });
  const runCopy = path.join(dir, `outpost-engine-${stamp}${process.platform === "win32" ? ".exe" : ""}`);
  if (!existsSync(runCopy)) copyFileSync(EXE, runCopy);
  const dataDir = refdbDir();
  mkdirSync(dataDir, { recursive: true });

  const proc = spawn(runCopy, ["serve", "--data", dataDir], { stdio: ["pipe", "pipe", "pipe"], windowsHide: true });
  state.proc = proc;
  state.build = stamp;
  state.problem = null;

  proc.stdin.on("error", () => {});
  const outRl = readline.createInterface({ input: proc.stdout });
  const errRl = readline.createInterface({ input: proc.stderr });
  outRl.on("line", (line) => {
    let msg: { rid?: number; ok?: boolean; result?: unknown; error?: string };
    try {
      msg = JSON.parse(line);
    } catch {
      return;
    }
    const w = typeof msg.rid === "number" ? state.pending.get(msg.rid) : undefined;
    if (!w) return;
    state.pending.delete(msg.rid!);
    clearTimeout(w.timer);
    if (msg.ok) w.resolve(msg.result);
    else w.reject(new Error(msg.error ?? "The engine couldn't do that."));
  });
  errRl.on("line", (line) => console.warn(`[engine] ${line}`));
  proc.on("error", (e) => {
    outRl.close();
    errRl.close();
    state.problem = `The database engine couldn't start: ${e.message}`;
    state.failures.push(Date.now());
    if (state.proc === proc) stop(state.problem);
  });
  proc.on("exit", (code) => {
    outRl.close();
    errRl.close();
    if (state.proc !== proc) return;
    state.failures.push(Date.now());
    state.problem = `The database engine stopped (exit code ${code}). It restarts on the next request.`;
    stop(state.problem);
  });

  return send<{ version: string; protocol: number }>("hello", {}, 10_000, proc).then(
    (h) => {
      if (h.protocol !== ENGINE_PROTOCOL) {
        state.problem = `The database engine is a different version (protocol ${h.protocol}, the app needs ${ENGINE_PROTOCOL}). Run npm run engine:build.`;
        stop(state.problem);
        throw new EngineUnavailable(state.problem);
      }
    },
    (e) => {
      if (state.proc === proc) stop((e as Error).message);
      throw e;
    },
  );
}

function send<T>(op: string, params: Record<string, unknown>, timeoutMs: number, proc: ChildProcessWithoutNullStreams): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    if (proc.exitCode !== null || !proc.stdin.writable || proc.stdin.destroyed) {
      reject(new EngineUnavailable("The database engine isn't accepting requests."));
      return;
    }
    const id = state.nextId++;
    const timer = setTimeout(() => {
      state.pending.delete(id);
      reject(new Error(`The database engine took too long to answer (${op}).`));
    }, timeoutMs);
    state.pending.set(id, { resolve: resolve as (v: unknown) => void, reject, timer });
    try {
      proc.stdin.write(`${JSON.stringify({ ...params, rid: id, op })}\n`);
    } catch (e) {
      clearTimeout(timer);
      state.pending.delete(id);
      reject(new EngineUnavailable((e as Error).message));
    }
  });
}

/** Sends one request to the engine, starting (or restarting) it first if needed. */
export async function engine<T>(op: string, params: Record<string, unknown> = {}, timeoutMs = 60_000): Promise<T> {
  const stamp = buildStamp();
  // A new build: switch to it.
  if (state.proc && stamp && stamp !== state.build) stop("Switching to the new engine build.");
  if (!state.proc || !state.ready) {
    state.ready = start();
    state.ready.catch(() => {
      state.ready = null;
    });
  }
  await state.ready;
  if (!state.proc) throw new EngineUnavailable(state.problem ?? "The database engine isn't running.");
  return send<T>(op, params, timeoutMs, state.proc);
}

/** Whether the engine can be used, and if not, why, in words for the screen. */
export async function engineStatus(): Promise<{ available: boolean; version?: string; message?: string }> {
  try {
    const h = await engine<{ version: string }>("hello", {}, 10_000);
    return { available: true, version: h.version };
  } catch (e) {
    return { available: false, message: (e as Error).message };
  }
}

/** Stops the engine (tests, shutdown). Imports carry on next time it starts. */
export function stopEngine() {
  stop("The engine was stopped.");
}

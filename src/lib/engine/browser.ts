"use client";

import type { Engine, EngineTransport } from "./types";
import { UciEngine } from "./uci-engine";

/**
 * Stockfish 19 in a Web Worker. Files are copied into /public/engine by
 * scripts/copy-engine.mjs. The multi-threaded build needs cross-origin
 * isolation (headers in next.config.ts); without it we use the
 * single-threaded build, which needs nothing special.
 */
function workerTransport(url: string): EngineTransport {
  const worker = new Worker(url);
  let closeListener: (reason: string) => void = () => {};
  worker.onerror = (e) => closeListener(e.message || "browser engine worker crashed");
  worker.onmessageerror = () => closeListener("browser engine message error");
  return {
    send: (cmd) => worker.postMessage(cmd),
    onLine: (listener) => {
      worker.onmessage = (e: MessageEvent) => {
        if (typeof e.data === "string") listener(e.data);
      };
    },
    onClose: (l) => {
      closeListener = l;
    },
    terminate: () => worker.terminate(),
  };
}

let shared: Engine | null = null;

/** One engine per tab, shared by every board on the page. */
export function getBrowserEngine(): Engine {
  if (shared?.alive) return shared;
  const threaded = typeof crossOriginIsolated !== "undefined" && crossOriginIsolated;
  const threads = threaded ? Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 1)) : 1;
  const file = threaded ? "stockfish-19-lite.js" : "stockfish-19-lite-single.js";
  const setup = [`setoption name Hash value 32`];
  if (threaded) setup.push(`setoption name Threads value ${threads}`);
  shared = new UciEngine(workerTransport(`/engine/${file}`), setup);
  return shared;
}

/** Stops the shared browser engine only if it was already started (never spawns one on unmount). */
export function stopBrowserEngineIfRunning() {
  if (shared?.alive) shared.stop();
}

const sides = new Map<string, Engine>();

/**
 * A small single-threaded engine of its own for a job that runs beside the main analysis (the threat,
 * the evaluation graph). A new search on an engine stops its last one, so each job gets its own.
 */
export function getSideEngine(job: string): Engine {
  let e = sides.get(job);
  if (!e || !e.alive) {
    e = new UciEngine(workerTransport("/engine/stockfish-19-lite-single.js"), ["setoption name Hash value 16"]);
    sides.set(job, e);
  }
  return e;
}

export function engineDescription(): string {
  const threaded = typeof crossOriginIsolated !== "undefined" && crossOriginIsolated;
  return threaded ? "Stockfish 19 (lite, multi-threaded)" : "Stockfish 19 (lite)";
}

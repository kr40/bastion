import { sideToMove } from "@/lib/chess/position";
import type { AnalysisOptions, AnalysisUpdate, Engine, EngineTransport } from "./types";
import { parseInfo, toWhiteView, type ScoredLine } from "./uci";

interface Search {
  id: number;
  fen: string;
  lines: Map<number, ScoredLine>;
  depth: number;
  onUpdate?: (u: AnalysisUpdate) => void;
  resolve: (u: AnalysisUpdate | null) => void;
  superseded: boolean;
}

function deferred() {
  let resolve!: () => void;
  let reject!: (e: Error) => void;
  const promise = new Promise<void>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

export class EngineDisconnectedError extends Error {
  constructor(reason: string) {
    super(`Engine disconnected: ${reason}`);
  }
}

/**
 * Drives any UCI engine over a transport. Only one search runs at a time; a
 * new request stops the current search and waits for its `bestmove` before
 * starting, so output from two positions can never be mixed up. If the
 * transport drops, pending work finishes with null and later calls throw
 * EngineDisconnectedError so callers can fall back to another engine.
 */
export class UciEngine implements Engine {
  name: string | null = null;
  alive = true;
  private ready: Promise<void>;
  private search: Search | null = null;
  private idle = deferred();
  private seq = 0;
  private multiPv = 1;
  private closeReason = "";
  private failAll: (reason: string) => void;

  constructor(
    private transport: EngineTransport,
    private setup: string[] = [],
  ) {
    const uciok = deferred();
    const readyok = deferred();
    // Prevent unhandled rejections if the transport closes before readyok is awaited.
    uciok.promise.catch(() => {});
    readyok.promise.catch(() => {});
    this.idle.resolve();
    transport.onLine((line) => {
      if (line === "uciok") uciok.resolve();
      else if (line === "readyok") readyok.resolve();
      else if (line.startsWith("id name ")) this.name = line.slice(8).trim();
      else this.handle(line);
    });
    this.failAll = (reason: string) => {
      if (!this.alive && this.closeReason) return;
      this.alive = false;
      this.closeReason = reason;
      const err = new EngineDisconnectedError(reason);
      uciok.reject(err);
      readyok.reject(err);
      const s = this.search;
      this.search = null;
      s?.resolve(null);
      this.idle.resolve();
    };
    transport.onClose?.((reason) => this.failAll(reason));
    this.ready = (async () => {
      transport.send("uci");
      await uciok.promise;
      for (const cmd of this.setup) transport.send(cmd);
      transport.send("isready");
      await readyok.promise;
    })();
    // Avoid unhandled rejections when nobody awaits readiness.
    this.ready.catch(() => {});
  }

  whenReady() {
    return this.ready;
  }

  async analyse(fen: string, options: AnalysisOptions, onUpdate?: (u: AnalysisUpdate) => void) {
    const id = ++this.seq;
    await this.ready;
    if (!this.alive) throw new EngineDisconnectedError(this.closeReason);
    if (this.search) {
      this.search.superseded = true;
      this.transport.send("stop");
    }
    await this.idle.promise;
    if (id !== this.seq) return null;
    if (!this.alive) throw new EngineDisconnectedError(this.closeReason);

    const multiPv = options.multiPv ?? 1;
    if (multiPv !== this.multiPv) {
      this.transport.send(`setoption name MultiPV value ${multiPv}`);
      this.multiPv = multiPv;
    }

    this.idle = deferred();
    return new Promise<AnalysisUpdate | null>((resolve) => {
      this.search = { id, fen, lines: new Map(), depth: 0, onUpdate, resolve, superseded: false };
      this.transport.send(`position fen ${fen}`);
      const parts = ["go"];
      if (options.depth) parts.push("depth", String(options.depth));
      if (options.movetime) parts.push("movetime", String(options.movetime));
      if (!options.depth && !options.movetime) parts.push("depth", "18");
      this.transport.send(parts.join(" "));
    });
  }

  stop() {
    if (this.search && this.alive) this.transport.send("stop");
  }

  destroy() {
    this.stop();
    this.failAll("engine destroyed");
    this.transport.terminate();
  }

  private snapshot(s: Search, done: boolean): AnalysisUpdate {
    const lines = [...s.lines.values()].sort((a, b) => a.multipv - b.multipv);
    return { fen: s.fen, depth: s.depth, lines, done };
  }

  private handle(line: string) {
    const s = this.search;
    if (!s) return;
    if (line.startsWith("bestmove")) {
      this.search = null;
      s.resolve(s.superseded ? null : this.snapshot(s, true));
      if (!s.superseded) s.onUpdate?.(this.snapshot(s, true));
      this.idle.resolve();
      return;
    }
    if (s.superseded) return;
    const info = parseInfo(line);
    if (!info || info.bound || info.pv.length === 0) return;
    s.lines.set(info.multipv, toWhiteView(info, sideToMove(s.fen)));
    // A new depth for the main line drops lines from shallower depths.
    if (info.multipv === 1 && info.depth > s.depth) {
      s.depth = info.depth;
      for (const [k, l] of s.lines) if (k !== 1 && l.depth < info.depth - 1) s.lines.delete(k);
    }
    s.onUpdate?.(this.snapshot(s, false));
  }
}

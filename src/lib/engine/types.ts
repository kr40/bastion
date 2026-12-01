import type { ScoredLine } from "./uci";

/** How the engine talks: send UCI commands, receive output lines. */
export interface EngineTransport {
  send(command: string): void;
  onLine(listener: (line: string) => void): void;
  /** For transports that can drop (network): called once when the connection ends. */
  onClose?(listener: (reason: string) => void): void;
  terminate(): void;
}

export interface AnalysisOptions {
  /** Stop at this depth. */
  depth?: number;
  /** Or after this many milliseconds, whichever comes first. */
  movetime?: number;
  /** Number of best lines to report. */
  multiPv?: number;
}

export interface AnalysisUpdate {
  fen: string;
  /** Deepest depth for which the main line has been reported. */
  depth: number;
  /** Lines in White's view, best first. */
  lines: ScoredLine[];
  /** True once the engine has finished (or been stopped) on this position. */
  done: boolean;
}

/**
 * The one engine interface the app uses. Implementations: a browser Web Worker
 * (live boards) and Node (scripts, server-side batch analysis). See PLAN.md 4.
 */
export interface Engine {
  /**
   * Analyses a position, calling onUpdate as lines arrive. A new call
   * supersedes any running analysis; the superseded call resolves with null.
   */
  analyse(fen: string, options: AnalysisOptions, onUpdate?: (u: AnalysisUpdate) => void): Promise<AnalysisUpdate | null>;
  stop(): void;
  destroy(): void;
  /** Resolves when the engine has answered the UCI handshake; rejects if it never does. */
  whenReady(): Promise<void>;
  /** The engine's own name from `id name`, e.g. "Stockfish 17.1". */
  readonly name: string | null;
  /** False once the connection has dropped. */
  readonly alive: boolean;
}

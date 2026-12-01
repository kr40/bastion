import { winPercent } from "@/lib/chess/analysis";
import type { Color } from "@/lib/chess/types";

/** One `info ... pv ...` line, scored from the side to move's point of view (raw UCI). */
export interface RawInfo {
  depth: number;
  multipv: number;
  cp: number | null;
  mate: number | null;
  /** Lower/upper bound lines are partial results; we skip them. */
  bound: boolean;
  nodes: number | null;
  pv: string[];
}

/** An engine line converted to White's point of view, ready for display. */
export interface ScoredLine {
  multipv: number;
  depth: number;
  /** Centipawns, positive = White better. Null when it's a forced mate. */
  cp: number | null;
  /** Moves to mate, positive = White mates. */
  mate: number | null;
  /** White's win probability, 0-100. */
  whiteWin: number;
  pv: string[];
}

/** Parses a UCI `info` line. Returns null for lines without a score and PV. */
export function parseInfo(line: string): RawInfo | null {
  if (!line.startsWith("info ")) return null;
  const tokens = line.trim().split(/\s+/);
  const pvAt = tokens.indexOf("pv");
  const scoreAt = tokens.indexOf("score");
  if (pvAt < 0 || scoreAt < 0) return null;

  const num = (key: string): number | null => {
    const i = tokens.indexOf(key);
    if (i < 0 || i >= pvAt) return null;
    const v = Number(tokens[i + 1]);
    return Number.isFinite(v) ? v : null;
  };

  const kind = tokens[scoreAt + 1];
  const value = Number(tokens[scoreAt + 2]);
  if (!Number.isFinite(value) || (kind !== "cp" && kind !== "mate")) return null;
  const after = tokens[scoreAt + 3];

  return {
    depth: num("depth") ?? 0,
    multipv: num("multipv") ?? 1,
    cp: kind === "cp" ? value : null,
    mate: kind === "mate" ? value : null,
    bound: after === "lowerbound" || after === "upperbound",
    nodes: num("nodes"),
    pv: tokens.slice(pvAt + 1),
  };
}

/** Converts a raw line (side to move's view) to White's view. */
export function toWhiteView(info: RawInfo, turn: Color): ScoredLine {
  const sign = turn === "white" ? 1 : -1;
  const cp = info.cp === null ? null : info.cp * sign;
  const mate = info.mate === null ? null : info.mate * sign;
  let whiteWin: number;
  if (mate !== null) whiteWin = mate > 0 ? 100 : mate < 0 ? 0 : turn === "white" ? 0 : 100;
  else whiteWin = winPercent(cp ?? 0);
  return { multipv: info.multipv, depth: info.depth, cp, mate, whiteWin, pv: info.pv };
}

/** "+0.4", "−1.2", "M3", "−M2" — only shown in Detailed mode. */
export function formatScore(line: Pick<ScoredLine, "cp" | "mate">): string {
  if (line.mate !== null) return `${line.mate < 0 ? "−" : ""}M${Math.abs(line.mate)}`;
  const pawns = (line.cp ?? 0) / 100;
  if (Math.abs(pawns) < 0.05) return "0.0";
  return `${pawns > 0 ? "+" : "−"}${Math.abs(pawns).toFixed(1)}`;
}

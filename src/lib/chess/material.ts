import type { Color } from "./types";

/** Piece values for the material count shown beside the board. */
export const VALUE: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9 };
const ORDER = ["q", "r", "b", "n", "p"] as const;
const START: Record<string, number> = { p: 8, n: 2, b: 2, r: 2, q: 1 };

export interface Material {
  /** Pieces each side has taken, most valuable first: white's captures are black pieces ("q", "r", ...). */
  captured: Record<Color, string[]>;
  /** How far ahead each side is in material (0 for the side behind or level). */
  ahead: Record<Color, number>;
}

/**
 * What each side has captured, worked out from the position alone, the way
 * online boards show it. A promoted piece counts as the pawn it was, so after
 * a promotion the extra piece shows as material ahead rather than a capture.
 */
export function materialOf(fen: string): Material {
  const board = fen.split(" ")[0];
  const have: Record<Color, Record<string, number>> = { white: { p: 0, n: 0, b: 0, r: 0, q: 0 }, black: { p: 0, n: 0, b: 0, r: 0, q: 0 } };
  for (const ch of board) {
    const lower = ch.toLowerCase();
    if (!(lower in VALUE)) continue;
    have[ch === lower ? "black" : "white"][lower]++;
  }
  const missing = (side: Color) => {
    // Extra pieces beyond the starting set came from promoted pawns.
    let promoted = 0;
    for (const k of ["n", "b", "r", "q"]) promoted += Math.max(0, have[side][k] - START[k]);
    const out: string[] = [];
    for (const k of ORDER) {
      const lost = k === "p" ? START.p - have[side].p - promoted : START[k] - have[side][k];
      for (let i = 0; i < lost; i++) out.push(k);
    }
    return out;
  };
  const points = (side: Color) => ORDER.reduce((n, k) => n + have[side][k] * VALUE[k], 0);
  const diff = points("white") - points("black");
  return {
    captured: { white: missing("black"), black: missing("white") },
    ahead: { white: Math.max(0, diff), black: Math.max(0, -diff) },
  };
}

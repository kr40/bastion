import type { Motif, Role } from "@/lib/analysis/types";
import { playUci } from "@/lib/chess/position";

/**
 * Look-alikes (PLAN-3 phase 23): which puzzles train the pattern behind one of
 * your mistakes. Pure, so the review can say whether a mistake has them and
 * the server can pick them.
 */

/** The puzzle theme that trains the pattern behind a mistake, if there is one. */
export function themeForMotif(m: Motif | undefined): string | null {
  switch (m?.kind) {
    case "hangs":
      return "hangingPiece";
    case "fork":
      return "fork";
    case "pin":
      return "pin";
    case "skewer":
      return "skewer";
    case "discovered":
      return "discoveredAttack";
    case "allowsMate":
      return m.backRank ? "backRankMate" : m.inMoves === 1 ? "mateIn1" : "mateIn2";
    case "missedMate":
      return m.inMoves === 1 ? "mateIn1" : "mateIn2";
    case "missedMaterial":
      return m.tactic ? ({ fork: "fork", pin: "pin", skewer: "skewer", discovered: "discoveredAttack" } as const)[m.tactic.kind] : "hangingPiece";
    case "missedPromotion":
    case "allowsPromotion":
      return "promotion";
    case "kingOpened":
      return "kingsideAttack";
    default:
      return null;
  }
}

/** What the solution's first move should look like: the piece that moves, and the piece it takes. */
export function shapeOf(m: Motif): { mover?: Role; takes?: Role } {
  switch (m.kind) {
    case "fork":
    case "pin":
    case "skewer":
    case "discovered":
      return { mover: m.byRole };
    case "hangs":
      return { takes: m.role };
    case "missedMaterial":
      return m.role ? { takes: m.role } : {};
    default:
      return {};
  }
}

const PIECE_VALUE: Record<string, number> = { q: 9, r: 5, b: 3, n: 3, p: 1 };
export const materialOf = (fen: string) => [...fen.split(" ")[0].toLowerCase()].reduce((n, ch) => n + (PIECE_VALUE[ch] ?? 0), 0);
const ROLE_OF: Record<string, Role> = { p: "pawn", n: "knight", b: "bishop", r: "rook", q: "queen", k: "king" };
const roleAt = (fen: string, square: string): Role | undefined => {
  const rows = fen.split(" ")[0].split("/");
  const rank = 8 - Number(square[1]);
  let file = 0;
  for (const ch of rows[rank] ?? "") {
    if (/\d/.test(ch)) file += Number(ch);
    else {
      if (file === square.charCodeAt(0) - 97) return ROLE_OF[ch.toLowerCase()];
      file++;
    }
  }
  return undefined;
};

/** Does a puzzle's first solving move have this shape, from a position with about this much material? */
export function matchesShape(p: { fen: string; moves: string }, shape: { mover?: Role; takes?: Role }, material: number): boolean {
  const moves = p.moves.split(" ");
  const start = playUci(p.fen, moves[0]);
  const first = moves[1];
  if (!start || !first) return false;
  if (shape.mover && roleAt(start, first.slice(0, 2)) !== shape.mover) return false;
  if (shape.takes && roleAt(start, first.slice(2, 4)) !== shape.takes) return false;
  return Math.abs(materialOf(start) - material) <= 12;
}


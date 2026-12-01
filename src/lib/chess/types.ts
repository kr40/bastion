export type Color = "white" | "black";

/** Move-quality classes. Mirrors Chess.com's expected-points bands (see PLAN.md 6.1). */
export type MoveClass = "inaccuracy" | "mistake" | "blunder";

/**
 * What a move was, for the review: the ten kinds players know from Chess.com, best to worst.
 * `MoveClass` stays the measure of an error everywhere else (insights, habits, your mistakes); a miss
 * is still a mistake or a blunder there. The rules are in `src/lib/analysis/kinds.ts`.
 */
export type MoveKind = "brilliant" | "great" | "book" | "best" | "excellent" | "good" | "inaccuracy" | "mistake" | "miss" | "blunder";
export const MOVE_KINDS: MoveKind[] = ["brilliant", "great", "book", "best", "excellent", "good", "inaccuracy", "mistake", "miss", "blunder"];

/** One analysed half-move. Produced by scripts/analyze-game.mjs for now. */
export interface AnalysedPly {
  san: string;
  uci: string;
  /** Position before this move was played. */
  fenBefore: string;
  /** Engine's best move in the position before, in SAN and UCI. */
  best: string;
  bestUci: string;
  bestLine: string[];
  /** Win-probability points the mover lost with this move (0-100 scale). */
  loss: number;
  cls: MoveClass | null;
  /** White's win probability after the move (0-100). */
  whiteWin: number;
}

export type ArrowTone = "brass" | "good" | "bad" | "muted";

export interface BoardArrow {
  from: string;
  to: string;
  tone?: ArrowTone;
}

export type SquareMarkTone = "bad" | "good" | "focus";

export interface SquareMark {
  square: string;
  tone: SquareMarkTone;
}

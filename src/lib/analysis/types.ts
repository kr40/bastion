import type { Color, MoveClass, MoveKind } from "@/lib/chess/types";

/** Engine verdict for one position, in White's view. */
export interface PositionEval {
  cp: number | null;
  mate: number | null;
  whiteWin: number;
  depth: number;
  /** Best line from this position, UCI. Empty when the game is over here. */
  pv: string[];
}

/** What the background analysis stores for a game: one entry per position (plies + 1). */
export interface StoredAnalysis {
  version: 1;
  depth: number;
  engine: string;
  positions: PositionEval[];
}

export type Role = "pawn" | "knight" | "bishop" | "rook" | "queen" | "king";

/** The shape of a tactic, proven from the position. */
export type LineTactic = { kind: "fork" | "pin" | "skewer" | "discovered"; targets: { square: string; role: Role }[] };

export type Motif =
  | { kind: "allowsMate"; inMoves: number; firstSan: string; backRank: boolean }
  | { kind: "missedMate"; inMoves: number; bestSan: string }
  // `afterTaking`: the move captured this first, so it didn't lose material overall; it won something and then lost something else.
  | { kind: "hangs"; square: string; role: Role; byRole: Role; bySquare: string; movedPiece: boolean; undefended: boolean; lost: number; afterTaking?: Role }
  | { kind: "fork"; bySquare: string; byRole: Role; replySan: string; targets: { square: string; role: Role }[]; lost: number; afterTaking?: Role }
  | { kind: "materialLoss"; lost: number; replySan: string; afterTaking?: Role }
  // `tactic`: the shape of the better move, when it was one (a fork, a pin, a skewer, a discovered attack).
  | { kind: "missedMaterial"; gain: number; bestSan: string; role: Role | null; tactic?: LineTactic }
  // Material lost to a piece lined up with another behind it, or to a piece that moved out of a line (PLAN-3 phase 21).
  | { kind: "pin" | "skewer" | "discovered"; byRole: Role; bySquare: string; replySan: string; front: { square: string; role: Role }; back: { square: string; role: Role } | null; lost: number; afterTaking?: Role }
  | { kind: "missedPromotion"; bestSan: string; square: string }
  | { kind: "allowsPromotion"; square: string; firstSan: string }
  // A capture that swaps pieces when behind, or a better move that swapped them when ahead.
  | { kind: "tradeWhenBehind"; behind: number; role: Role }
  | { kind: "avoidedTrade"; ahead: number; bestSan: string }
  // A pawn moved from in front of your castled king, and the engine's line comes straight at the king.
  | { kind: "kingOpened"; pawnFrom: string; firstSan: string; check: boolean }
  // Positional habits, only reported when the move also cost something.
  | { kind: "knightOnRim"; square: string; controls: number; couldControl: number }
  | { kind: "earlyQueen"; square: string }
  | { kind: "samePieceTwice"; role: Role; square: string };

/** One half-move with everything the review needs. */
export interface ReviewPly {
  index: number;
  mover: Color;
  san: string;
  uci: string;
  fenBefore: string;
  fenAfter: string;
  best: string;
  bestUci: string;
  bestLine: string[];
  /** The engine's line from the position before the move, UCI, up to six moves (for playing it out on the board). */
  bestPv?: string[];
  /** Win-probability points the mover lost (0-100). */
  loss: number;
  cls: MoveClass | null;
  /** Which of the ten kinds the move was (brilliant to blunder). */
  kind: MoveKind;
  book: boolean;
  /** The mover was winning and let it slip. */
  missedWin: boolean;
  /** White's win probability after the move. */
  whiteWin: number;
  /** The engine's score after the move, from White's side: centipawns, or moves to mate. */
  cp?: number | null;
  mate?: number | null;
}

export interface Moment {
  ply: number;
  kind: MoveClass;
  title: string;
  /** May contain [[glossaryKey]] markers that the UI turns into definitions. */
  explanation: string;
  better: string;
  motifs: Motif[];
  arrows: { from: string; to: string; tone: "bad" | "good" | "brass" | "muted" }[];
}

export interface GameReview {
  plies: ReviewPly[];
  accuracy: { white: number; black: number };
  /** Times each side lost a piece or more (3 points) that the engine's move kept: a count that doesn't flatter. */
  piecesLost: { white: number; black: number };
  moments: Moment[];
  story: string;
  wentWell: string | null;
}

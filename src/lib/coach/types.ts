import type { Color } from "@/lib/chess/types";

/** What the user is looking at when they ask, so "why is this bad?" just works (PLAN.md 6.5). */
export interface ScreenContext {
  /** "Analysis board", "Game review", "Lesson", ... */
  screen: string;
  /** The position on the board. */
  fen?: string;
  /** Moves (UCI) from the start position to `fen`, when known. */
  moves?: string[];
  orientation?: Color;
  gameId?: string;
  /** Lesson or opening slug. */
  opening?: string;
  /** Anything else worth saying, e.g. "The user just played Nf3 and it was marked a mistake." */
  note?: string;
}

export interface CoachBoard {
  fen: string;
  arrows: { from: string; to: string }[];
  caption: string;
}

export interface CoachProposal {
  fen: string;
  uci: string;
  san: string;
  why: string;
}

export type CoachEvent =
  | { type: "thread"; id: string }
  | { type: "text"; delta: string }
  /** The streamed text failed the move check and is being rewritten. */
  | { type: "reset"; reason: string }
  | { type: "status"; text: string }
  | { type: "board"; board: CoachBoard }
  | { type: "proposal"; proposal: CoachProposal }
  | { type: "done"; text: string }
  | { type: "error"; message: string };

export interface CoachMessage {
  id: number;
  role: "user" | "assistant";
  text: string;
  boards?: CoachBoard[];
  proposals?: CoachProposal[];
  screen?: string;
}

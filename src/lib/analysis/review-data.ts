import type { BoardArrow, Color, MoveClass, MoveKind } from "@/lib/chess/types";
import type { ReviewPly } from "./types";

/** Everything the review screen needs, for sample and real games alike. */
export interface ReviewData {
  id: string;
  /** "Lost to rookpusher_88" */
  title: string;
  /** "Tuesday on Lichess, Rapid 10+0. You played Black (1012) against 1047. Checkmate." */
  subtitle: string;
  /** The same, one fact at a time, for the line under the title. Missing on the sample game. */
  facts?: import("@/lib/games/facts").GameFact[];
  orientation: Color;
  /** Null when we don't know which side you were (pasted PGN with unknown names). */
  you: Color | null;
  opponentName: string;
  /** "1-0", "0-1", "1/2-1/2" or "*", and how it ended ("Checkmate"), for the result drawn over the last position. */
  result?: string;
  how?: string | null;
  /** Seconds on the clock after each ply, where the game has them (games from Chess.com and Lichess do), and the increment. */
  clocks?: number[] | null;
  increment?: number;
  /** Where the game was played, when it came from a site: its players' names are accounts there. */
  site?: "chesscom" | "lichess";
  /** Both players as the game names them. Missing on the sample game. */
  players?: { white: { name: string; rating: number | null }; black: { name: string; rating: number | null } };
  opening: { name: string; eco: string | null } | null;
  /** May contain [[glossaryKey]] markers. */
  story: string;
  wentWell: string | null;
  accuracy: { you: number; them: number } | { white: number; black: number };
  /** Times each side lost a piece or more for nothing. Missing on the sample game. */
  piecesLost?: { white: number; black: number };
  /** `kind` is missing only on the sample game, which is graded by its loss alone. */
  plies: (Pick<ReviewPly, "san" | "uci" | "fenBefore" | "best" | "bestUci" | "bestLine" | "bestPv" | "loss" | "cls" | "whiteWin" | "cp" | "mate"> & { kind?: MoveKind })[];
  /** The engine's view of the position before the first move. */
  start?: { whiteWin: number; cp: number | null; mate: number | null };
  finalFen: string;
  startFen: string;
  moments: {
    ply: number;
    kind: MoveClass;
    title: string;
    explanation: string;
    better: string;
    arrows: BoardArrow[];
    /** "game:<id>:<ply>" when puzzles of the same pattern can be found ("Five like this", PLAN-3 phase 23). */
    like?: string | null;
  }[];
  sourceUrl: string | null;
  engine: string | null;
}

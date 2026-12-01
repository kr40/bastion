import { isCheck, legalUcis, uciToSan, validateFen } from "@/lib/chess/position";
import type { CourseExercise, PlacePiece } from "./types";

/**
 * Exercises that ask for a piece to be added rather than a move to be played
 * ("Add a knight and it's mate"). The piece belongs to the side the diagram is
 * shown for; once it stands on its square it is the other side's move.
 */

export const PIECE_NAME: Record<PlacePiece, string> = { N: "knight", B: "bishop", R: "rook", Q: "queen", P: "pawn" };

const SQUARES = Array.from({ length: 64 }, (_, i) => "abcdefgh"[i % 8] + (8 - Math.floor(i / 8)));

/** The 64 squares of a FEN's board, a8 first: a piece letter or "". */
function squaresOf(fen: string): string[] {
  return fen
    .split(" ")[0]
    .split("/")
    .flatMap((row) => [...row].flatMap((c) => (/\d/.test(c) ? Array<string>(Number(c)).fill("") : [c])));
}

function boardOf(cells: string[]): string {
  const rows: string[] = [];
  for (let r = 0; r < 8; r++) {
    let row = "";
    let gap = 0;
    for (const c of cells.slice(r * 8, r * 8 + 8)) {
      if (c) {
        row += (gap ? String(gap) : "") + c;
        gap = 0;
      } else gap++;
    }
    rows.push(row + (gap ? String(gap) : ""));
  }
  return rows.join("/");
}

/** True when a piece already stands on the square. */
export function isTaken(fen: string, square: string): boolean {
  return !!squaresOf(fen)[SQUARES.indexOf(square)];
}

/**
 * The position after the side to move in `fen` puts `piece` on `square`, with the other side to move.
 * Null when the square is taken or the result can't be a position (a pawn on the first or last rank,
 * or the side that just "moved" left in check).
 */
export function placePiece(fen: string, piece: PlacePiece, square: string): string | null {
  const at = SQUARES.indexOf(square);
  if (at < 0) return null;
  const cells = squaresOf(fen);
  if (cells.length !== 64 || cells[at]) return null;
  const white = fen.split(" ")[1] !== "b";
  cells[at] = white ? piece : piece.toLowerCase();
  const checked = validateFen(`${boardOf(cells)} ${white ? "b" : "w"} - - 0 1`);
  return "error" in checked ? null : checked.fen;
}

export type PlaceVerdict =
  /** A piece stands there already. */
  | { kind: "taken" }
  /** `other` when the square does the job but isn't the book's. */
  | { kind: "solved"; fen: string; other: boolean }
  | {
      kind: "wrong";
      /** "impossible": no such position. "quiet": the piece gives no check. "escape": check, but there is an answer. "loses": it doesn't win. */
      why: "impossible" | "quiet" | "escape" | "loses";
      /** For "escape": a move that answers the check, in SAN. */
      reply?: string;
    };

/** Judges a square chosen for the piece. */
export function judgePlace(ex: Pick<CourseExercise, "fen" | "place">, square: string): PlaceVerdict {
  const place = ex.place;
  if (!place) return { kind: "wrong", why: "impossible" };
  if (isTaken(ex.fen, square)) return { kind: "taken" };
  const fen = placePiece(ex.fen, place.piece, square);
  if (!fen) return { kind: "wrong", why: "impossible" };
  if (place.squares.includes(square)) return { kind: "solved", fen, other: square !== place.squares[0] };
  if (place.win) return { kind: "wrong", why: "loses" };
  if (!isCheck(fen)) return { kind: "wrong", why: "quiet" };
  // The answer to the check that says most: taking the new piece, then a king move, then anything.
  const replies = legalUcis(fen);
  const king = SQUARES.find((s, i) => squaresOf(fen)[i] === (fen.split(" ")[1] === "b" ? "k" : "K"));
  const reply = replies.find((u) => u.slice(2, 4) === square) ?? replies.find((u) => u.slice(0, 2) === king) ?? replies[0];
  return { kind: "wrong", why: "escape", reply: reply ? (uciToSan(fen, reply) ?? undefined) : undefined };
}

/** The empty squares from which the piece would give check: what the hint shows for a mate. */
export function checkingSquares(ex: Pick<CourseExercise, "fen" | "place">): string[] {
  const place = ex.place;
  if (!place) return [];
  return SQUARES.filter((s) => {
    const fen = placePiece(ex.fen, place.piece, s);
    return fen !== null && isCheck(fen);
  });
}

/** The empty squares on the answer's row: what the hint shows when the piece wins rather than mates. */
export function rowOfAnswer(ex: Pick<CourseExercise, "fen" | "place">): string[] {
  const answer = ex.place?.squares[0];
  if (!answer) return [];
  return SQUARES.filter((s) => s[1] === answer[1] && !isTaken(ex.fen, s));
}

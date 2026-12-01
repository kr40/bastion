import { gameEnd, playUci, uciToSan } from "@/lib/chess/position";
import type { CourseExercise, LinkedMove, MoveVerdict } from "./types";

const CASTLE: Record<string, string> = { e1h1: "e1g1", e1a1: "e1c1", e8h8: "e8g8", e8a8: "e8c8" };
const norm = (uci: string) => CASTLE[uci] ?? uci;

/** The positions of an exercise's solution: the start, then after each move. */
export function solutionFens(ex: Pick<CourseExercise, "fen" | "line">): string[] {
  const out = [ex.fen];
  for (const m of ex.line) {
    const next = playUci(out.at(-1)!, m);
    if (!next) break;
    out.push(next);
  }
  return out;
}

/**
 * Judges your move at `ply` of the solution (your moves are the even plies).
 * Right when it is the book's move, written either way for castling; a
 * checkmate always counts; and on the first move, so does any move the engine
 * found just as good, which ends the exercise there because the book's replies
 * no longer apply.
 */
export function judgeMove(ex: Pick<CourseExercise, "fen" | "line" | "also">, ply: number, uci: string): MoveVerdict {
  const fens = solutionFens(ex);
  const fen = fens[ply];
  if (!fen) return { kind: "wrong" };
  const after = playUci(fen, uci);
  if (!after) return { kind: "wrong" };
  const expected = ex.line[ply];
  const last = ply >= ex.line.length - 1;
  const same = norm(uci) === norm(expected) || uciToSan(fen, uci) === uciToSan(fen, expected);
  if (same) return last || ply + 2 > ex.line.length - 1 ? { kind: "solved", other: false } : { kind: "right" };
  if (gameEnd(after)?.kind === "checkmate") return { kind: "solved", other: true };
  if (ply === 0 && ex.also.map(norm).includes(norm(uci))) return { kind: "solved", other: true };
  return { kind: "wrong" };
}

/** The solution as numbered moves, "1.Qxc7+ Kxc7 2.Ba5+". */
export function solutionText(ex: Pick<CourseExercise, "fen" | "line">): string {
  const fens = solutionFens(ex);
  const black = ex.fen.split(" ")[1] === "b";
  const parts: string[] = [];
  ex.line.forEach((uci, i) => {
    const san = uciToSan(fens[i], uci) ?? uci;
    const moverBlack = black ? i % 2 === 0 : i % 2 === 1;
    const no = Math.floor((i + (black ? 1 : 0)) / 2) + 1;
    if (!moverBlack) parts.push(`${no}.${san}`);
    else parts.push(i === 0 ? `${no}…${san}` : san);
  });
  return parts.join(" ");
}

/** The same line with each move's place in the text and the position after it, so the moves can be selected. */
export function solutionLinked(ex: Pick<CourseExercise, "fen" | "line">): { text: string; moves: LinkedMove[] } {
  const fens = solutionFens(ex);
  const black = ex.fen.split(" ")[1] === "b";
  let text = "";
  const moves: LinkedMove[] = [];
  ex.line.forEach((uci, i) => {
    if (!fens[i + 1]) return;
    const san = uciToSan(fens[i], uci) ?? uci;
    const moverBlack = black ? i % 2 === 0 : i % 2 === 1;
    const no = Math.floor((i + (black ? 1 : 0)) / 2) + 1;
    if (text) text += " ";
    if (!moverBlack) text += `${no}.`;
    else if (i === 0) text += `${no}…`;
    moves.push({ s: text.length, e: text.length + san.length, fen: fens[i + 1], uci });
    text += san;
  });
  return { text, moves };
}

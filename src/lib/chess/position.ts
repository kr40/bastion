import { Chess } from "chessops/chess";
import { chessgroundDests } from "chessops/compat";
import { makeFen, parseFen } from "chessops/fen";
import { makeSan, parseSan } from "chessops/san";
import { makeUci, parseSquare, parseUci } from "chessops/util";
import type { Color } from "./types";

export function chessFromFen(fen: string): Chess {
  return Chess.fromSetup(parseFen(fen).unwrap()).unwrap();
}
const load = chessFromFen;

/**
 * The position, or null when the FEN is not one the rules allow (a diagram from a book that shows a
 * check with the wrong side to move, say). The three questions a board asks before it draws anything
 * go through this, so that such a diagram is drawn without moves instead of taking the page down.
 */
function tryLoad(fen: string): Chess | null {
  const setup = parseFen(fen);
  if (setup.isErr) return null;
  const pos = Chess.fromSetup(setup.value);
  return pos.isErr ? null : pos.value;
}

/** Legal destinations for each piece of the side to move, in chessground's format. None when the position is not legal. */
export function legalDests(fen: string): Map<string, string[]> {
  const pos = tryLoad(fen);
  return pos ? (chessgroundDests(pos) as Map<string, string[]>) : new Map();
}

/** Whose move the FEN says it is, legal position or not. */
export function sideToMove(fen: string): Color {
  return tryLoad(fen)?.turn ?? (fen.trim().split(/\s+/)[1] === "b" ? "black" : "white");
}

/** False when the position is not legal: there is no side to move that could be in check. */
export function isCheck(fen: string): boolean {
  return tryLoad(fen)?.isCheck() ?? false;
}

/** The squares of `by`'s pieces that attack a square (whether or not it is that side's move, and pinned pieces included). */
export function attackersOf(fen: string, square: string, by: Color): string[] {
  const pos = load(fen);
  const sq = parseSquare(square);
  if (sq === undefined) return [];
  return [...pos.kingAttackers(sq, by, pos.board.occupied)].map((s) => `${"abcdefgh"[s & 7]}${(s >> 3) + 1}`);
}

/**
 * The same position with the other side to move: what a "pass" would leave, for asking what the side
 * that just moved threatens. Null when passing isn't possible (the game is over, or the side to move is in check).
 */
export function passFen(fen: string): string | null {
  if (gameEnd(fen) || isCheck(fen)) return null;
  const p = fen.split(" ");
  if (p.length < 4) return null;
  p[1] = p[1] === "w" ? "b" : "w";
  p[3] = "-";
  const next = p.join(" ");
  return "error" in validateFen(next) || gameEnd(next) ? null : next;
}

/** Plays a UCI move and returns the new FEN, or null if it is illegal. */
export function playUci(fen: string, uci: string): string | null {
  const pos = tryLoad(fen);
  const move = parseUci(uci);
  if (!pos || !move || !pos.isLegal(move)) return null;
  pos.play(move);
  return makeFen(pos.toSetup());
}

/** Every legal move in UCI, one per move (castling in chessops' king-to-rook form). */
export function legalUcis(fen: string): string[] {
  const pos = load(fen);
  const bySan = new Map<string, string>();
  for (const [from, tos] of legalDests(fen)) {
    for (const to of tos) {
      const promo = isPromotion(fen, from, to) ? ["q", "r", "b", "n"] : [""];
      for (const p of promo) {
        const move = parseUci(from + to + p);
        if (!move || !pos.isLegal(move)) continue;
        const san = makeSan(pos, move);
        if (!bySan.has(san)) bySan.set(san, from + to + p);
      }
    }
  }
  return [...bySan.values()];
}

export function uciToSan(fen: string, uci: string): string | null {
  const pos = load(fen);
  const move = parseUci(uci);
  if (!move || !pos.isLegal(move)) return null;
  return makeSan(pos, move);
}

export function sanToUci(fen: string, san: string): string | null {
  const move = parseSan(load(fen), san);
  return move ? makeUci(move) : null;
}

/** True when moving from orig to dest is a pawn reaching the last rank. */
export function isPromotion(fen: string, orig: string, dest: string): boolean {
  const pos = load(fen);
  const from = parseSquare(orig);
  if (from === undefined) return false;
  const piece = pos.board.get(from);
  return piece?.role === "pawn" && (dest[1] === "8" || dest[1] === "1");
}

/**
 * Identity of a position for caches and repertoires: the FEN without the move
 * counters, so transpositions share analysis (PLAN.md section 7).
 */
export function positionKey(fen: string): string {
  return fen.trim().split(/\s+/).slice(0, 4).join(" ");
}

export type GameEnd = { kind: "checkmate"; winner: Color } | { kind: "stalemate" | "insufficient" } | null;

/** How the game ended in this position, if it has. */
export function gameEnd(fen: string): GameEnd {
  const pos = load(fen);
  if (pos.isCheckmate()) return { kind: "checkmate", winner: pos.turn === "white" ? "black" : "white" };
  if (pos.isStalemate()) return { kind: "stalemate" };
  if (pos.isInsufficientMaterial()) return { kind: "insufficient" };
  return null;
}

/** Parses and validates a FEN, returning a normalised FEN or an error message. */
export function validateFen(input: string): { fen: string } | { error: string } {
  const setup = parseFen(input.trim());
  if (setup.isErr) return { error: "That doesn't look like a valid FEN." };
  const pos = Chess.fromSetup(setup.value);
  if (pos.isErr) return { error: "That position isn't legal (check the kings and pawns)." };
  return { fen: makeFen(pos.value.toSetup()) };
}

/** Replays UCI moves, returning SAN and the positions before and after each. Throws on an illegal move. */
export function replaySanFromUci(startFen: string, ucis: string[]): { uci: string; san: string; fenBefore: string; fenAfter: string }[] {
  const pos = load(startFen);
  return ucis.map((uci) => {
    const move = parseUci(uci);
    const fenBefore = makeFen(pos.toSetup());
    if (!move || !pos.isLegal(move)) throw new Error(`Illegal move ${uci} in ${fenBefore}`);
    const san = makeSan(pos, move);
    pos.play(move);
    return { uci, san, fenBefore, fenAfter: makeFen(pos.toSetup()) };
  });
}

/** Every position of a game: the start, then after each move. */
export function gamePositions(startFen: string, ucis: string[]): string[] {
  return [startFen, ...replaySanFromUci(startFen, ucis).map((m) => m.fenAfter)];
}

/** Converts an engine line (UCI moves) to SAN, stopping at the first illegal move. */
export function pvToSan(fen: string, pv: string[], limit = 8): string[] {
  const pos = load(fen);
  const out: string[] = [];
  for (const uci of pv.slice(0, limit)) {
    const move = parseUci(uci);
    if (!move || !pos.isLegal(move)) break;
    out.push(makeSan(pos, move));
    pos.play(move);
  }
  return out;
}

/** Splits a UCI move into its from and to squares. */
export function uciSquares(uci: string): [string, string] {
  return [uci.slice(0, 2), uci.slice(2, 4)];
}

/** Replays SAN moves from a start FEN, returning the FEN after each move. Throws on an illegal move. */
export function replaySan(startFen: string, sans: string[]): { fen: string; uci: string }[] {
  const pos = load(startFen);
  return sans.map((san) => {
    const move = parseSan(pos, san);
    if (!move) throw new Error(`Illegal move ${san} in ${makeFen(pos.toSetup())}`);
    const uci = makeUci(move);
    pos.play(move);
    return { fen: makeFen(pos.toSetup()), uci };
  });
}

export const START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

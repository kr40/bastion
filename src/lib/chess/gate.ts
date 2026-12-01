import { Chess } from "chessops/chess";
import { parseFen } from "chessops/fen";
import { makeSquare, makeUci, parseUci } from "chessops/util";
import type { Move, NormalMove, Role, Square } from "chessops/types";
import { VALUE } from "@/lib/analysis/motifs";

/**
 * The safety gate (PLAN-3 phase 30): does a move leave something to be taken
 * for nothing? Each of the mover's pieces the opponent can capture is played
 * out as an exchange on its square (cheapest capturer first, either side may
 * stop when it stops paying), and what the move itself captured is set
 * against it. A loss that every legal move would suffer (a fork already on
 * the board) doesn't count: the gate is about moves that could have been
 * safer.
 */

function load(fen: string): Chess {
  return Chess.fromSetup(parseFen(fen).unwrap()).unwrap();
}

function capturesOn(pos: Chess, sq: Square): NormalMove[] {
  const out: NormalMove[] = [];
  for (const [from, tos] of pos.allDests()) if (tos.has(sq)) out.push({ from, to: sq });
  return out;
}

/** What the side to move gains by starting an exchange on `sq` (0 if it shouldn't). */
export function exchangeGain(pos: Chess, sq: Square): number {
  const target = pos.board.get(sq);
  if (!target || target.color === pos.turn) return 0;
  const caps = capturesOn(pos, sq);
  if (!caps.length) return 0;
  // The cheapest piece captures first.
  caps.sort((a, b) => VALUE[pos.board.get(a.from)!.role] - VALUE[pos.board.get(b.from)!.role]);
  const m = caps[0];
  const mover = pos.board.get(m.from)!;
  const promo = mover.role === "pawn" && (sq >> 3 === 7 || sq >> 3 === 0);
  const next = pos.clone();
  next.play(promo ? { ...m, promotion: "queen" } : m);
  if (next.isCheckmate()) return 100;
  const value = target.role === "king" ? 100 : VALUE[target.role];
  return Math.max(0, value + (promo ? VALUE.queen - 1 : 0) - exchangeGain(next, sq));
}

export interface Hung {
  /** The square of the piece that can be won, and what it is. */
  square: string;
  role: Role;
  /** A capture that wins it, as UCI. */
  capture: string;
  /** Material lost for nothing, in pawns (what they win, less what the move took). */
  net: number;
}

/** After `pos` played `move`: the most the opponent wins in one exchange, less what the move captured. */
function lossAfter(pos: Chess, move: Move): { net: number; square: Square | null; capture: NormalMove | null } {
  const me = pos.turn;
  let took = 0;
  if ("from" in move) {
    const victim = pos.board.get(move.to);
    if (victim && victim.color !== me) took = VALUE[victim.role];
    else if (pos.board.get(move.from)?.role === "pawn" && pos.epSquare === move.to) took = 1;
  }
  const after = pos.clone();
  after.play(move);
  if (after.isEnd()) return { net: 0, square: null, capture: null };
  let best = 0;
  let square: Square | null = null;
  for (const sq of after.board[me]) {
    if (after.board.get(sq)!.role === "king") continue;
    const g = exchangeGain(after, sq);
    if (g > best) {
      best = g;
      square = sq;
    }
  }
  const capture = square === null ? null : (capturesOn(after, square).sort((a, b) => VALUE[after.board.get(a.from)!.role] - VALUE[after.board.get(b.from)!.role])[0] ?? null);
  return { net: best - took, square, capture };
}

function legalMoves(pos: Chess): Move[] {
  const out: Move[] = [];
  for (const [from, tos] of pos.allDests())
    for (const to of tos) {
      const promo = pos.board.get(from)!.role === "pawn" && (to >> 3 === 7 || to >> 3 === 0);
      out.push(promo ? { from, to, promotion: "queen" } : { from, to });
    }
  return out;
}

/** The piece `uci` leaves to be taken for nothing (2 pawns' worth or more, beyond what any move would lose), or null. */
export function hungAfter(fenBefore: string, uci: string, threshold = 2): Hung | null {
  let pos: Chess;
  try {
    pos = load(fenBefore);
  } catch {
    return null;
  }
  const move = parseUci(uci);
  if (!move || !pos.isLegal(move)) return null;
  const r = lossAfter(pos, move);
  if (r.net < threshold || r.square === null || !r.capture) return null;
  // Already lost whatever you play (a fork, a pin): not this move's fault.
  let least = Infinity;
  for (const m of legalMoves(pos)) {
    least = Math.min(least, lossAfter(pos, m).net);
    if (least <= 0) break;
  }
  if (r.net - Math.max(0, least) < threshold) return null;
  const after = pos.clone();
  after.play(move);
  return { square: makeSquare(r.square), role: after.board.get(r.square)!.role, capture: makeUci(r.capture), net: r.net };
}

/** Every capture, or every check, the side to move has (UCI), for the checks-and-captures drill. */
export function forcingMoves(fen: string): { captures: string[]; checks: string[] } {
  const pos = load(fen);
  const captures: string[] = [];
  const checks: string[] = [];
  for (const m of legalMoves(pos)) {
    if (!("from" in m)) continue;
    const target = pos.board.get(m.to);
    const mover = pos.board.get(m.from)!;
    const castle = mover.role === "king" && target?.color === pos.turn;
    const isCapture = (!!target && target.color !== pos.turn) || (mover.role === "pawn" && pos.epSquare === m.to);
    const after = pos.clone();
    after.play(m);
    // Castling is king onto rook inside chessops; the board reports it as the king's two-square move.
    const u = castle ? `${makeSquare(m.from)}${m.to > m.from ? "g" : "c"}${makeSquare(m.from)[1]}` : makeUci(m);
    if (isCapture) captures.push(u);
    if (after.isCheck()) checks.push(u);
  }
  return { captures, checks };
}


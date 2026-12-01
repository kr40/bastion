import { Chess } from "chessops/chess";
import { parseFen } from "chessops/fen";
import type { Square } from "chessops/types";
import { parseSquare } from "chessops/util";
import { passFen } from "@/lib/chess/position";
import type { MoveClass, MoveKind } from "@/lib/chess/types";

/**
 * The ten kinds of move a review names, from "brilliant" to "blunder": the set players know from
 * Chess.com. Each is decided from what the analysis already stores (the engine's best move and the
 * winning chances before and after), so old games get them without being analysed again.
 *
 *   book        the move is still opening theory: it reaches a named opening position and is not a slip
 *   blunder, mistake, inaccuracy
 *               the move cost 20, 10 or 5 points of winning chances (or a piece: see review.ts)
 *   miss        a mistake or blunder that let the other side off: they had just gone wrong, and you
 *               are still not worse after it. You lost a chance, not the game.
 *   brilliant   the engine's own move, and it gives up material: a piece is left to be taken at a loss
 *               of two pawns or more, the engine's reply is to take it, and you are not worse for it
 *   great       the engine's own move right after the other side went wrong: the move that punishes
 *               it. Taking back on the square they just took on doesn't count; anyone finds that.
 *   best        the engine's own move
 *   excellent   within 2 points of the best move
 *   good        within 5
 *
 * The analysis keeps one line per position, so "the only move that holds" can't be told from a best
 * move with a close second: "great" is the punishing move only.
 */

const VALUE = { pawn: 1, knight: 3, bishop: 3, rook: 5, queen: 9, king: 100 } as const;

function load(fen: string): Chess | null {
  const setup = parseFen(fen);
  if (setup.isErr) return null;
  const pos = Chess.fromSetup(setup.value);
  return pos.isErr ? null : pos.value;
}

/**
 * What the side to move wins, in pawns, by capturing on `sq` and trading there as long as it pays
 * (the least valuable piece first). Legal moves only, so a pinned piece doesn't count as an attacker
 * and pieces lined up behind one another do.
 */
function exchange(pos: Chess, sq: Square, depth = 0): number {
  const target = pos.board.get(sq);
  if (!target || depth > 12) return 0;
  let from: Square | null = null;
  let least = Infinity;
  for (const [orig, dests] of pos.allDests()) {
    if (!dests.has(sq)) continue;
    const v = VALUE[pos.board.get(orig)!.role];
    if (v < least) {
      least = v;
      from = orig;
    }
  }
  if (from === null) return 0;
  const next = pos.clone();
  const mover = next.board.get(from)!;
  next.play({ from, to: sq, promotion: mover.role === "pawn" && (sq >> 3 === 0 || sq >> 3 === 7) ? "queen" : undefined });
  return Math.max(0, VALUE[target.role] - exchange(next, sq, depth + 1));
}

/**
 * The material a move puts up for the taking, in pawns: what the other side wins by capturing the
 * piece that moved, on the square it moved to, less what the move itself took. Only the piece that
 * moved counts: a king stepping out of check while something else hangs has offered nothing. Nor does
 * a piece that was already lost where it stood (a doomed knight that takes a pawn on its way out).
 */
export function offered(fenBefore: string, fenAfter: string, uci: string): number {
  const before = load(fenBefore);
  const after = load(fenAfter);
  if (!before || !after) return 0;
  const from = parseSquare(uci.slice(0, 2));
  const to = parseSquare(uci.slice(2, 4));
  if (from === undefined || to === undefined) return 0;
  const piece = before.board.get(from);
  // A pawn is not a sacrifice worth the name, and a promotion changes the count.
  if (!piece || piece.role === "pawn" || piece.role === "king") return 0;
  const taken = before.board.get(to);
  const gain = exchange(after, to);
  if (gain === 0) return 0;
  // Was the piece already lost before the move? Ask what the other side would win with a free move.
  const free = passFen(fenBefore);
  const freePos = free ? load(free) : null;
  const already = freePos ? exchange(freePos, from) : 0;
  return Math.max(0, gain - (taken ? VALUE[taken.role] : 0) - already);
}

/** Material for the side that is to move in `fen`, less the other side's, in pawns. */
function balance(pos: Chess, side: "white" | "black"): number {
  let n = 0;
  for (const sq of pos.board.occupied) {
    const p = pos.board.get(sq)!;
    if (p.role !== "king") n += (p.color === side ? 1 : -1) * VALUE[p.role];
  }
  return n;
}

/**
 * Whether the material is really given: after the engine's reply and the mover's next move, the
 * mover is at least two pawns down on where they started. This drops the piece that only looks
 * loose (its attacker is pinned, or taking it loses at once: the engine's line then doesn't take),
 * and a promotion that is traded off.
 */
function given(fenBefore: string, fenAfter: string, reply: string[]): boolean {
  const before = load(fenBefore);
  const pos = load(fenAfter);
  if (!before || !pos || reply.length === 0) return false;
  const mover = before.turn;
  for (const uci of reply.slice(0, 2)) {
    const from = parseSquare(uci.slice(0, 2));
    const to = parseSquare(uci.slice(2, 4));
    if (from === undefined || to === undefined) return false;
    const move = { from, to, promotion: ({ q: "queen", r: "rook", b: "bishop", n: "knight" } as const)[uci[4] as "q" | "r" | "b" | "n"] };
    if (!pos.isLegal(move)) return false;
    pos.play(move);
  }
  return balance(before, mover) - balance(pos, mover) >= 2;
}

export interface KindInput {
  uci: string;
  bestUci: string;
  fenBefore: string;
  fenAfter: string;
  loss: number;
  cls: MoveClass | null;
  book: boolean;
  /** The move reaches a named opening position (a slip there keeps its own name). */
  theory?: boolean;
  /** The mover's winning chances after the move, 0 to 100. */
  winAfter: number;
  /** The engine's line from the position after the move, UCI. */
  reply?: string[];
}

/** The kind of a move that is not a slip, from the loss alone (also used where only the loss is known). */
export function quietKind(p: { uci: string; bestUci: string; loss: number; cls?: MoveClass | null; book?: boolean }): MoveKind {
  if (p.book) return "book";
  if (p.cls) return p.cls;
  if (p.uci === p.bestUci) return "best";
  return p.loss < 2 ? "excellent" : "good";
}

/** The kind of every move of a game, in order. */
export function moveKinds(plies: KindInput[]): MoveKind[] {
  const out: MoveKind[] = [];
  plies.forEach((p, i) => {
    const prev = plies[i - 1];
    // The other side has just gone wrong: there is something to take advantage of.
    const chance = !!prev && !prev.book && (prev.cls === "mistake" || prev.cls === "blunder");
    let kind = quietKind(p);
    if (p.theory && !p.cls) kind = "book";
    else if (!p.book) {
      if ((p.cls === "mistake" || p.cls === "blunder") && chance && p.winAfter >= 40) kind = "miss";
      else if (kind === "best") {
        if (p.winAfter >= 50 && offered(p.fenBefore, p.fenAfter, p.uci) >= 2 && given(p.fenBefore, p.fenAfter, p.reply ?? [])) kind = "brilliant";
        else if (chance && !(isCapture(prev.fenBefore, prev.uci) && prev.uci.slice(2, 4) === p.uci.slice(2, 4))) kind = "great";
      }
    }
    out.push(kind);
  });
  return out;
}

function isCapture(fen: string, uci: string): boolean {
  const pos = load(fen);
  const to = parseSquare(uci.slice(2, 4));
  return !!pos && to !== undefined && !!pos.board.get(to);
}

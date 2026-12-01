import { attacks, kingAttacks } from "chessops/attacks";
import { Chess } from "chessops/chess";
import { makeFen, parseFen } from "chessops/fen";
import { makeSan } from "chessops/san";
import type { Square } from "chessops/types";
import { makeSquare, parseUci } from "chessops/util";
import type { Color } from "@/lib/chess/types";
import type { LineTactic, Motif, PositionEval, Role } from "./types";

/**
 * Deterministic chess facts about one move, computed from the rules and the
 * engine's lines. Every explanation in the app is built from these facts;
 * nothing here is guessed (PLAN.md 6.1).
 */

export const VALUE: Record<Role, number> = { pawn: 1, knight: 3, bishop: 3, rook: 5, queen: 9, king: 0 };

function load(fen: string): Chess {
  return Chess.fromSetup(parseFen(fen).unwrap()).unwrap();
}

/** Material for `side` minus material for the other side, in pawns. */
export function materialBalance(pos: Chess, side: Color): number {
  let total = 0;
  for (const sq of pos.board.occupied) {
    const p = pos.board.get(sq)!;
    total += (p.color === side ? 1 : -1) * VALUE[p.role];
  }
  return total;
}

/** Plays up to `max` legal moves of a line. Returns the positions reached and the SAN of each move. */
function playLine(fen: string, pv: string[], max: number): { positions: Chess[]; sans: string[] } {
  const pos = load(fen);
  const positions = [pos.clone()];
  const sans: string[] = [];
  for (const uci of pv.slice(0, max)) {
    const m = parseUci(uci);
    if (!m || !pos.isLegal(m)) break;
    sans.push(makeSan(pos, m));
    pos.play(m);
    positions.push(pos.clone());
  }
  return { positions, sans };
}

/**
 * Material change for `side` over an engine line, as a range. The line is
 * read at every quiet point from four plies on (a move that isn't a capture,
 * so no exchange is half-finished). `low` is the least `side` comes out with
 * and `high` the most, so a claim can be made only when it holds all the way:
 * "you could have won a rook" needs `low`, "you lose a piece" needs `high`.
 * A rook won on move two and lost again on move three is not a rook won.
 *
 * A line that stops in the middle of an exchange can't be trusted at its last
 * move, so that position only ever counts against a claim of winning material.
 */
function materialSwing(fen: string, pv: string[], side: Color): { low: number; high: number; sans: string[] } {
  const { positions, sans } = playLine(fen, pv, pv.length);
  const last = positions.length - 1;
  const start = materialBalance(positions[0], side);
  const at = (i: number) => materialBalance(positions[i], side) - start;
  const isCapture = (i: number) => i >= 1 && positions[i].board.occupied.size() < positions[i - 1].board.occupied.size();
  const quiet: number[] = [];
  for (let i = Math.min(4, last); i <= last; i++) if (!isCapture(i)) quiet.push(at(i));
  // No quiet point at all (a short line that ends on a capture): nothing is proven either way.
  if (quiet.length === 0) quiet.push(0);
  return { low: Math.min(...quiet, at(last)), high: Math.max(...quiet), sans };
}

/** The least material `side` is sure to come out with over an engine line (see materialSwing), in pawns. */
export function provenGain(fen: string, pv: string[], side: Color): number {
  return materialSwing(fen, pv, side).low;
}

function pieceAt(pos: Chess, sq: Square) {
  return pos.board.get(sq);
}

/** Pieces of `side` that `attacker` on `from` attacks, which are worth more than it or undefended (or the king). */
export function forkTargets(fen: string, from: string): { square: string; role: Role }[] {
  const pos = load(fen);
  const sq = parseSquare(from);
  const piece = pieceAt(pos, sq);
  if (!piece) return [];
  const victimColor = piece.color === "white" ? "black" : "white";
  const targets: { square: string; role: Role }[] = [];
  for (const t of attacks(piece, sq, pos.board.occupied)) {
    const victim = pos.board.get(t);
    if (!victim || victim.color !== victimColor) continue;
    const defended = pos.kingAttackers(t, victimColor, pos.board.occupied).nonEmpty();
    if (victim.role === "king" || VALUE[victim.role] > VALUE[piece.role] || (!defended && victim.role !== "pawn")) {
      targets.push({ square: makeSquare(t), role: victim.role });
    }
  }
  return targets;
}

function parseSquare(name: string): Square {
  return (name.charCodeAt(0) - 97 + (Number(name[1]) - 1) * 8) as Square;
}

const DIRECTIONS: Record<"rook" | "bishop", [number, number][]> = {
  rook: [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ],
  bishop: [
    [1, 1],
    [1, -1],
    [-1, 1],
    [-1, -1],
  ],
};

function step(sq: Square, df: number, dr: number): Square | undefined {
  const f = (sq % 8) + df;
  const r = Math.floor(sq / 8) + dr;
  return f < 0 || f > 7 || r < 0 || r > 7 ? undefined : ((r * 8 + f) as Square);
}

/**
 * Pins and skewers by the long-range piece on `from`: along each of its lines,
 * the first enemy piece and the enemy piece straight behind it. A pin when the
 * one behind is worth more (or is the king); a skewer when the one in front is
 * the king or worth more than the one behind.
 */
export function lineTargets(pos: Chess, from: Square): { kind: "pin" | "skewer"; front: { square: string; role: Role }; back: { square: string; role: Role } }[] {
  const piece = pos.board.get(from);
  if (!piece || (piece.role !== "rook" && piece.role !== "bishop" && piece.role !== "queen")) return [];
  const dirs = piece.role === "queen" ? [...DIRECTIONS.rook, ...DIRECTIONS.bishop] : DIRECTIONS[piece.role];
  const out: ReturnType<typeof lineTargets> = [];
  for (const [df, dr] of dirs) {
    let sq = step(from, df, dr);
    let front: { sq: Square; role: Role } | null = null;
    while (sq !== undefined) {
      const p = pos.board.get(sq);
      if (p) {
        if (p.color === piece.color) break;
        if (!front) front = { sq, role: p.role };
        else {
          const f = { square: makeSquare(front.sq), role: front.role };
          const b = { square: makeSquare(sq), role: p.role };
          if (front.role !== "king" && (p.role === "king" || VALUE[p.role] > VALUE[front.role])) out.push({ kind: "pin", front: f, back: b });
          else if (p.role !== "pawn" && (front.role === "king" || VALUE[front.role] > VALUE[p.role])) out.push({ kind: "skewer", front: f, back: b });
          break;
        }
      }
      sq = step(sq, df, dr);
    }
  }
  return out;
}

/** Enemy pieces that `by`'s long-range pieces newly attack because a piece moved out of their way: the king, something worth more than the attacker, or something undefended. */
function discoveredTargets(before: Chess, after: Chess, movedTo: Square, by: Color): { square: string; role: Role }[] {
  const enemy = by === "white" ? "black" : "white";
  const out: { square: string; role: Role }[] = [];
  for (const sq of after.board[by]) {
    if (sq === movedTo) continue;
    const piece = after.board.get(sq)!;
    if (piece.role !== "rook" && piece.role !== "bishop" && piece.role !== "queen") continue;
    const now = attacks(piece, sq, after.board.occupied);
    const was = attacks(piece, sq, before.board.occupied);
    for (const t of now) {
      if (was.has(t)) continue;
      const victim = after.board.get(t);
      if (!victim || victim.color !== enemy) continue;
      const defended = after.kingAttackers(t, enemy, after.board.occupied).nonEmpty();
      if (victim.role === "king" || VALUE[victim.role] > VALUE[piece.role] || (!defended && victim.role !== "pawn")) out.push({ square: makeSquare(t), role: victim.role });
    }
  }
  return out;
}

/** The shape of a move, if it's a tactic: a fork, a discovered attack, a pin or a skewer. Checked on the board after the move. */
export function tacticOf(fen: string, uci: string): LineTactic | null {
  const before = load(fen);
  const m = parseUci(uci) as { from: Square; to: Square } | undefined;
  if (!m || m.from === undefined || !before.isLegal(m)) return null;
  const by = before.turn;
  const after = before.clone();
  after.play(m);
  const fork = forkTargets(makeFen(after.toSetup()), makeSquare(m.to));
  if (fork.length >= 2) return { kind: "fork", targets: fork };
  const disc = discoveredTargets(before, after, m.to, by);
  if (disc.length > 0) return { kind: "discovered", targets: disc };
  const line = lineTargets(after, m.to)[0];
  if (line) return { kind: line.kind, targets: [line.front, line.back] };
  return null;
}

/** After a forced mate line, is the mated king stuck on its back rank behind its own pawns? */
function isBackRankMate(fen: string, pv: string[], plies: number): boolean {
  const { positions } = playLine(fen, pv, plies);
  const final = positions.at(-1)!;
  if (!final.isCheckmate()) return false;
  const kingSq = final.board.kingOf(final.turn);
  if (kingSq === undefined) return false;
  const rank = Math.floor(kingSq / 8);
  const backRank = final.turn === "white" ? 0 : 7;
  if (rank !== backRank) return false;
  const checkers = final.kingAttackers(kingSq, final.turn === "white" ? "black" : "white", final.board.occupied);
  for (const c of checkers) {
    const role = final.board.get(c)?.role;
    if ((role === "rook" || role === "queen") && Math.floor(c / 8) === backRank) return true;
  }
  return false;
}

export interface MoveContext {
  fenBefore: string;
  fenAfter: string;
  playedUci: string;
  mover: Color;
  before: PositionEval;
  after: PositionEval;
  /** Half-move number from the start of the game (0-based), for opening habits. */
  plyIndex?: number;
  /** Squares the mover's earlier moves landed on. */
  earlierDestinations?: string[];
}

const START_SQUARES: Record<Color, Record<"knight" | "bishop", string[]>> = {
  white: { knight: ["b1", "g1"], bishop: ["c1", "f1"] },
  black: { knight: ["b8", "g8"], bishop: ["c8", "f8"] },
};

/** Knights and bishops still on their starting squares. */
function undevelopedMinors(pos: Chess, side: Color): number {
  let n = 0;
  for (const role of ["knight", "bishop"] as const) {
    for (const sq of START_SQUARES[side][role]) {
      const p = pos.board.get(parseSquare(sq));
      if (p && p.color === side && p.role === role) n++;
    }
  }
  return n;
}

/** Promotions: one the better move makes and the played move doesn't, or one the played move lets the opponent make. */
function promotionMotifs(ctx: MoveContext): Motif[] {
  const { fenBefore, fenAfter, playedUci, before, after } = ctx;
  const out: Motif[] = [];
  const promotes = (u: string | undefined) => !!u && u.length === 5;
  // The mover's moves in the best line are at 0, 2, 4; in the played line (after the move) at 1, 3.
  const best = playLine(fenBefore, before.pv, 5);
  const mine = best.sans.findIndex((_, i) => i % 2 === 0 && promotes(before.pv[i]));
  const played = promotes(playedUci) || playLine(fenAfter, after.pv, 4).sans.some((_, i) => i % 2 === 1 && promotes(after.pv[i]));
  if (before.pv[0] !== playedUci && mine >= 0 && !played) out.push({ kind: "missedPromotion", bestSan: best.sans[0], square: before.pv[mine].slice(2, 4) });
  // The opponent's moves after the played move are at 0, 2, 4; in the best line at 1, 3, 5.
  const reply = playLine(fenAfter, after.pv, 5);
  const theirs = reply.sans.findIndex((_, i) => i % 2 === 0 && promotes(after.pv[i]));
  const theirsAnyway = playLine(fenBefore, before.pv, 6).sans.some((_, i) => i % 2 === 1 && promotes(before.pv[i]));
  if (theirs >= 0 && !theirsAnyway) out.push({ kind: "allowsPromotion", square: after.pv[theirs].slice(2, 4), firstSan: reply.sans[0] });
  return out;
}

const KING_SIDE = new Set(["f", "g", "h"]);
const QUEEN_SIDE = new Set(["a", "b", "c"]);

/**
 * Plans and principles, only when nothing concrete (material, mate,
 * promotion) explains the move: swapping pieces when behind, not swapping
 * when ahead, and moving a pawn from in front of your castled king when the
 * engine's line then comes straight at it.
 */
function planMotifs(ctx: MoveContext): Motif[] {
  const { fenBefore, fenAfter, playedUci, mover, before, after } = ctx;
  const out: Motif[] = [];
  const pos = load(fenBefore);
  const m = parseUci(playedUci) as { from: Square; to: Square } | undefined;
  if (!m || m.from === undefined) return out;
  const piece = pos.board.get(m.from);
  if (!piece) return out;
  const balance = materialBalance(pos, mover);
  const isTrade = (fen: string, uci: string | undefined, reply: string | undefined) => {
    const p = load(fen);
    const mv = uci ? (parseUci(uci) as { from: Square; to: Square } | undefined) : undefined;
    if (!mv || mv.from === undefined) return null;
    const a = p.board.get(mv.from);
    const v = p.board.get(mv.to);
    if (!a || !v || v.color === a.color || a.role === "pawn" || a.role === "king" || VALUE[a.role] !== VALUE[v.role]) return null;
    return reply && reply.slice(2, 4) === uci!.slice(2, 4) ? v.role : null;
  };

  const traded = isTrade(fenBefore, playedUci, after.pv[0]);
  const bestTrades = isTrade(fenBefore, before.pv[0], before.pv[1]);
  if (traded && balance <= -2 && !bestTrades) out.push({ kind: "tradeWhenBehind", behind: -balance, role: traded });
  if (!traded && balance >= 2 && bestTrades && !pos.board.get(m.to)) {
    out.push({ kind: "avoidedTrade", ahead: balance, bestSan: playLine(fenBefore, before.pv, 1).sans[0] ?? "" });
  }

  // The castled king's shelter.
  const king = pos.board.kingOf(mover);
  if (piece.role === "pawn" && king !== undefined) {
    const kingName = makeSquare(king);
    const home = mover === "white" ? "1" : "8";
    const shelter = mover === "white" ? ["2", "3"] : ["7", "6"];
    const from = makeSquare(m.from);
    const side = KING_SIDE.has(kingName[0]) && kingName[0] !== "f" ? KING_SIDE : QUEEN_SIDE.has(kingName[0]) ? QUEEN_SIDE : null;
    const bestMove = before.pv[0] ? (parseUci(before.pv[0]) as { from: Square } | undefined) : undefined;
    const bestToo = !!bestMove && pos.board.get(bestMove.from)?.role === "pawn" && !!side?.has(before.pv[0][0]);
    if (kingName[1] === home && side && side.has(from[0]) && shelter.includes(from[1]) && !bestToo) {
      // The opponent's next three moves in the engine's line: a check, or a piece landing next to the king.
      const { positions, sans } = playLine(fenAfter, after.pv, 5);
      const zone = kingAttacks(king);
      for (let i = 0; i < sans.length; i += 2) {
        const to = parseUci(after.pv[i]) as { to: Square } | undefined;
        const check = positions[i + 1].isCheck();
        if (check || (to && zone.has(to.to))) {
          out.push({ kind: "kingOpened", pawnFrom: from, firstSan: sans[0], check });
          break;
        }
      }
    }
  }
  return out;
}

/** Opening and placement habits. Only used when the move also lost ground, so they're never nagging. */
function positionalMotifs(ctx: MoveContext): Motif[] {
  const out: Motif[] = [];
  const pos = load(ctx.fenBefore);
  const m = parseUci(ctx.playedUci) as { from: Square; to: Square } | undefined;
  if (!m || m.from === undefined) return out;
  const piece = pos.board.get(m.from);
  if (!piece) return out;
  const capture = pos.board.get(m.to) !== undefined;
  const to = makeSquare(m.to);
  const ply = ctx.plyIndex ?? 99;

  if (piece.role === "knight" && !capture && (to[0] === "a" || to[0] === "h")) {
    const controls = attacks(piece, m.to, pos.board.occupied).size();
    const before = attacks(piece, m.from, pos.board.occupied).size();
    if (controls < before) out.push({ kind: "knightOnRim", square: to, controls, couldControl: before });
  }

  if (piece.role === "queen" && !capture && ply < 16 && undevelopedMinors(pos, ctx.mover) >= 2) {
    out.push({ kind: "earlyQueen", square: to });
  }

  if (
    ply < 20 &&
    !capture &&
    (piece.role === "knight" || piece.role === "bishop") &&
    ctx.earlierDestinations?.includes(makeSquare(m.from)) &&
    undevelopedMinors(pos, ctx.mover) >= 2
  ) {
    // Skip forced retreats: a piece that was attacked by something cheaper had to move.
    const enemy = ctx.mover === "white" ? "black" : "white";
    const attackers = pos.kingAttackers(m.from, enemy, pos.board.occupied);
    let threatened = false;
    for (const a of attackers) {
      const r = pos.board.get(a)?.role;
      if (r && VALUE[r] < VALUE[piece.role]) threatened = true;
    }
    if (!threatened && pos.kingAttackers(m.from, ctx.mover, pos.board.occupied).isEmpty() && attackers.nonEmpty()) threatened = true;
    if (!threatened) out.push({ kind: "samePieceTwice", role: piece.role, square: to });
  }
  return out;
}

/**
 * Material the played move costs compared with the engine's best move, in
 * pawns, counted cautiously: the least the best line keeps against the most
 * the played line keeps. 3 or more means a piece was lost that needn't have
 * been. Used to grade moves in positions that were already bad, where
 * winning chances barely move but a piece is still a piece.
 */
export function materialCost(ctx: Pick<MoveContext, "fenBefore" | "fenAfter" | "playedUci" | "mover" | "before" | "after">): number {
  const { fenBefore, fenAfter, playedUci, mover, before, after } = ctx;
  if (!before.pv.length || before.pv[0] === playedUci || !after.pv.length) return 0;
  const gainedByMove = materialBalance(load(fenAfter), mover) - materialBalance(load(fenBefore), mover);
  const best = materialSwing(fenBefore, before.pv, mover).low;
  const played = gainedByMove + materialSwing(fenAfter, after.pv, mover).high;
  return Math.max(0, best - played);
}

/** Facts about one move, most important first. */
export function detectMotifs(ctx: MoveContext): Motif[] {
  const { fenBefore, fenAfter, playedUci, mover, before, after } = ctx;
  const sign = mover === "white" ? 1 : -1;
  const motifs: Motif[] = [];
  const bestUci = before.pv[0];

  // Mates, in the mover's view.
  const mateBefore = before.mate !== null ? before.mate * sign : null;
  const mateAfter = after.mate !== null ? after.mate * sign : null;
  if (mateAfter !== null && mateAfter < 0) {
    const n = -mateAfter;
    const { sans } = playLine(fenAfter, after.pv, 1);
    motifs.push({ kind: "allowsMate", inMoves: n, firstSan: sans[0] ?? "", backRank: isBackRankMate(fenAfter, after.pv, n * 2 - 1) });
  }
  if (mateBefore !== null && mateBefore > 0 && !(mateAfter !== null && mateAfter > 0) && playedUci !== bestUci) {
    const { sans } = playLine(fenBefore, before.pv, 1);
    motifs.push({ kind: "missedMate", inMoves: mateBefore, bestSan: sans[0] ?? "" });
  }

  // Material the opponent wins after this move. What the move itself took (a capture, en passant,
  // a promotion) is counted too, so an even trade is never described as a piece left hanging.
  const posBefore = load(fenBefore);
  const posAfter = load(fenAfter);
  const played = parseUci(playedUci) as { from: Square; to: Square } | undefined;
  const gainedByMove = materialBalance(posAfter, mover) - materialBalance(posBefore, mover);
  const capturedPiece = played ? posBefore.board.get(played.to) : undefined;
  // What the move took, when it was a capture (a pawn for en passant).
  const taken: Role | undefined =
    capturedPiece && capturedPiece.color !== mover
      ? capturedPiece.role
      : played && gainedByMove === 1 && posBefore.board.get(played.from)?.role === "pawn" && posAfter.board.get(played.to)?.role === "pawn"
        ? "pawn"
        : undefined;
  const { high: afterHigh, sans: replySans } = materialSwing(fenAfter, after.pv, mover);
  const grossLost = -afterHigh; // the least the opponent wins back after the move
  const netLost = grossLost - gainedByMove; // the same, counted from before the move
  const reply = after.pv[0] ? (parseUci(after.pv[0]) as { from: Square; to: Square } | undefined) : undefined;
  const recapture = !!reply && !!played && reply.to === played.to;
  // Either the move loses material outright, or it takes something and then loses a different
  // piece. A capture that is simply taken back is a trade, and neither of these.
  const outright = netLost >= 1;
  const afterTaking = !outright && grossLost >= 2 && taken && !recapture ? taken : undefined;
  if ((outright || afterTaking) && reply) {
    const lost = outright ? netLost : grossLost;
    const victim = posAfter.board.get(reply.to);
    const attacker = posAfter.board.get(reply.from);
    // Taken and taken back by something worth no more: that capture is a trade, and the loss comes later in the line.
    const retake = after.pv[1] ? (parseUci(after.pv[1]) as { to: Square } | undefined) : undefined;
    const tradedOff = !!victim && !!attacker && retake?.to === reply.to && VALUE[attacker.role] >= VALUE[victim.role];
    if (victim && attacker && victim.color === mover && !tradedOff) {
      const undefended = posAfter.kingAttackers(reply.to, mover, posAfter.board.occupied).isEmpty();
      motifs.push({
        kind: "hangs",
        square: makeSquare(reply.to),
        role: victim.role,
        byRole: attacker.role,
        bySquare: makeSquare(reply.from),
        movedPiece: played?.to === reply.to,
        undefended,
        lost,
        afterTaking,
      });
    } else if (attacker) {
      const posReply = playLine(fenAfter, after.pv, 1).positions.at(-1)!;
      const targets = forkTargets(makeFen(posReply.toSetup()), makeSquare(reply.to));
      // A forking piece that is taken on the spot isn't forking anything: the loss comes some other way.
      const shape = retake?.to !== reply.to ? tacticOf(fenAfter, after.pv[0]) : null;
      if (targets.length >= 2 && retake?.to !== reply.to) {
        motifs.push({ kind: "fork", bySquare: makeSquare(reply.to), byRole: attacker.role, replySan: replySans[0], targets, lost, afterTaking });
      } else if (shape && shape.kind !== "fork") {
        // The reply lines up on your pieces, or uncovers an attack: the material goes because of that.
        motifs.push({
          kind: shape.kind,
          byRole: attacker.role,
          bySquare: makeSquare(reply.to),
          replySan: replySans[0] ?? "",
          front: shape.targets[0],
          back: shape.targets[1] ?? null,
          lost,
          afterTaking,
        });
      } else {
        motifs.push({ kind: "materialLoss", lost, replySan: replySans[0] ?? "", afterTaking });
      }
    } else {
      motifs.push({ kind: "materialLoss", lost, replySan: replySans[0] ?? "", afterTaking });
    }
  }

  // Material the better move would have won.
  if (bestUci && playedUci !== bestUci) {
    const { low: gain, sans } = materialSwing(fenBefore, before.pv, mover);
    // What the better move wins for certain, against the most the played move keeps: only a real difference is reported.
    if (gain >= 1 && gain - (gainedByMove + afterHigh) >= 1) {
      const m = parseUci(bestUci) as { to: Square } | undefined;
      const captured = m ? posBefore.board.get(m.to) : undefined;
      const tactic = tacticOf(fenBefore, bestUci);
      motifs.push({ kind: "missedMaterial", gain, bestSan: sans[0] ?? "", role: captured?.role ?? null, ...(tactic ? { tactic } : {}) });
    }
  }

  return [...motifs, ...promotionMotifs(ctx), ...(motifs.length ? [] : planMotifs(ctx)), ...positionalMotifs(ctx)];
}

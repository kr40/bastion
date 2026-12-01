import { Chess } from "chessops/chess";
import { parseFen } from "chessops/fen";
import { makeSquare, makeUci } from "chessops/util";
import type { Move, Role } from "chessops/types";
import { VALUE } from "@/lib/analysis/motifs";
import type { Color } from "./types";

function load(fen: string): Chess {
  return Chess.fromSetup(parseFen(fen).unwrap()).unwrap();
}

/**
 * Pieces of `color` that can be won: attacked by the other side and either
 * undefended or attacked by something worth less. Kings are left out.
 */
export function hangingPieces(fen: string, color: Color): { square: string; role: Role }[] {
  const pos = load(fen);
  const enemy = color === "white" ? "black" : "white";
  const out: { square: string; role: Role }[] = [];
  for (const sq of pos.board[color]) {
    const piece = pos.board.get(sq)!;
    if (piece.role === "king") continue;
    const attackers = pos.kingAttackers(sq, enemy, pos.board.occupied);
    if (attackers.isEmpty()) continue;
    const defenders = pos.kingAttackers(sq, color, pos.board.occupied.without(sq));
    let cheapest = Infinity;
    for (const a of attackers) cheapest = Math.min(cheapest, VALUE[pos.board.get(a)!.role] || 100);
    if (defenders.isEmpty() || cheapest < VALUE[piece.role]) out.push({ square: makeSquare(sq), role: piece.role });
  }
  return out;
}

function legalMoves(pos: Chess): Move[] {
  const out: Move[] = [];
  for (const [from, tos] of pos.allDests()) {
    for (const to of tos) {
      const piece = pos.board.get(from)!;
      const promo = piece.role === "pawn" && (to >> 3 === 7 || to >> 3 === 0);
      if (promo) for (const r of ["queen", "rook", "bishop", "knight"] as Role[]) out.push({ from, to, promotion: r });
      else out.push({ from, to });
    }
  }
  return out;
}

function matesInOne(pos: Chess): Move[] {
  return legalMoves(pos).filter((m) => {
    const p = pos.clone();
    p.play(m);
    return p.isCheckmate();
  });
}

/**
 * Moves that force checkmate in `n` moves (1 or 2), found by brute force.
 * For two: every reply must allow a mate in one. Returned as UCI.
 */
export function forcingMates(fen: string, n: 1 | 2): string[] {
  const pos = load(fen);
  if (n === 1) return matesInOne(pos).map(makeUci);
  return legalMoves(pos)
    .filter((m) => {
      const p = pos.clone();
      p.play(m);
      if (p.isCheckmate()) return false; // that's a mate in one
      const replies = legalMoves(p);
      if (replies.length === 0) return false; // stalemate
      return replies.every((r) => {
        const q = p.clone();
        q.play(r);
        return matesInOne(q).length > 0;
      });
    })
    .map(makeUci);
}

/** For a mate-in-two: after your first move, the reply that is hardest to see past (the one with fewest mates). */
export function toughestReply(fen: string): string | null {
  const pos = load(fen);
  let best: { uci: string; mates: number } | null = null;
  for (const r of legalMoves(pos)) {
    const q = pos.clone();
    q.play(r);
    const mates = matesInOne(q).length;
    if (!best || mates < best.mates) best = { uci: makeUci(r), mates };
  }
  return best?.uci ?? null;
}

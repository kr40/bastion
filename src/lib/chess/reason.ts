import { attacks } from "chessops/attacks";
import { Chess } from "chessops/chess";
import { parseFen } from "chessops/fen";
import type { Square } from "chessops/types";
import { makeSquare, parseUci } from "chessops/util";

/**
 * Why this move (PLAN-3 phase 27): a short reason for an opening move, from
 * facts about the board only (develops, castles, takes space, attacks,
 * defends, prepares castling). Every phrase is checked on the position; when
 * none applies, there's no reason rather than a made-up one.
 */

const VALUE: Record<string, number> = { pawn: 1, knight: 3, bishop: 3, rook: 5, queen: 9, king: 0 };
const NAME: Record<string, string> = { pawn: "pawn", knight: "knight", bishop: "bishop", rook: "rook", queen: "queen", king: "king" };

function load(fen: string): Chess | null {
  const s = parseFen(fen);
  if (s.isErr) return null;
  const p = Chess.fromSetup(s.value);
  return p.isErr ? null : p.value;
}

export function moveReason(fen: string, uci: string): string | null {
  const pos = load(fen);
  const m = uci ? (parseUci(uci) as { from: Square; to: Square } | undefined) : undefined;
  if (!pos || !m || m.from === undefined || !pos.isLegal(m)) return null;
  const me = pos.turn;
  const them = me === "white" ? "black" : "white";
  const piece = pos.board.get(m.from)!;
  const target = pos.board.get(m.to);
  const after = pos.clone();
  after.play(m);
  const parts: string[] = [];

  // Castling.
  if (piece.role === "king" && Math.abs((m.from % 8) - (m.to % 8)) >= 2) return "Castles: the king goes to safety and a rook comes toward the center.";
  if (piece.role === "king" && target?.role === "rook" && target.color === me) return "Castles: the king goes to safety and a rook comes toward the center.";

  if (target && target.color === them) parts.push(`takes the ${NAME[target.role]}`);

  const homeRank = me === "white" ? 0 : 7;
  const fromRank = Math.floor(m.from / 8);
  const toRank = Math.floor(m.to / 8);
  if ((piece.role === "knight" || piece.role === "bishop") && fromRank === homeRank) parts.push(`develops the ${NAME[piece.role]}`);

  // Pawns to the centre take space.
  const file = m.to % 8;
  const ahead = me === "white" ? toRank : 7 - toRank;
  if (piece.role === "pawn" && file >= 2 && file <= 5 && ahead >= 3 && !target) parts.push("takes space in the center");

  // What the moved piece attacks now that it didn't before: worth more than it, or undefended.
  const nowHits: string[] = [];
  for (const sq of attacks(piece.role === "pawn" ? { role: "pawn", color: me } : piece, m.to, after.board.occupied)) {
    const v = after.board.get(sq);
    if (!v || v.color !== them || v.role === "king") continue;
    const defended = after.kingAttackers(sq, them, after.board.occupied).nonEmpty();
    if (VALUE[v.role] > VALUE[piece.role] || (!defended && v.role !== "pawn")) nowHits.push(`the ${NAME[v.role]} on ${makeSquare(sq)}`);
  }
  if (nowHits.length) parts.push(`attacks ${nowHits.slice(0, 2).join(" and ")}`);
  if (after.isCheck()) parts.push("gives check");

  // Prepares castling: the squares between king and rook on the short side become empty.
  const kingHome = me === "white" ? 4 : 60;
  if (pos.board.get(kingHome as Square)?.role === "king" && pos.castles.castlingRights.has((me === "white" ? 7 : 63) as Square)) {
    const between = me === "white" ? [5, 6] : [61, 62];
    const emptyBefore = between.every((s) => !pos.board.get(s as Square));
    const emptyAfter = between.every((s) => !after.board.get(s as Square));
    if (!emptyBefore && emptyAfter) parts.push("clears the way to castle");
  }

  // A piece that was under attack (by something cheaper, or with no defender) and isn't any more.
  const threatened = (p: Chess, sq: Square, role: string) => {
    let cheaper = false;
    for (const a of p.kingAttackers(sq, them, p.board.occupied)) if (VALUE[p.board.get(a)!.role] < VALUE[role]) cheaper = true;
    const attacked = p.kingAttackers(sq, them, p.board.occupied).nonEmpty();
    const defended = p.kingAttackers(sq, me, p.board.occupied).nonEmpty();
    return cheaper || (attacked && !defended);
  };
  if (piece.role !== "pawn" && piece.role !== "king" && !target && threatened(pos, m.from, piece.role) && !threatened(after, m.to, piece.role)) {
    parts.push(`moves the ${NAME[piece.role]} out of attack`);
  }

  // A pawn move that opens a line for a bishop or the queen behind it.
  if (piece.role === "pawn" && parts.length === 0) {
    const reach = (p: Chess) => {
      let n = 0;
      for (const sq of p.board[me]) {
        const q = p.board.get(sq)!;
        if (q.role === "bishop" || q.role === "queen") n += attacks(q, sq, p.board.occupied).size();
      }
      return n;
    };
    if (reach(after) - reach(pos) >= 2) parts.push("opens a line for your pieces");
    else {
      const covers = [...attacks({ role: "pawn", color: me }, m.to, after.board.occupied)].map((sq) => makeSquare(sq));
      if (covers.length) parts.push(`controls ${covers.join(" and ")}`);
    }
  }

  if (!parts.length) return null;
  const text = parts.slice(0, 3).join(", ");
  return `${text.charAt(0).toUpperCase()}${text.slice(1)}.`;
}

// Reading a book's printed solutions (PLAN-4 phase 35, My courses).
//
// A solution is prose with moves in it: "1.Qxc7+ Forcing the king to a bad
// square. 1...Kxc7 2.Ba5+ Skewering the king and rook." The main line is
// recovered by following the move numbers and playing each move on the board;
// a move that repeats a number already played starts a side line, which is
// skipped until the prose resumes.
import { Chess } from "chessops/chess";
import { makeFen, parseFen } from "chessops/fen";
import { parseSan } from "chessops/san";
import { makeUci } from "chessops/util";

const SAN = /^(?:O-O(?:-O)?|[KQRBN]?[a-h]?[1-8]?x?[a-h][1-8](?:=?[QRBN])?)[+#]?$/;

/** Splits solution prose into tokens: { ply?: number, san?: string, word?: true }. Ply 0 is White's first move. */
export function tokens(body) {
  const out = [];
  const parts = body
    .replace(/0-0-0/g, "O-O-O")
    .replace(/0-0/g, "O-O")
    .replace(/(\d+)\s*\.\.\.\s*/g, " $1... ")
    .replace(/(\d+)\.(?!\.)\s*/g, " $1. ")
    .split(/\s+/)
    .filter(Boolean);
  let pending = null; // ply announced by a number token
  let last = null; // ply of the previous token if it was a move
  for (const p of parts) {
    const num = /^(\d+)\.(\.\.)?$/.exec(p);
    if (num) {
      pending = (Number(num[1]) - 1) * 2 + (num[2] ? 1 : 0);
      continue;
    }
    const clean = p.replace(/[!?]+/g, "").replace(/[.,;:)]+$/, "").replace(/^\(/, "");
    if (SAN.test(clean) && (pending !== null || last !== null)) {
      const ply = pending !== null ? pending : last + 1;
      out.push({ ply, san: clean });
      last = ply;
      pending = null;
      // A full stop after a move ends the run of moves.
      if (/[.;:]$/.test(p)) last = null;
    } else {
      out.push({ word: true });
      pending = null;
      last = null;
    }
  }
  return out;
}

/**
 * The main line of a solution, played from a position.
 * board: the piece placement; returns { fen, sans, ucis, black } or null when the first move isn't legal.
 */
export function mainLine(board, body) {
  const toks = tokens(body);
  const first = toks.find((t) => t.san);
  if (!first) return null;
  const black = first.ply % 2 === 1;
  for (const castle of ["-", "KQkq", "KQ", "kq"]) {
    const setup = parseFen(`${board} ${black ? "b" : "w"} ${castle} - 0 1`);
    if (setup.isErr) continue;
    const made = Chess.fromSetup(setup.value);
    if (made.isErr) continue;
    const pos = made.value;
    const fen = makeFen(pos.toSetup());
    const sans = [];
    const ucis = [];
    let expected = first.ply;
    let side = false;
    for (const t of toks) {
      if (t.word) {
        side = false;
        continue;
      }
      if (t.ply < expected) {
        side = true;
        continue;
      }
      if (side || t.ply !== expected) continue;
      const mv = parseSan(pos, t.san);
      if (!mv) {
        if (sans.length === 0) break;
        continue;
      }
      ucis.push(makeUci(mv));
      sans.push(t.san);
      pos.play(mv);
      expected++;
    }
    if (sans.length > 0) return { fen, sans, ucis, black, firstPly: first.ply };
  }
  return null;
}

/**
 * Numbered entries of a solutions section: "12 1...Nxg6 Black wins the rook".
 * Numbers must run upward one at a time, which keeps wrapped prose from being mistaken for an entry.
 */
export function entries(text, startAt = 1) {
  const lines = text.split(/\r?\n/);
  const out = new Map();
  let want = startAt;
  let current = null;
  for (const line of lines) {
    const m = /^\s*(\d{1,4})\s+(\S.*)$/.exec(line);
    if (m && Number(m[1]) === want) {
      current = want;
      out.set(current, m[2].trim());
      want++;
      continue;
    }
    if (current !== null && line.trim()) out.set(current, `${out.get(current)} ${line.trim()}`);
  }
  return out;
}

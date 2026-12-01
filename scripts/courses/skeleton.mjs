// Solutions that survive only as rough scanned text (PLAN-4 phase 35, My courses).
//
// In a scanned book the piece symbols of a solution come out as noise
// ("1 .l"i:e8+ @g7 2 .h6#"), but the squares, captures, checks and move numbers
// are readable. That is enough: a move is recovered as "the legal move that
// lands on this square", and the engine settles the rare tie.
import { Chess } from "chessops/chess";
import { makeFen, parseFen } from "chessops/fen";
import { makeSan } from "chessops/san";
import { makeSquare, makeUci } from "chessops/util";

/**
 * Splits a page of two-column solutions (pdftotext -layout) into its columns, left then right.
 * The right column starts where most lines resume after a wide gap.
 */
export function columns(pageText) {
  const lines = pageText.split(/\r?\n/);
  const starts = new Map();
  for (const line of lines) {
    for (const m of line.matchAll(/\s{3,}(?=\S)/g)) {
      const at = m.index + m[0].length;
      if (at > 35) starts.set(at, (starts.get(at) ?? 0) + 1);
    }
  }
  const split = [...starts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  if (!split) return [pageText];
  const left = [];
  const right = [];
  for (const line of lines) {
    // A line belongs to the right column from the gap nearest the split.
    let cut = line.length;
    let nearest = 7;
    for (const m of line.matchAll(/\s{2,}(?=\S)/g)) {
      const at = m.index + m[0].length;
      if (Math.abs(at - split) < nearest) {
        nearest = Math.abs(at - split);
        cut = m.index;
      }
    }
    if (cut === line.length && line.length - line.trimStart().length >= split - 6) cut = 0;
    left.push(line.slice(0, cut));
    right.push(line.slice(cut));
  }
  return [left.join("\n"), right.join("\n")];
}

/**
 * Numbered entries from solution text: "74 - 1 .Re8+ ...". The scan often puts spaces inside a
 * number ("1 1 4 - "), and entries must run upward one at a time.
 */
export function scannedEntries(text, startAt) {
  const out = new Map();
  let want = startAt;
  let current = null;
  for (const line of text.split(/\r?\n/)) {
    const m = /^\s*((?:\d\s?){1,4})\s*-\s*(.*)$/.exec(line);
    const n = m ? Number(m[1].replace(/\s+/g, "")) : NaN;
    // The next number, or one a little further on when the scan lost an entry's number; a real entry starts with move 1.
    if (m && n >= want && n <= want + 12 && (n === want || /^1\s*\./.test(m[2].trim()))) {
      current = n;
      out.set(current, m[2].trim());
      want = n + 1;
    } else if (current !== null && line.trim()) out.set(current, `${out.get(current)} ${line.trim()}`);
  }
  return out;
}

/**
 * The main line of a scanned solution as a skeleton: for each move, the square it lands on and
 * what the notation says about it. Side lines in brackets are dropped.
 * Returns { blackFirst, moves: [{ to, capture, check, mate, promotion }] }.
 */
export function skeleton(entry) {
  let s = entry;
  // Drop bracketed side lines, innermost first.
  for (let i = 0; i < 4; i++) s = s.replace(/\[[^\[\]]*\]/g, " ").replace(/\([^()]*\)/g, " ");
  s = s.replace(/0\s*-\s*0\s*-\s*0/g, " O-O-O ").replace(/0\s*-\s*0/g, " O-O ");
  // Move numbers: "1 ." for White, "1 . . ." for Black.
  const marks = [...s.matchAll(/(\d+)\s*\.(\s*\.\s*\.)?/g)].map((m) => ({ at: m.index, end: m.index + m[0].length, no: Number(m[1]), black: !!m[2] }));
  if (marks.length === 0) return null;
  const moves = [];
  let expected = null; // ply index, 0 = White's first
  for (let k = 0; k < marks.length; k++) {
    const mark = marks[k];
    const ply = (mark.no - 1) * 2 + (mark.black ? 1 : 0);
    if (expected === null) expected = ply;
    if (ply !== expected) continue; // a repeated or skipped number: commentary or another solution
    const text = s.slice(mark.end, marks[k + 1]?.at ?? s.length);
    // Up to two moves follow a White number, one a Black number.
    const found = [...text.matchAll(/(O-O-O|O-O)|(x\s?)?([a-h])\s?([1-8])(?![a-h1-8])(\s?=?\s?\S{1,4})?/g)];
    let taken = 0;
    for (const f of found) {
      if (taken >= (mark.black ? 1 : 2)) break;
      // Words of commentary contain squares rarely, but stop at the first plain word after a move.
      const before = text.slice(0, f.index);
      if (taken > 0 && /[a-z]{4,}/i.test(before.slice(before.lastIndexOf(found[taken - 1][0]) + found[taken - 1][0].length))) break;
      const tail = text.slice(f.index + f[0].length, f.index + f[0].length + 3);
      const around = f[0] + tail;
      if (f[1]) moves.push({ castle: f[1], check: /^\s?\+/.test(tail), mate: /^\s?#/.test(tail) });
      else moves.push({ to: f[3] + f[4], capture: !!f[2], check: /\+/.test(around), mate: /#/.test(around), promotion: /=|[a-h][18]\S/.test(f[0]) });
      taken++;
      expected++;
    }
    if (taken === 0) break;
  }
  if (moves.length === 0) return null;
  return { blackFirst: marks[0].black, moves };
}

/**
 * Plays a skeleton from a position: at each move, the legal moves that land on the square
 * (and agree about capture, check and mate). `pick(fits, moveIndex)` chooses when several fit.
 * Returns { fen, ucis, sans, complete } or null when the first move fits nothing.
 */
export function playSkeleton(board, turn, sk, pick = (list) => list[0]) {
  for (const castle of ["-", "KQkq"]) {
    const setup = parseFen(`${board} ${turn} ${castle} - 0 1`);
    if (setup.isErr) continue;
    const made = Chess.fromSetup(setup.value);
    if (made.isErr) continue;
    const pos = made.value;
    const fen = makeFen(pos.toSetup());
    const ucis = [];
    const sans = [];
    let complete = true;
    for (const want of sk.moves) {
      const fits = [];
      for (const [from, dests] of pos.allDests()) {
        for (const to of dests) {
          const piece = pos.board.get(from);
          const promos = piece.role === "pawn" && (to >= 56 || to < 8) ? ["queen", "knight", "rook", "bishop"] : [undefined];
          for (const promotion of promos) {
            const move = { from, to, promotion };
            const san = makeSan(pos, move);
            if (want.castle) {
              if (san.replace(/[+#]/g, "") !== want.castle) continue;
            } else {
              if (san.startsWith("O-O")) continue;
              if (makeSquare(to) !== want.to) continue;
              if (want.capture !== san.includes("x")) continue;
            }
            if (want.mate && !san.endsWith("#")) continue;
            if (want.check && !/[+#]$/.test(san)) continue;
            fits.push({ move, san, uci: makeUci(move) });
          }
        }
      }
      if (fits.length === 0) {
        complete = false;
        break;
      }
      const chosen = fits.length === 1 ? fits[0] : pick(fits, ucis.length);
      ucis.push(chosen.uci);
      sans.push(chosen.san);
      pos.play(chosen.move);
    }
    if (ucis.length > 0) return { fen, ucis, sans, complete };
  }
  return null;
}

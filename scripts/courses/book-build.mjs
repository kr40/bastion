// Making a book's text interactive (PLAN-4 phase 35, My courses).
//
// linkMoves walks a book's blocks in reading order. Each figure with a board
// that could be read starts a position; the moves written in the text after it
// are played from there, and every move that is legal is recorded with where
// it sits in the text and the position it leads to. The reader turns those
// into clickable moves that show on the board.
import { existsSync, readdirSync } from "node:fs";
import path from "node:path";
import { Chess } from "chessops/chess";
import sharp from "sharp";
import { makeFen, parseFen } from "chessops/fen";
import { parseSan } from "chessops/san";
import { makeUci } from "chessops/util";

const TOKEN = /(\d{1,3})\s?(\.\.\.|…|\.)\s?|(O-O-O|O-O|0-0-0|0-0|[KQRBN]?[a-h]?[1-8]?x?[a-h][1-8](?:=?[QRBN])?)([+#])?/g;

function setup(board, turn, castle) {
  const s = parseFen(`${board} ${turn} ${castle} - 0 1`);
  if (s.isErr) return null;
  const p = Chess.fromSetup(s.value);
  return p.isErr ? null : p.value;
}

/** A position for a board and a side to move, or null when that isn't a legal position. */
export function position(board, turn) {
  return setup(board, turn, "KQkq") ?? setup(board, turn, "-");
}

export const fenOf = (pos) => makeFen(pos.toSetup());

/**
 * Links the moves in a run of paragraphs to positions.
 * blocks: [{ t: "fig", boards: [{ board }] } | { t: "p", text } | ...]; a block with `stop: true` (an exercise) ends the run.
 * `start` can give the position for text that has no figure of its own: { board, turn }.
 * Adds `moves: [{ s, e, fen, uci }]` to paragraphs and `fen` to each figure board that is a legal position.
 */
export function linkMoves(blocks, start = null) {
  /** Positions before each ply of the line being read, and the newest one. */
  let line = null; // { board, known: Map<ply, Chess>, tip: Chess | null, turn: "w" | "b" | null }
  const begin = (board, turn = null) => {
    line = { board, known: new Map(), tip: null, turn };
    if (turn) line.tip = position(board, turn);
  };
  if (start) begin(start.board, start.turn);
  let linked = 0;

  for (const b of blocks) {
    if (b.stop) {
      line = null;
      continue;
    }
    if (b.t === "fig") {
      for (const bd of b.boards ?? []) {
        const pos = position(bd.board, "w") ?? position(bd.board, "b");
        if (pos) bd.fen = fenOf(pos);
      }
      const first = (b.boards ?? []).find((bd) => bd.fen);
      if (first) begin(first.board);
      continue;
    }
    if (b.t !== "p" || !line) continue;
    const moves = [];
    let pending = null; // ply announced by a move number
    let lastEnd = -1; // where the previous move ended, to see if this one follows directly
    let lastPly = null;
    for (const m of b.text.matchAll(TOKEN)) {
      if (m[1] !== undefined) {
        pending = (Number(m[1]) - 1) * 2 + (m[2] === "." ? 0 : 1);
        continue;
      }
      const san = m[3].replace(/^0-0-0$/, "O-O-O").replace(/^0-0$/, "O-O");
      const s = m.index;
      const e = m.index + m[0].length;
      // Skip things that only look like moves: a square named in prose ("the pawn on d3") has no number and doesn't follow a move.
      // A move's "!" or "?" sits between it and the next move; it doesn't break the run.
      const follows = lastPly !== null && /^[\s.!?]*$/.test(b.text.slice(lastEnd, s));
      let ply = pending !== null ? pending : follows ? lastPly + 1 : null;
      pending = null;
      const tryAt = (pos) => {
        if (!pos) return null;
        const mv = parseSan(pos, san);
        if (!mv) return null;
        const next = pos.clone();
        next.play(mv);
        return { next, uci: makeUci(mv) };
      };
      let played = null;
      if (ply !== null) {
        const turn = ply % 2 === 0 ? "w" : "b";
        // The first numbered move after a figure says whose move the figure shows.
        // (When the side to move is already known, as for an exercise, only a move by that side can be the first.)
        if (line.known.size === 0 && (!line.turn || line.turn === turn)) {
          const base = position(line.board, turn);
          if (base) line.known.set(ply, base);
        }
        played = tryAt(line.known.get(ply));
        // A misnumbered move ("2...Ke7" for "1...Ke7") still follows from the newest position.
        if (!played && line.tip && line.tip.turn === (turn === "w" ? "white" : "black")) played = tryAt(line.tip);
        if (!played && line.tip) {
          played = tryAt(line.tip);
          if (played) ply = lastPly !== null ? lastPly + 1 : ply;
        }
        if (played) {
          line.known.set(ply + 1, played.next);
          line.tip = played.next;
          lastPly = ply;
        }
      } else if (/[KQRBNx+#=O]/.test(m[0])) {
        // A move named in passing ("Nd6+ certainly does that"): show it if it can be played now or from the figure, without moving on.
        played = tryAt(line.tip) ?? tryAt(position(line.board, "w")) ?? tryAt(position(line.board, "b"));
      }
      if (played) {
        moves.push({ s, e, fen: fenOf(played.next), uci: played.uci });
        linked++;
        lastEnd = e;
      } else if (ply !== null) lastPly = null;
    }
    if (moves.length) b.moves = moves;
  }
  return linked;
}

/**
 * A whole page as the book prints it, for a section of the reader: the rendered page (pdftoppm's
 * "p-012.png") with its margins trimmed, written to the course's figures. Returns the figure block.
 */
export async function pageFigure(pagesDir, figDir, n) {
  const file = readdirSync(pagesDir).find((f) => /^p-0*(\d+)\.png$/.exec(f)?.[1] === String(n));
  if (!file || !existsSync(path.join(pagesDir, file))) return null;
  const src = `p-${String(n).padStart(4, "0")}.png`;
  const info = await sharp(path.join(pagesDir, file)).trim({ threshold: 40 }).png({ palette: true, colours: 16 }).toFile(path.join(figDir, src));
  return { t: "fig", src, width: info.width, height: info.height, boards: [] };
}

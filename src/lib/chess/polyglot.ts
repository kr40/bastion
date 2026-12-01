import { POLYGLOT_RANDOM_HEX } from "./polyglot-keys";

/**
 * Polyglot opening books (.bin): 16-byte entries sorted by position key, each
 * a 64-bit key, a 16-bit move, a 16-bit weight and a 32-bit learn value, all
 * big-endian. This file has the format's pure parts: the position key and the
 * move encoding. Reading a book file is in src/server/books.ts.
 */

let RANDOM: bigint[] | null = null;
const random = () => (RANDOM ??= POLYGLOT_RANDOM_HEX.map((h) => BigInt(`0x${h}`)));

// Piece order within the table: black pawn, white pawn, black knight, white knight, …
const KIND: Record<string, number> = { p: 0, n: 1, b: 2, r: 3, q: 4, k: 5 };

/** The Polyglot key of a position given as FEN. */
export function polyglotKey(fen: string): bigint {
  const R = random();
  const [board, turn, castling = "-", ep = "-"] = fen.trim().split(/\s+/);
  const rows = board.split("/");
  const at = new Map<number, string>();
  let key = BigInt(0);
  rows.forEach((row, r) => {
    const rank = 7 - r;
    let file = 0;
    for (const ch of row) {
      if (/\d/.test(ch)) {
        file += Number(ch);
        continue;
      }
      const white = ch === ch.toUpperCase();
      const index = KIND[ch.toLowerCase()] * 2 + (white ? 1 : 0);
      const square = rank * 8 + file;
      at.set(square, ch);
      key ^= R[64 * index + square];
      file++;
    }
  });
  if (castling.includes("K")) key ^= R[768];
  if (castling.includes("Q")) key ^= R[769];
  if (castling.includes("k")) key ^= R[770];
  if (castling.includes("q")) key ^= R[771];
  // The en passant file counts only when a pawn of the side to move could actually capture.
  if (ep !== "-") {
    const file = ep.charCodeAt(0) - 97;
    const pawnRank = turn === "w" ? 4 : 3;
    const pawn = turn === "w" ? "P" : "p";
    if ((file > 0 && at.get(pawnRank * 8 + file - 1) === pawn) || (file < 7 && at.get(pawnRank * 8 + file + 1) === pawn)) key ^= R[772 + file];
  }
  if (turn === "w") key ^= R[780];
  return key;
}

const FILES = "abcdefgh";
const PROMO = ["", "n", "b", "r", "q"];

/**
 * A book move as UCI. Castling is stored as the king taking its own rook
 * (e1h1), and is turned into the usual king move (e1g1) when the king stands
 * on its home square.
 */
export function decodeMove(raw: number, fen: string): string {
  const to = raw & 0x3f;
  const from = (raw >> 6) & 0x3f;
  const promo = (raw >> 12) & 0x7;
  let uci = `${FILES[from & 7]}${(from >> 3) + 1}${FILES[to & 7]}${(to >> 3) + 1}${PROMO[promo] ?? ""}`;
  const board = fen.split(" ")[0];
  const kingOn = (sq: string) => {
    const rows = board.split("/");
    const rank = Number(sq[1]);
    let file = 0;
    for (const ch of rows[8 - rank]) {
      if (/\d/.test(ch)) file += Number(ch);
      else {
        if (FILES[file] === sq[0]) return ch === "K" || ch === "k";
        file++;
      }
    }
    return false;
  };
  const castles: Record<string, string> = { e1h1: "e1g1", e1a1: "e1c1", e8h8: "e8g8", e8a8: "e8c8" };
  if (castles[uci] && kingOn(uci.slice(0, 2))) uci = castles[uci];
  return uci;
}

export interface BookEntry {
  uci: string;
  weight: number;
  learn: number;
}

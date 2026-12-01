import "server-only";
import { closeSync, openSync, readSync, statSync } from "node:fs";
import path from "node:path";
import { type BookEntry, decodeMove, polyglotKey } from "@/lib/chess/polyglot";
import { START_FEN, playUci, positionKey, sideToMove, uciToSan } from "@/lib/chess/position";
import type { Color } from "@/lib/chess/types";
import { getSetting, setSetting } from "./settings";

/** A Polyglot opening book on this computer. The file is read where it is, never copied. */
export interface Book {
  id: string;
  name: string;
  path: string;
}

export interface BookSettings {
  books: Book[];
  /** The book the practice opponent plays from first, if any. */
  practice: string | null;
}

const KEY = "books";
const ENTRY = 16;

export async function getBookSettings(): Promise<BookSettings> {
  const v = await getSetting<Partial<BookSettings>>(KEY);
  const books = Array.isArray(v?.books) ? v.books.filter((b): b is Book => !!b && typeof b.id === "string" && typeof b.path === "string" && typeof b.name === "string") : [];
  const practice = typeof v?.practice === "string" && books.some((b) => b.id === v.practice) ? v.practice : null;
  return { books, practice };
}

async function saveBookSettings(s: BookSettings) {
  await setSetting(KEY, s);
}

/** Checks a path is a readable Polyglot book: a file whose size is a whole number of 16-byte entries. */
export function checkBookPath(file: string): string | null {
  if (!path.isAbsolute(file)) return "Give the full path to the book, starting from the drive or /.";
  try {
    const st = statSync(file);
    if (!st.isFile()) return "That path is a folder, not a book file.";
    if (st.size === 0 || st.size % ENTRY !== 0) return "That file isn't a Polyglot opening book (its size isn't a multiple of 16 bytes).";
  } catch {
    return "There's no file at that path.";
  }
  return null;
}

// Open books, kept open while the app runs (a book is read many times, a few bytes at a time).
const g = globalThis as unknown as { __outpostBooks?: Map<string, { fd: number; entries: number; mtime: number }> };
const open = (g.__outpostBooks ??= new Map());

function handle(file: string) {
  const st = statSync(file);
  const have = open.get(file);
  if (have && have.mtime === st.mtimeMs) return have;
  if (have) closeSync(have.fd);
  const h = { fd: openSync(file, "r"), entries: Math.floor(st.size / ENTRY), mtime: st.mtimeMs };
  open.set(file, h);
  return h;
}

function readEntry(fd: number, i: number, buf: Buffer) {
  readSync(fd, buf, 0, ENTRY, i * ENTRY);
  return { key: buf.readBigUInt64BE(0), move: buf.readUInt16BE(8), weight: buf.readUInt16BE(10), learn: buf.readUInt32BE(12) };
}

/** Every entry for a position, by binary search on the file (about 25 small reads for a 10-million-entry book). */
export function probeBook(file: string, fen: string): BookEntry[] {
  const { fd, entries } = handle(file);
  const key = polyglotKey(fen);
  const buf = Buffer.alloc(ENTRY);
  let lo = 0;
  let hi = entries;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (readEntry(fd, mid, buf).key < key) lo = mid + 1;
    else hi = mid;
  }
  const out: BookEntry[] = [];
  for (let i = lo; i < entries && out.length < 64; i++) {
    const e = readEntry(fd, i, buf);
    if (e.key !== key) break;
    const uci = decodeMove(e.move, fen);
    if (uciToSan(fen, uci)) out.push({ uci, weight: e.weight, learn: e.learn });
  }
  return out.sort((a, b) => b.weight - a.weight);
}

export interface BookMove {
  uci: string;
  san: string;
  weight: number;
  /** Share of the position's total weight, 0-1. */
  share: number;
}

export function bookMovesAt(file: string, fen: string): BookMove[] {
  const entries = probeBook(file, fen);
  const total = entries.reduce((n, e) => n + e.weight, 0);
  return entries.map((e) => ({ uci: e.uci, san: uciToSan(fen, e.uci)!, weight: e.weight, share: total ? e.weight / total : 1 / entries.length }));
}

/** The book's size and the text in its header, if it has one (newer Polyglot books start with "@PG@" entries). */
export function bookInfo(file: string): { entries: number; note: string | null } {
  const { fd, entries } = handle(file);
  const buf = Buffer.alloc(ENTRY);
  const text: Buffer[] = [];
  for (let i = 0; i < Math.min(entries, 64); i++) {
    const e = readEntry(fd, i, buf);
    if (e.key !== BigInt(0)) break;
    text.push(Buffer.from(buf.subarray(8)));
  }
  let note: string | null = null;
  const s = Buffer.concat(text).toString("latin1").replace(/\0+$/g, "");
  if (s.startsWith("@PG@")) {
    // @PG@, version, number of variant lines, the variants, then a free comment.
    const lines = s.split("\n");
    const n = Number(lines[2]) || 0;
    note = lines.slice(3 + n).join(" ").replace(/\0/g, "").trim() || null;
  }
  return { entries: entries - text.length, note };
}

export async function listBooks() {
  const s = await getBookSettings();
  return {
    practice: s.practice,
    books: s.books.map((b) => {
      const problem = checkBookPath(b.path);
      if (problem) return { ...b, problem, entries: 0, note: null };
      try {
        return { ...b, problem: null, ...bookInfo(b.path) };
      } catch (e) {
        return { ...b, problem: (e as Error).message, entries: 0, note: null };
      }
    }),
  };
}

export async function addBook(name: string, file: string): Promise<Book> {
  const clean = file.trim().replace(/^"(.*)"$/, "$1");
  const problem = checkBookPath(clean);
  if (problem) throw new Error(problem);
  const s = await getBookSettings();
  if (s.books.length >= 20) throw new Error("Up to 20 books.");
  if (s.books.some((b) => b.path === clean)) throw new Error("That book is already added.");
  const book = { id: `bk-${Date.now().toString(36)}`, name: name.trim().slice(0, 60) || path.basename(clean, ".bin"), path: clean };
  // Prove it reads: the start position should be in any general opening book, but an empty answer is fine too.
  probeBook(clean, START_FEN);
  await saveBookSettings({ ...s, books: [...s.books, book], practice: s.practice ?? book.id });
  return book;
}

export async function removeBook(id: string) {
  const s = await getBookSettings();
  const gone = s.books.find((b) => b.id === id);
  if (gone && open.has(gone.path)) {
    closeSync(open.get(gone.path)!.fd);
    open.delete(gone.path);
  }
  await saveBookSettings({ books: s.books.filter((b) => b.id !== id), practice: s.practice === id ? null : s.practice });
}

export async function setPracticeBook(id: string | null) {
  const s = await getBookSettings();
  await saveBookSettings({ ...s, practice: id && s.books.some((b) => b.id === id) ? id : null });
}

export async function bookById(id: string): Promise<Book | null> {
  return (await getBookSettings()).books.find((b) => b.id === id) ?? null;
}

/**
 * Lines from a book for one side, for a repertoire: at your moves the book's
 * top move, at the opponent's every reply with at least `minShare` of the
 * weight, down to `plies` half-moves. Transpositions are visited once.
 */
export function bookRepertoire(file: string, side: Color, { plies = 16, minShare = 0.1, maxPositions = 600 } = {}): { fen: string; uci: string }[] {
  const out: { fen: string; uci: string }[] = [];
  const seen = new Set<string>();
  const queue: { fen: string; ply: number }[] = [{ fen: START_FEN, ply: 0 }];
  while (queue.length && out.length < maxPositions) {
    const { fen, ply } = queue.shift()!;
    if (ply >= plies) continue;
    const key = positionKey(fen);
    if (seen.has(key)) continue;
    seen.add(key);
    const moves = bookMovesAt(file, fen);
    if (!moves.length) continue;
    if (sideToMove(fen) === side) {
      out.push({ fen, uci: moves[0].uci });
      const next = playUci(fen, moves[0].uci);
      if (next) queue.push({ fen: next, ply: ply + 1 });
    } else {
      for (const m of moves.filter((x) => x.share >= minShare)) {
        const next = playUci(fen, m.uci);
        if (next) queue.push({ fen: next, ply: ply + 1 });
      }
    }
  }
  return out;
}

import "server-only";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db/client";
import { clipboardGames, savedSearches } from "@/db/schema";
import { engine, engineStatus } from "@/server/engine";

/**
 * Reference databases: collections of other people's games, up to tens of
 * millions, held by the Rust engine (engine/). This module is the app's side
 * of it: the engine's requests in typed form, plus the parts that belong to
 * you and live in the main database (saved searches, the clipboard).
 */

export interface Skipped {
  duplicates: number;
  noMoves: number;
  badSetup: number;
  variants: number;
  truncated: number;
  recoded: number;
}

export interface RefDatabase {
  id: number;
  name: string;
  sources: string[];
  status: "queued" | "reading" | "indexing" | "tree" | "ready" | "error" | "cancelled";
  games: number;
  bytesDone: number;
  bytesTotal: number;
  skipped: Skipped;
  rate: number;
  eta: number | null;
  stageProgress: number;
  error: string | null;
  createdAt: number;
  finishedAt: number | null;
  timings: Record<string, number>;
  diskBytes: number;
}

export async function listDatabases(): Promise<{ databases: RefDatabase[]; engine: { available: boolean; message?: string } }> {
  const status = await engineStatus();
  if (!status.available) return { databases: [], engine: status };
  return { databases: await engine<RefDatabase[]>("list"), engine: status };
}

/** Starts importing a .pgn file, or every .pgn file in a folder. */
export async function addDatabase(file: string, name?: string): Promise<number> {
  forgetSuggestions();
  const r = await engine<{ id: number }>("add", { path: file, name });
  return r.id;
}

export const cancelImport = (id: number) => engine("cancel", { id });
export const resumeImport = (id: number) => engine("resume", { id });
export const removeDatabase = (id: number) => {
  forgetSuggestions();
  return engine("remove", { id }, 120_000);
};
export const renameDatabase = (id: number, name: string) => engine("rename", { id, name });
/** Marks games already in an earlier database as duplicates; returns how many. */
export const findDuplicates = (id: number) => engine<{ duplicates: number }>("dedupe", { id }, 600_000).then((r) => r.duplicates);

export interface RefGameRow {
  db: number;
  id: number;
  white: string;
  black: string;
  whiteElo: number | null;
  blackElo: number | null;
  avgElo: number | null;
  whiteTitle: string | null;
  blackTitle: string | null;
  result: string;
  date: string;
  year: number | null;
  event: string;
  site: string;
  round: string | null;
  eco: string | null;
  plies: number;
  flags: number;
}

export interface RefSearch {
  dbs?: number[];
  player?: string;
  playerColor?: "white" | "black";
  white?: string;
  black?: string;
  nameMode?: "starts" | "contains" | "exact";
  event?: string;
  site?: string;
  yearFrom?: number;
  yearTo?: number;
  eloFrom?: number;
  eloTo?: number;
  avgFrom?: number;
  avgTo?: number;
  ecoFrom?: string;
  ecoTo?: string;
  result?: "1-0" | "0-1" | "1/2-1/2" | "decisive";
  movesFrom?: number;
  movesTo?: number;
  title?: string;
  annotated?: boolean;
  includeDuplicates?: boolean;
  sort?: "date" | "white" | "black" | "whiteElo" | "blackElo" | "avgElo" | "eco" | "moves" | "result" | "event";
  dir?: "asc" | "desc";
  page?: number;
  pageSize?: number;
}

const NUM_KEYS = ["yearFrom", "yearTo", "eloFrom", "eloTo", "avgFrom", "avgTo", "movesFrom", "movesTo", "page", "pageSize"] as const;
const TEXT_KEYS = ["player", "white", "black", "event", "site", "ecoFrom", "ecoTo", "title"] as const;

/** A search from untrusted input (a URL or a request body), with only known fields of the right type. */
export function cleanSearch(input: Record<string, unknown>): RefSearch {
  const q: RefSearch = {};
  for (const k of NUM_KEYS) {
    const n = Number(input[k]);
    if (input[k] !== undefined && input[k] !== "" && Number.isFinite(n) && n >= 0) q[k] = Math.floor(n);
  }
  for (const k of TEXT_KEYS) {
    const v = input[k];
    if (typeof v === "string" && v.trim()) q[k] = v.trim().slice(0, 80);
  }
  const dbs = input.dbs;
  if (Array.isArray(dbs)) q.dbs = dbs.map(Number).filter((n) => Number.isInteger(n) && n > 0);
  else if (typeof dbs === "string" && dbs) q.dbs = dbs.split(",").map(Number).filter((n) => Number.isInteger(n) && n > 0);
  if (input.playerColor === "white" || input.playerColor === "black") q.playerColor = input.playerColor;
  if (input.nameMode === "contains" || input.nameMode === "exact") q.nameMode = input.nameMode;
  if (["1-0", "0-1", "1/2-1/2", "decisive"].includes(String(input.result))) q.result = input.result as RefSearch["result"];
  if (input.annotated === true || input.annotated === "1" || input.annotated === "true") q.annotated = true;
  if (input.includeDuplicates === true || input.includeDuplicates === "1" || input.includeDuplicates === "true") q.includeDuplicates = true;
  if (["date", "white", "black", "whiteElo", "blackElo", "avgElo", "eco", "moves", "result", "event"].includes(String(input.sort))) q.sort = input.sort as RefSearch["sort"];
  if (input.dir === "asc" || input.dir === "desc") q.dir = input.dir;
  return q;
}

export function searchGames(q: RefSearch): Promise<{ games: RefGameRow[]; more: boolean; ms: number }> {
  return engine("search", { ...q });
}

export function countGames(q: RefSearch): Promise<number> {
  return engine<number>("count", { ...q }, 120_000);
}

export interface SearchStats {
  games: number;
  /** True when the search matched more games than are counted (3 million). */
  capped: boolean;
  results: { white: number; draws: number; black: number; unknown: number };
  years: [number, number][];
  ratings: [number, number][];
  lengths: [number, number][];
  avgRating: number | null;
  avgMoves: number | null;
  avgDecisiveMoves: number | null;
  ms: number;
}

/** Results, ratings, years and game length for everything a search matches. */
export function searchStats(q: RefSearch): Promise<SearchStats> {
  return engine<SearchStats>("stats", { ...q }, 300_000);
}

/** Games per ECO code across your databases. */
export function ecoCounts(): Promise<{ ecos: { eco: string; games: number }[] }> {
  return engine("ecos", {});
}

export interface NameGroup {
  kind: "spelling" | "initial";
  names: { name: string; games: number }[];
}

// Suggestions read every player name (over a million on a Gigabase), so they're kept for a while.
const suggestionCache = new Map<string, { at: number; value: Promise<{ groups: NameGroup[] }> }>();
const forgetSuggestions = () => suggestionCache.clear();

/** Spellings that are probably the same player. */
export function nameSuggestions(query: string): Promise<{ groups: NameGroup[]; spellings?: number; initials?: number }> {
  const hit = suggestionCache.get(query);
  if (hit && Date.now() - hit.at < 10 * 60_000) return hit.value;
  const value = engine<{ groups: NameGroup[]; spellings?: number; initials?: number }>("nameSuggestions", { query, limit: 150 }, 120_000);
  suggestionCache.set(query, { at: Date.now(), value });
  value.catch(() => suggestionCache.delete(query));
  return value;
}

/** Merges every group of spellings that differ only in case, spacing or punctuation into its most-used spelling, in every database. */
export function mergeObvious(): Promise<{ groups: number; spellingsRemoved: number; games: number; ms: number }> {
  forgetSuggestions();
  return engine<{ groups: number; spellingsRemoved: number; games: number; ms: number }>("mergeObvious", {}, 3_600_000).finally(forgetSuggestions);
}

/**
 * Merges every initial that fits exactly one full first name into that name ("Bacrot, E" into "Bacrot, Etienne"),
 * in every database. An initial that could be two people ("Polgar, S") is left alone.
 */
export function mergeInitials(): Promise<{ groups: number; spellingsRemoved: number; games: number; ms: number }> {
  forgetSuggestions();
  return engine<{ groups: number; spellingsRemoved: number; games: number; ms: number }>("mergeInitials", {}, 3_600_000).finally(forgetSuggestions);
}

/** Moves every game of the `from` spellings to `to`, in every database. */
export function mergeNames(from: string[], to: string): Promise<{ games: number }> {
  forgetSuggestions();
  return engine<{ games: number }>("mergeNames", { from, to }, 600_000).finally(forgetSuggestions);
}

export function refHeaders(refs: [number, number][]): Promise<RefGameRow[]> {
  return engine("headers", { refs });
}

interface EngineGame {
  headers: RefGameRow;
  moves: string[];
  fen: string | null;
}

function pgnOf(g: EngineGame): string {
  const h = g.headers;
  const tags: [string, string | number | null | undefined][] = [
    ["Event", h.event],
    ["Site", h.site],
    ["Date", h.date],
    ["Round", h.round ?? "?"],
    ["White", h.white],
    ["Black", h.black],
    ["Result", h.result],
    ["WhiteElo", h.whiteElo],
    ["BlackElo", h.blackElo],
    ["WhiteTitle", h.whiteTitle],
    ["BlackTitle", h.blackTitle],
    ["ECO", h.eco],
    ...(g.fen ? ([["SetUp", "1"], ["FEN", g.fen]] as [string, string][]) : []),
  ];
  const head = tags
    .filter(([, v]) => v !== null && v !== undefined && v !== "")
    .map(([k, v]) => `[${k} "${String(v).replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"]`)
    .join("\n");
  // Move numbers follow the start position: a setup with Black to move begins "1...".
  const parts = g.fen?.split(" ") ?? [];
  const blackFirst = parts[1] === "b";
  let number = Number(parts[5]) || 1;
  let white = !blackFirst;
  const text: string[] = [];
  g.moves.forEach((san, i) => {
    if (white) text.push(`${number}. ${san}`);
    else {
      text.push(i === 0 ? `${number}... ${san}` : san);
      number++;
    }
    white = !white;
  });
  return `${head}\n\n${text.join(" ")} ${h.result}\n`;
}

/** One game as PGN text, for the analysis board. */
export async function refGamePgn(dbId: number, id: number): Promise<string | null> {
  try {
    return pgnOf(await engine<EngineGame>("game", { db: dbId, id }));
  } catch (e) {
    if ((e as Error).message === "Game not found") return null;
    throw e;
  }
}

export interface TreeMove {
  uci: string;
  san: string;
  white: number;
  draws: number;
  black: number;
}

/** What was played from a position across your reference databases (or one of them). */
export async function treeAt(fen: string, dbId?: number): Promise<{ moves: TreeMove[]; databases: number }> {
  const status = await engineStatus();
  if (!status.available) return { moves: [], databases: 0 };
  return engine("tree", { fen, db: dbId });
}

// ---- Saved searches -------------------------------------------------------------

export async function listSavedSearches() {
  return db.select().from(savedSearches).orderBy(desc(savedSearches.createdAt));
}

export async function saveSearch(name: string, query: RefSearch) {
  const rest = { ...query };
  delete rest.page;
  delete rest.pageSize;
  const [row] = await db
    .insert(savedSearches)
    .values({ name: name.trim().slice(0, 80) || "Search", query: rest as Record<string, unknown>, createdAt: new Date() })
    .returning();
  return row;
}

export async function deleteSavedSearch(id: number) {
  await db.delete(savedSearches).where(eq(savedSearches.id, id));
}

// ---- The clipboard ----------------------------------------------------------------

export async function clipboardRefs(): Promise<[number, number][]> {
  const rows = await db.select({ dbId: clipboardGames.dbId, gameId: clipboardGames.gameId }).from(clipboardGames).orderBy(clipboardGames.id);
  return rows.map((r) => [r.dbId, r.gameId]);
}

export async function clipboardGamesList(): Promise<RefGameRow[]> {
  const refs = await clipboardRefs();
  return refs.length ? refHeaders(refs) : [];
}

export async function addToClipboard(refs: [number, number][]) {
  if (!refs.length) return;
  const now = new Date();
  await db
    .insert(clipboardGames)
    .values(refs.map(([dbId, gameId]) => ({ dbId, gameId, addedAt: now })))
    .onConflictDoNothing();
}

export async function removeFromClipboard(refs: [number, number][]) {
  for (const [dbId, gameId] of refs) await db.delete(clipboardGames).where(and(eq(clipboardGames.dbId, dbId), eq(clipboardGames.gameId, gameId)));
}

export async function clearClipboard() {
  await db.delete(clipboardGames);
}

/** The clipboard's games as one PGN file. */
export async function clipboardPgn(): Promise<string> {
  const refs = await clipboardRefs();
  const out: string[] = [];
  for (const [d, id] of refs) {
    const p = await refGamePgn(d, id);
    if (p) out.push(p);
  }
  return out.join("\n");
}

// ---- Position, pattern and material searches (phase 9) ---------------------------

export interface RefMove extends TreeMove {
  avgElo: number | null;
  lastYear: number | null;
}

export type RefGameAt = RefGameRow & { ply: number };

/** The reference panel: moves played from a position with their results, and the strongest games that reached it. */
export async function positionLookup(
  fen: string,
  opts: { limit?: number; supersede?: boolean; dbs?: number[]; band?: [number, number] } = {},
): Promise<{ total: number; exact: boolean; moves: RefMove[]; games: RefGameAt[]; ms: number; databases: number }> {
  const status = await engineStatus();
  if (!status.available) return { total: 0, exact: true, moves: [], games: [], ms: 0, databases: 0 };
  const dbs = (await engine<RefDatabase[]>("list")).filter((d) => d.status === "ready").length;
  if (dbs === 0) return { total: 0, exact: true, moves: [], games: [], ms: 0, databases: 0 };
  const r = await engine<{ total: number; exact: boolean; moves: RefMove[]; games: RefGameAt[]; ms: number }>("position", { fen, limit: opts.limit ?? 50, supersede: opts.supersede ?? false, dbs: opts.dbs, ...(opts.band ? { minElo: opts.band[0], maxElo: opts.band[1] } : {}) }, 120_000);
  return { ...r, databases: dbs };
}

export type EndingKind = "pawn" | "rook" | "queen" | "rookMinor" | "rookVsMinor" | "knightVsBishop" | "bishops" | "knights" | "minor" | "other";

/**
 * Which endgames the games through a position end in (PLAN-3 phase 24): the
 * strongest games in your reference databases that reach it, classified by
 * the material on the board when each game ended, among the ones that ended
 * in an endgame.
 */
export async function endingsAt(fen: string): Promise<{ games: number; endgames: number; exact: boolean; kinds: { kind: EndingKind; games: number; examples: RefGameAt[] }[]; ms: number } | null> {
  const status = await engineStatus();
  if (!status.available) return null;
  const dbs = (await engine<RefDatabase[]>("list")).filter((d) => d.status === "ready").length;
  if (dbs === 0) return null;
  return engine("endings", { fen }, 60_000);
}

/**
 * Master against club player (PLAN-3 phase 26): decisive games through a
 * position, 20 to 50 moves long, where the winner is rated 2300 or more and
 * at least 300 above the loser.
 */
export async function mismatchGames(fen: string, opts: { limit?: number } = {}): Promise<{ games: RefGameAt[]; checked: number; ms: number } | null> {
  const status = await engineStatus();
  if (!status.available) return null;
  const dbs = (await engine<RefDatabase[]>("list")).filter((d) => d.status === "ready").length;
  if (dbs === 0) return null;
  return engine("mismatches", { fen, minWinner: 2300, minGap: 300, minMoves: 20, maxMoves: 50, limit: opts.limit ?? 30 }, 120_000);
}

/** Club-level games are those whose players average under 1500; with too few, the band widens to 1700 (PLAN-3 section 4). */
export const CLUB_BANDS: [number, number][] = [
  [1, 1500],
  [1, 1700],
];
const CLUB_ENOUGH = 30;

/** Moves played from a position in club-level games in your reference databases, with the band that was used. */
export async function clubLevel(fen: string): Promise<{ total: number; exact: boolean; moves: RefMove[]; band: [number, number]; ms: number; databases: number }> {
  let last: Awaited<ReturnType<typeof positionLookup>> | null = null;
  let band = CLUB_BANDS[0];
  for (const b of CLUB_BANDS) {
    band = b;
    last = await positionLookup(fen, { band: b, limit: 1 });
    if (last.total >= CLUB_ENOUGH) break;
  }
  return { total: last!.total, exact: last!.exact, moves: last!.moves, band, ms: last!.ms, databases: last!.databases };
}

export interface MaterialQuery {
  /** [white P N B R Q, black P N B R Q] */
  lo?: number[];
  hi?: number[];
  pawnDiff?: [number, number];
  either?: boolean;
  minMoves?: number;
}

export interface PatternQuery {
  pieces?: { square: string; piece: string }[];
  turn?: "w" | "b";
  material?: MaterialQuery;
  dbs?: number[];
  limit?: number;
  offset?: number;
  includeDuplicates?: boolean;
}

/** A partial position (pieces on squares) and/or a material balance held for some moves. */
export function patternSearch(q: PatternQuery): Promise<{ total: number; white: number; draws: number; black: number; games: RefGameAt[]; more: boolean; ms: number }> {
  return engine("pattern", { ...q }, 300_000);
}

export interface OpeningReport {
  total: number;
  white: number;
  draws: number;
  black: number;
  moves: RefMove[];
  lines: { first: RefMove; moves: string[] }[];
  byYear: { year: number; games: number; white: number; draws: number; black: number }[];
  byRating: { from: number; games: number; white: number; draws: number; black: number }[];
  players: { name: string; games: number; score: number; rating: number | null }[];
  sample: number;
  ms: number;
}

export function openingReport(fen: string, dbs?: number[]): Promise<OpeningReport> {
  return engine("report", { fen, dbs }, 300_000);
}

/** Validates a pattern query from a request body. */
export function cleanPattern(input: Record<string, unknown>): PatternQuery {
  const q: PatternQuery = {};
  if (Array.isArray(input.pieces)) {
    q.pieces = input.pieces
      .filter((p): p is { square: string; piece: string } => !!p && typeof p === "object" && typeof (p as Record<string, unknown>).square === "string" && typeof (p as Record<string, unknown>).piece === "string")
      .filter((p) => /^[a-h][1-8]$/.test(p.square) && /^[wb][PNBRQK]$/.test(p.piece))
      .slice(0, 32);
  }
  if (input.turn === "w" || input.turn === "b") q.turn = input.turn;
  const m = input.material as Record<string, unknown> | undefined;
  if (m && typeof m === "object") {
    const ten = (v: unknown) => (Array.isArray(v) && v.length === 10 && v.every((n) => Number.isInteger(n) && n >= 0 && n <= 10) ? (v as number[]) : undefined);
    q.material = { lo: ten(m.lo), hi: ten(m.hi), either: m.either === true, minMoves: Number.isInteger(m.minMoves) ? Math.max(0, Math.min(200, m.minMoves as number)) : undefined };
    if (Array.isArray(m.pawnDiff) && m.pawnDiff.length === 2 && m.pawnDiff.every((n) => Number.isInteger(n) && Math.abs(n as number) <= 8)) q.material.pawnDiff = m.pawnDiff as [number, number];
  }
  if (Array.isArray(input.dbs)) q.dbs = input.dbs.map(Number).filter((n) => Number.isInteger(n) && n > 0);
  const n = (v: unknown, max: number) => (Number.isInteger(v) && (v as number) >= 0 ? Math.min(max, v as number) : undefined);
  q.limit = n(input.limit, 500);
  q.offset = n(input.offset, 10_000_000);
  if (input.includeDuplicates === true) q.includeDuplicates = true;
  return q;
}

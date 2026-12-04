import "server-only";
import { and, desc, eq, gte, isNotNull, ne, sql } from "drizzle-orm";
import { db } from "@/db/client";
import { DEBRIEF_CAUSES, type DebriefCause, type GameDebrief, games, settings } from "@/db/schema";
import { hungAfter } from "@/lib/chess/gate";
import { gamePositions, playUci, sideToMove, uciToSan } from "@/lib/chess/position";
import type { Color } from "@/lib/chess/types";
import { clockSummary } from "@/lib/games/clock";
import { type ConnectedAccount, accountGamesWhere } from "./accounts";
import type { Period } from "./insights";
import { puzzlesOfTheme } from "./puzzles";
import { gameTitle, outcomeWord, reviewFromGame } from "./review-data";

/**
 * Habits (PLAN-3 phase 30): the safety gate's record, the habit drills'
 * scores, positions for the checks-and-captures drill, the debrief after a
 * loss, and the stop-rule and clock numbers from your own games.
 */

async function readSetting<T>(key: string): Promise<Partial<T>> {
  const row = await db.query.settings.findFirst({ where: eq(settings.key, key) });
  return (row?.value ?? {}) as Partial<T>;
}

async function writeSetting(key: string, value: unknown) {
  const row = { key, value, updatedAt: new Date() };
  await db.insert(settings).values(row).onConflictDoUpdate({ target: settings.key, set: row });
}

// ---------------------------------------------------------------------------
// The safety gate in practice games

export interface GateGame {
  at: number;
  /** Your moves in the game. */
  moves: number;
  /** Moves that left a piece to be taken for nothing (whether the gate stopped them or not). */
  hung: number;
  /** Times the gate stopped you. */
  warned: number;
}

export interface GateState {
  enabled: boolean;
  /** How often a hung piece is stopped, 0.25-1: every time at first, less as your rate falls. */
  frequency: number;
  games: GateGame[];
  /** Practice games in a row, most recent first, of 10 moves or more with nothing hung. */
  cleanStreak: number;
}

/** Every time until there are five games to go on; then the share of recent games with a hung piece, never under a quarter. */
export function gateFrequency(list: GateGame[]): number {
  const recent = list.slice(-10);
  if (recent.length < 5) return 1;
  const rate = recent.reduce((n, g) => n + g.hung, 0) / recent.length;
  return rate >= 1 ? 1 : Math.max(0.25, Math.round(rate * 100) / 100);
}

export function cleanStreak(list: GateGame[]): number {
  let n = 0;
  for (let i = list.length - 1; i >= 0; i--) {
    if (list[i].moves < 10) continue;
    if (list[i].hung > 0) break;
    n++;
  }
  return n;
}

export async function getGate(): Promise<GateState> {
  const v = await readSetting<{ enabled: boolean; games: GateGame[] }>("safetyGate");
  const list = Array.isArray(v.games) ? v.games : [];
  return { enabled: v.enabled ?? true, frequency: gateFrequency(list), games: list, cleanStreak: cleanStreak(list) };
}

export async function setGateEnabled(enabled: boolean): Promise<GateState> {
  const g = await getGate();
  await writeSetting("safetyGate", { enabled, games: g.games });
  return getGate();
}

export async function recordGateGame(r: { moves: number; hung: number; warned: number }): Promise<GateState> {
  const g = await getGate();
  const games = [...g.games, { at: Date.now(), moves: r.moves, hung: r.hung, warned: r.warned }].slice(-50);
  await writeSetting("safetyGate", { enabled: g.enabled, games });
  return getGate();
}

// ---------------------------------------------------------------------------
// Drill scores

export type CoordMode = "find-white" | "find-black" | "name-white" | "name-black";

export interface DrillRecord {
  /** Checks-and-captures sessions: positions, and how many had every capture and check found. */
  blunderCheck: { at: number; positions: number; perfect: number; found: number; total: number }[];
  /** Follow-the-line runs: answers right, and the longest line answered. */
  calculation: { at: number; right: number; asked: number; longest: number }[];
  /** Board vision: best score in 30 seconds per mode. */
  coords: Partial<Record<CoordMode, number>>;
  /** Spot the mistake: rounds of sequences, and how many mistakes were found. */
  spotMistake: { at: number; right: number; asked: number }[];
  /** Which move is better: rounds of pairs, and how many were chosen right. */
  twoMoves: { at: number; right: number; asked: number }[];
}

export async function getDrills(): Promise<DrillRecord> {
  const v = await readSetting<DrillRecord>("habitDrills");
  return {
    blunderCheck: Array.isArray(v.blunderCheck) ? v.blunderCheck : [],
    calculation: Array.isArray(v.calculation) ? v.calculation : [],
    coords: v.coords && typeof v.coords === "object" ? v.coords : {},
    spotMistake: Array.isArray(v.spotMistake) ? v.spotMistake : [],
    twoMoves: Array.isArray(v.twoMoves) ? v.twoMoves : [],
  };
}

export async function recordDrill(
  r:
    | { kind: "blunderCheck"; positions: number; perfect: number; found: number; total: number }
    | { kind: "calculation"; right: number; asked: number; longest: number }
    | { kind: "spotMistake" | "twoMoves"; right: number; asked: number }
    | { kind: "coords"; mode: CoordMode; score: number },
): Promise<{ drills: DrillRecord; record: boolean }> {
  const d = await getDrills();
  let record = false;
  if (r.kind === "blunderCheck") d.blunderCheck = [...d.blunderCheck, { at: Date.now(), positions: r.positions, perfect: r.perfect, found: r.found, total: r.total }].slice(-50);
  else if (r.kind === "calculation") d.calculation = [...d.calculation, { at: Date.now(), right: r.right, asked: r.asked, longest: r.longest }].slice(-50);
  else if (r.kind === "coords") {
    record = r.score > (d.coords[r.mode] ?? 0);
    if (record) d.coords[r.mode] = r.score;
  } else d[r.kind] = [...d[r.kind], { at: Date.now(), right: r.right, asked: r.asked }].slice(-50);
  await writeSetting("habitDrills", d);
  return { drills: d, record };
}

// ---------------------------------------------------------------------------
// Checks and captures: positions from your games just before a piece was lost

export interface CheckPosition {
  /** The position, with the side that took your piece to move. */
  fen: string;
  /** Which way to show the board: yours. */
  orientation: Color;
  /** Where it came from: "Your game against X: you played 14.Nd5 and they took it." */
  source: string;
  href: string | null;
}

let cache: { key: string; positions: CheckPosition[] } | null = null;

/** From your analysed games: each move of yours that left a piece to be taken for nothing, where they then took it. */
export async function positionsBeforeLosses(): Promise<CheckPosition[]> {
  const rows = await db
    .select({ id: games.id, white: games.white, black: games.black, result: games.result, playerColor: games.playerColor, startFen: games.startFen, moves: games.moves, importedAt: games.importedAt })
    .from(games)
    .where(isNotNull(games.playerColor))
    .orderBy(desc(games.playedAt))
    .limit(300);
  const key = `${rows.length}:${rows[0]?.id ?? ""}`;
  if (cache?.key === key) return cache.positions;
  const out: CheckPosition[] = [];
  for (const g of rows) {
    const you = g.playerColor!;
    const fens = gamePositions(g.startFen, g.moves);
    for (let i = 0; i + 1 < g.moves.length; i++) {
      if (sideToMove(fens[i]) !== you) continue;
      const h = hungAfter(fens[i], g.moves[i]);
      if (!h || g.moves[i + 1].slice(2, 4) !== h.square) continue;
      const moveNo = Math.floor(i / 2) + 1;
      const yours = uciToSan(fens[i], g.moves[i]) ?? g.moves[i];
      const theirs = uciToSan(fens[i + 1], g.moves[i + 1]) ?? g.moves[i + 1];
      out.push({
        fen: fens[i + 1],
        orientation: you,
        source: `${gameTitle(g)}: you played ${moveNo}${you === "white" ? "." : "…"}${yours} and they took with ${theirs}.`,
        href: `/games/${g.id}?ply=${i}`,
      });
    }
  }
  cache = { key, positions: out };
  return out;
}

/** Positions for one session: from your games first, topped up with puzzle positions where a piece hangs. */
export async function checkPositions(n = 10, seed = Date.now()): Promise<CheckPosition[]> {
  const own = await positionsBeforeLosses();
  const rand = mulberry(seed);
  const picked = shuffle([...own], rand).slice(0, n);
  if (picked.length < n) {
    // Puzzles where a piece hangs, in an order fixed by the seed.
    const extra = await puzzlesOfTheme("hangingPiece", n * 2, [500, 2000], rand);
    for (const p of extra) {
      if (picked.length >= n) break;
      const first = p.moves.split(" ")[0];
      const fen = playUci(p.fen, first);
      if (!fen) continue;
      picked.push({ fen, orientation: sideToMove(fen), source: "A position from the puzzle collection.", href: null });
    }
  }
  return picked;
}

function mulberry(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle<T>(a: T[], rand: () => number): T[] {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// ---------------------------------------------------------------------------
// Follow the line in your head: lines from puzzles

export interface CalcLine {
  /** The position shown on the board. */
  fen: string;
  /** The moves to follow, UCI and SAN. */
  ucis: string[];
  sans: string[];
  /** The position at the end. */
  endFen: string;
}

/** A line of `plies` moves from a puzzle's solution, started from the position the solver faces. */
export async function calcLine(plies: number, avoid: string[] = []): Promise<CalcLine | null> {
  const want = Math.max(2, Math.min(8, plies));
  // Puzzles whose solution is long enough; a random slice of the rating range keeps it varied.
  const rows = await db.all<{ id: string; fen: string; moves: string }>(
    sql`select id, fen, moves from puzzles where (length(moves) - length(replace(moves, ' ', ''))) >= ${want} and rating between 900 and 1900 and rowid >= (abs(random()) % (select max(rowid) from puzzles)) limit 20`,
  );
  for (const r of rows) {
    if (avoid.includes(r.id)) continue;
    const ms = r.moves.split(" ");
    const start = playUci(r.fen, ms[0]);
    if (!start) continue;
    const ucis = ms.slice(1, 1 + want);
    const fens = gamePositions(start, ucis);
    if (fens.length !== ucis.length + 1) continue;
    return { fen: start, ucis, sans: ucis.map((u, i) => uciToSan(fens[i], u) ?? u), endFen: fens.at(-1)! };
  }
  return null;
}

// ---------------------------------------------------------------------------
// Spot the mistake, and which move is better (PLAN-4 phase 39): both from your analysed games

/** A real mistake from one of your analysed games, by either player, with what the engine stored about it. */
interface GameMistake {
  gameId: string;
  title: string;
  /** Index of the mistake among the game's moves. */
  ply: number;
  startFen: string;
  moves: string[];
  /** White's winning chances at every position of the game. */
  wins: number[];
  /** The engine's best move where the mistake was played, and the reply it stored to the mistake. */
  bestUci: string;
  replyUci: string | null;
}

let mistakeCache: { key: string; list: GameMistake[] } | null = null;

/** Mistakes that cost 15 points of winning chances or more, made while the game was still in the balance. */
async function gameMistakes(): Promise<GameMistake[]> {
  const rows = await db
    .select({ id: games.id, white: games.white, black: games.black, result: games.result, playerColor: games.playerColor, startFen: games.startFen, moves: games.moves, analysis: games.analysis })
    .from(games)
    .where(and(eq(games.analysisStatus, "done"), isNotNull(games.analysis)))
    .orderBy(desc(games.playedAt))
    .limit(300);
  const key = `${rows.length}:${rows[0]?.id ?? ""}`;
  if (mistakeCache?.key === key) return mistakeCache.list;
  const list: GameMistake[] = [];
  for (const g of rows) {
    const positions = (g.analysis as { positions?: { whiteWin: number; pv: string[] }[] } | null)?.positions;
    if (!positions || positions.length !== g.moves.length + 1) continue;
    const wins = positions.map((p) => p.whiteWin);
    const whiteFirst = sideToMove(g.startFen) === "white";
    for (let i = 6; i < g.moves.length; i++) {
      const white = (i % 2 === 0) === whiteFirst;
      const before = white ? wins[i] : 100 - wins[i];
      const after = white ? wins[i + 1] : 100 - wins[i + 1];
      const best = positions[i].pv[0];
      if (before - after < 15 || before < 25 || before > 92 || !best || best === g.moves[i]) continue;
      list.push({ gameId: g.id, title: gameTitle(g), ply: i, startFen: g.startFen, moves: g.moves, wins, bestUci: best, replyUci: positions[i + 1].pv[0] ?? null });
    }
  }
  mistakeCache = { key, list };
  return list;
}

const moverLoss = (m: GameMistake, i: number) => {
  const white = (i % 2 === 0) === (sideToMove(m.startFen) === "white");
  return white ? m.wins[i] - m.wins[i + 1] : m.wins[i + 1] - m.wins[i];
};

export interface MistakeSequence {
  /** The position before the first move shown. */
  fen: string;
  ucis: string[];
  sans: string[];
  /** The position after each move. */
  fens: string[];
  /** Which of the moves was the mistake (0-based). */
  answer: number;
  /** The better move, and how the mistake could be answered. */
  best: string;
  reply: string | null;
  /** The mover's winning chances before and after the mistake. */
  before: number;
  after: number;
  mover: Color;
  title: string;
  href: string;
}

const WINDOW = 5;

/** Sequences of five moves from your games in which exactly one move was a real mistake. */
export async function mistakeSequences(n = 8, seed = Date.now()): Promise<MistakeSequence[]> {
  const rand = mulberry(seed);
  const all = shuffle([...(await gameMistakes())], rand);
  const out: MistakeSequence[] = [];
  const usedGames = new Set<string>();
  for (const m of all) {
    if (out.length >= n) break;
    if (usedGames.has(m.gameId)) continue;
    // Where the mistake sits in the window is random, so its place gives nothing away.
    const offsets = shuffle([0, 1, 2, 3, 4], rand);
    for (const at of offsets) {
      const first = m.ply - at;
      if (first < 0 || first + WINDOW > m.moves.length) continue;
      // Every other move in the window must be sound: under 6 points lost.
      let clean = true;
      for (let i = first; i < first + WINDOW; i++) if (i !== m.ply && moverLoss(m, i) >= 6) clean = false;
      if (!clean) continue;
      const fens = gamePositions(m.startFen, m.moves.slice(0, first + WINDOW));
      if (fens.length !== first + WINDOW + 1) break;
      const ucis = m.moves.slice(first, first + WINDOW);
      const white = sideToMove(fens[m.ply]) === "white";
      out.push({
        fen: fens[first],
        ucis,
        sans: ucis.map((u, i) => uciToSan(fens[first + i], u) ?? u),
        fens: fens.slice(first + 1),
        answer: at,
        best: uciToSan(fens[m.ply], m.bestUci) ?? m.bestUci,
        reply: m.replyUci ? uciToSan(fens[m.ply + 1], m.replyUci) : null,
        before: Math.round(white ? m.wins[m.ply] : 100 - m.wins[m.ply]),
        after: Math.round(white ? m.wins[m.ply + 1] : 100 - m.wins[m.ply + 1]),
        mover: white ? "white" : "black",
        title: m.title,
        href: `/games/${m.gameId}?ply=${m.ply}`,
      });
      usedGames.add(m.gameId);
      break;
    }
  }
  return out;
}

export interface MovePair {
  fen: string;
  mover: Color;
  /** The two moves, in a random order. */
  options: { uci: string; san: string }[];
  /** Which option is the better one (0 or 1). */
  better: number;
  /** How the worse move is answered, and the mover's chances after each. */
  reply: string | null;
  afterBetter: number;
  afterWorse: number;
  title: string;
  href: string;
}

/** Positions from your games with two moves to choose from: the one that was played (a mistake) and the engine's. */
export async function movePairs(n = 10, seed = Date.now()): Promise<MovePair[]> {
  const rand = mulberry(seed);
  const all = shuffle([...(await gameMistakes())], rand);
  const out: MovePair[] = [];
  const usedGames = new Set<string>();
  for (const m of all) {
    if (out.length >= n) break;
    if (usedGames.has(m.gameId)) continue;
    const fens = gamePositions(m.startFen, m.moves.slice(0, m.ply + 1));
    if (fens.length !== m.ply + 2) continue;
    const fen = fens[m.ply];
    const bestSan = uciToSan(fen, m.bestUci);
    const playedSan = uciToSan(fen, m.moves[m.ply]);
    if (!bestSan || !playedSan) continue;
    const white = sideToMove(fen) === "white";
    const better = rand() < 0.5 ? 0 : 1;
    const options = [{ uci: m.moves[m.ply], san: playedSan }];
    options.splice(better, 0, { uci: m.bestUci, san: bestSan });
    out.push({
      fen,
      mover: white ? "white" : "black",
      options,
      better,
      reply: m.replyUci ? uciToSan(fens[m.ply + 1], m.replyUci) : null,
      afterBetter: Math.round(white ? m.wins[m.ply] : 100 - m.wins[m.ply]),
      afterWorse: Math.round(white ? m.wins[m.ply + 1] : 100 - m.wins[m.ply + 1]),
      title: m.title,
      href: `/games/${m.gameId}?ply=${m.ply}`,
    });
    usedGames.add(m.gameId);
  }
  return out;
}

// ---------------------------------------------------------------------------
// The debrief after a loss

export const CAUSE_LABEL: Record<DebriefCause, string> = {
  threat: "Didn't look at their threat",
  rushed: "Rushed",
  time: "Low on time",
  tilt: "Tilted",
  opening: "Didn't know the opening",
  calculation: "Miscalculated",
  other: "Something else",
};

export async function saveDebrief(gameId: string, d: { cause: DebriefCause | "skipped"; note?: string; ply: number }) {
  if (d.cause !== "skipped" && !DEBRIEF_CAUSES.includes(d.cause)) throw new Error("Unknown cause.");
  const value: GameDebrief = { cause: d.cause, ply: d.ply, at: Date.now(), ...(d.note?.trim() ? { note: d.note.trim().slice(0, 300) } : {}) };
  await db.update(games).set({ debrief: value }).where(eq(games.id, gameId));
  return value;
}

// ---------------------------------------------------------------------------
// Your own look first (PLAN-4 phase 39): what you said about a game before seeing the engine's verdict

export interface FirstLookSaved {
  plan: string;
  /** The move you named as the turning point, and your worst move (indexes among the game's moves). */
  turn: number;
  worst: number;
  at: number;
}

export async function getFirstLook(gameId: string): Promise<FirstLookSaved | null> {
  const all = await readSetting<Record<string, FirstLookSaved>>("firstLooks");
  return all[gameId] ?? null;
}

export async function saveFirstLook(gameId: string, v: { plan: string; turn: number; worst: number }): Promise<FirstLookSaved> {
  const all = (await readSetting<Record<string, FirstLookSaved>>("firstLooks")) as Record<string, FirstLookSaved>;
  const value = { plan: v.plan.trim().slice(0, 400), turn: v.turn, worst: v.worst, at: Date.now() };
  all[gameId] = value;
  // The latest 300 are kept.
  const kept = Object.fromEntries(
    Object.entries(all)
      .sort((a, b) => b[1].at - a[1].at)
      .slice(0, 300),
  );
  await writeSetting("firstLooks", kept);
  return value;
}

export interface DebriefStats {
  answered: number;
  skipped: number;
  /** Lost games not asked about yet (opened before this existed, or not opened). */
  waiting: number;
  causes: { cause: DebriefCause; label: string; count: number; recent: number }[];
  notes: { gameId: string; note: string; at: number }[];
}

/** Causes over time: all answers, and the last 30 days beside them. */
export async function debriefStats(): Promise<DebriefStats> {
  const rows = await db.select({ id: games.id, debrief: games.debrief, result: games.result, playerColor: games.playerColor }).from(games).where(isNotNull(games.playerColor));
  const lost = rows.filter((r) => outcomeWord(r.result, r.playerColor) === "lost");
  const recentIds = new Set((await db.select({ id: games.id }).from(games).where(isNotNull(games.playerColor)).orderBy(desc(games.playedAt)).limit(100)).map((r) => r.id));
  const since = Date.now() - 30 * 86_400_000;
  const counts = new Map<DebriefCause, { count: number; recent: number }>();
  let skipped = 0;
  const notes: DebriefStats["notes"] = [];
  for (const r of lost) {
    const d = r.debrief;
    if (!d) continue;
    if (d.cause === "skipped") {
      skipped++;
      continue;
    }
    const c = counts.get(d.cause) ?? { count: 0, recent: 0 };
    c.count++;
    if (d.at >= since) c.recent++;
    counts.set(d.cause, c);
    if (d.note) notes.push({ gameId: r.id, note: d.note, at: d.at });
  }
  return {
    answered: [...counts.values()].reduce((n, c) => n + c.count, 0),
    skipped,
    // Only your latest 100 games count as waiting: nobody debriefs a loss from years ago.
    waiting: recentIds.size ? lost.filter((r) => !r.debrief && recentIds.has(r.id)).length : lost.filter((r) => !r.debrief).length,
    causes: DEBRIEF_CAUSES.map((cause) => ({ cause, label: CAUSE_LABEL[cause], ...(counts.get(cause) ?? { count: 0, recent: 0 }) }))
      .filter((c) => c.count > 0)
      .sort((a, b) => b.count - a.count),
    notes: notes.sort((a, b) => b.at - a.at).slice(0, 5),
  };
}

// ---------------------------------------------------------------------------
// Your stop rule and clock habits

export interface HabitGame {
  id: string;
  playedAt: number;
  /** Your score: 1, 0.5 or 0. */
  score: number;
  lostOnTime: boolean;
  /** Seconds you spent on each of your moves, in order, and whether each was a mistake or blunder. */
  spent: { seconds: number; mistake: boolean }[] | null;
  /** Your clock after your 20th and 30th moves. */
  at20: number | null;
  at30: number | null;
  /** Your lowest clock in the game. */
  lowest: number | null;
}

export const SESSION_GAP_MS = 30 * 60_000;
export const ENOUGH = 5;

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const median = (xs: number[]) => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

export interface Bucket {
  label: string;
  games: number;
  /** Your score in those games, 0-100. */
  score: number;
  enough: boolean;
}

export interface ClockHabits {
  games: number;
  overall: number;
  sessions: { count: number; averageLength: number; byNumber: Bucket[]; afterLosses: Bucket[] };
  speed: { mistakes: number; others: number; mistakeSeconds: number; otherSeconds: number; enough: boolean } | null;
  clock: { at20: { games: number; median: number } | null; at30: { games: number; median: number } | null; low: Bucket; notLow: Bucket; lostOnTime: number; threshold: number } | null;
}

const bucket = (label: string, list: HabitGame[]): Bucket => ({ label, games: list.length, score: list.length ? Math.round((mean(list.map((g) => g.score)) * 1000) / 10) : 0, enough: list.length >= ENOUGH });

/** Splits games (oldest first) into sessions: a new one starts after a gap of 30 minutes or more. */
export function sessionsOf<T extends { playedAt: number }>(list: T[]): T[][] {
  const out: T[][] = [];
  for (const g of list) {
    const last = out.at(-1);
    if (last && g.playedAt - last.at(-1)!.playedAt < SESSION_GAP_MS) last.push(g);
    else out.push([g]);
  }
  return out;
}

/** The numbers, from a list of games (any order). Pure, for tests. */
export function habitsFrom(input: HabitGame[], lowThreshold = 30): ClockHabits {
  const list = [...input].sort((a, b) => a.playedAt - b.playedAt);
  const sessions = sessionsOf(list);
  const byNumber: HabitGame[][] = [[], [], [], [], []];
  const after: HabitGame[][] = [[], [], [], []];
  for (const s of sessions) {
    let streak = 0;
    s.forEach((g, i) => {
      byNumber[Math.min(i, 4)].push(g);
      after[Math.min(streak, 3)].push(g);
      streak = g.score === 0 ? streak + 1 : 0;
    });
  }
  const spentAll = list.flatMap((g) => g.spent ?? []);
  const mistakes = spentAll.filter((m) => m.mistake).map((m) => m.seconds);
  const others = spentAll.filter((m) => !m.mistake).map((m) => m.seconds);
  const timed = list.filter((g) => g.lowest !== null);
  const at20 = list.map((g) => g.at20).filter((x): x is number => x !== null);
  const at30 = list.map((g) => g.at30).filter((x): x is number => x !== null);
  return {
    games: list.length,
    overall: bucket("All games", list).score,
    sessions: {
      count: sessions.length,
      averageLength: sessions.length ? Math.round((list.length / sessions.length) * 10) / 10 : 0,
      byNumber: byNumber.map((l, i) => bucket(i === 4 ? "5th game or later" : ["1st game", "2nd game", "3rd game", "4th game"][i], l)),
      afterLosses: after.map((l, i) => bucket(i === 0 ? "Not after a loss" : i === 3 ? "After 3 or more losses in a row" : `After ${i} ${i === 1 ? "loss" : "losses in a row"}`, l)),
    },
    speed: spentAll.length
      ? { mistakes: mistakes.length, others: others.length, mistakeSeconds: Math.round(mean(mistakes) * 10) / 10, otherSeconds: Math.round(mean(others) * 10) / 10, enough: mistakes.length >= ENOUGH * 2 }
      : null,
    clock: timed.length
      ? {
          at20: at20.length ? { games: at20.length, median: Math.round(median(at20)) } : null,
          at30: at30.length ? { games: at30.length, median: Math.round(median(at30)) } : null,
          low: bucket(`Under ${lowThreshold} seconds at some point`, timed.filter((g) => g.lowest! < lowThreshold)),
          notLow: bucket("Never that low", timed.filter((g) => g.lowest! >= lowThreshold)),
          lostOnTime: list.filter((g) => g.lostOnTime).length,
          threshold: lowThreshold,
        }
      : null,
  };
}

/**
 * Your imported games (not practice games) as HabitGames, for a period. Each
 * game's clock summary is stored with it; any still missing (games imported
 * before this was stored) are worked out here and saved.
 */
export async function habitGames(period: Period = "all", account?: ConnectedAccount | null): Promise<HabitGame[]> {
  const since = period === "year" ? new Date(Date.now() - 365 * 86_400_000) : null;
  const rows = await db
    .select({ id: games.id, source: games.source, playedAt: games.playedAt, result: games.result, you: games.playerColor, termination: games.termination, clock: games.clock, status: games.analysisStatus })
    .from(games)
    .where(and(isNotNull(games.playerColor), isNotNull(games.playedAt), ne(games.source, "practice"), since ? gte(games.playedAt, since) : undefined, accountGamesWhere(account)))
    .orderBy(desc(games.playedAt))
    .limit(period === "recent" ? 100 : 50_000);
  const out: HabitGame[] = [];
  for (const g of rows) {
    const word = outcomeWord(g.result, g.you);
    if (!word || !g.playedAt) continue;
    const score = word === "won" ? 1 : word === "drew" ? 0.5 : 0;
    let clock = g.clock;
    if (!clock) {
      const full = await db.query.games.findFirst({ where: eq(games.id, g.id) });
      if (full?.playerColor) {
        const review = full.analysisStatus === "done" ? reviewFromGame(full) : null;
        clock = clockSummary(full.pgn, full.moves.length, sideToMove(full.startFen) === full.playerColor, review ? (ply) => review.plies[ply]?.cls === "mistake" || review.plies[ply]?.cls === "blunder" : null);
        if (clock) await db.update(games).set({ clock }).where(eq(games.id, g.id)).catch(() => {});
      }
    }
    const marked = clock?.mistakes ? new Set(clock.mistakes) : null;
    out.push({
      id: g.id,
      playedAt: g.playedAt.getTime(),
      score,
      lostOnTime: score === 0 && /time/i.test(g.termination ?? ""),
      // Time per move counts only once the game is analysed: before that nothing says which moves were mistakes.
      spent: clock && marked ? clock.spent.map((seconds, i) => ({ seconds, mistake: marked.has(i) })) : null,
      at20: clock?.at20 ?? null,
      at30: clock?.at30 ?? null,
      lowest: clock?.lowest ?? null,
    });
  }
  return out;
}

export async function clockHabits(period: Period = "all", account?: ConnectedAccount | null): Promise<ClockHabits> {
  return habitsFrom(await habitGames(period, account));
}

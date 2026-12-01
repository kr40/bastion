import "server-only";
import { and, count, eq, gt, gte, isNotNull, sql } from "drizzle-orm";
import { db } from "@/db/client";
import { games, guessGames, lessonProgress, puzzleAttempts, repertoire, settings, sparringPositions, srsCards } from "@/db/schema";
import { type Course, LEVELS, type Level, type PathItem, type SkillTest, courseById, testById } from "@/data/path";
import { latestRating } from "./profile";
import type { Color } from "@/lib/chess/types";
import { getDrills, getGate } from "./habits";
import { coursesOnDisk } from "./courses";
import { NON_OPENING_SLUGS, getProgress } from "./lessons";
import { puzzleStats } from "./puzzles";
import { getRepertoire } from "./repertoire";
import { repertoirePaths } from "./training";

/**
 * The road to 2000 (PLAN-4 phase 33; the level path of PLAN-3 phase 31 before
 * it): what each checklist item, skill test and outside course stands at,
 * where your Chess.com rating is, which milestone you're on, and the next
 * thing to do on it.
 */

const NON_OPENING = new Set(NON_OPENING_SLUGS);

export interface PathFacts {
  lessons: Record<string, Set<string>>;
  openingChapters: number;
  repertoire: Record<Color, number>;
  cardsKnown: number;
  puzzlesSolved: number;
  debriefs: number;
  masterGames: number;
  sparring: number;
  drills: Awaited<ReturnType<typeof getDrills>>;
  cleanStreak: number;
  /** Your puzzle rating, or null before any puzzle. */
  puzzleRating: number | null;
}

export async function pathFacts(): Promise<PathFacts> {
  const [progress, rep, cards, [puzzles], [debriefs], [masters], [spar], drills, gate, puzzle] = await Promise.all([
    getProgress(),
    db.select({ side: repertoire.side, n: count() }).from(repertoire).where(eq(repertoire.set, "main")).groupBy(repertoire.side),
    db.select({ state: srsCards.state }).from(srsCards).where(eq(srsCards.deck, "opening")),
    db.select({ n: sql<number>`count(distinct ${puzzleAttempts.puzzleId})` }).from(puzzleAttempts).where(eq(puzzleAttempts.solved, true)),
    db.select({ n: count() }).from(games).where(and(isNotNull(games.debrief), sql`json_extract(${games.debrief}, '$.cause') != 'skipped'`)),
    db.select({ n: count() }).from(guessGames).where(eq(guessGames.finished, true)),
    db.select({ n: count() }).from(sparringPositions).where(gt(sparringPositions.successes, 0)),
    getDrills(),
    getGate(),
    puzzleStats(),
  ]);
  const lessons: Record<string, Set<string>> = {};
  for (const [slug, ids] of Object.entries(progress)) lessons[slug] = new Set(ids);
  return {
    lessons,
    openingChapters: Object.entries(progress)
      .filter(([slug]) => !NON_OPENING.has(slug))
      .reduce((n, [, ids]) => n + ids.length, 0),
    repertoire: { white: rep.find((r) => r.side === "white")?.n ?? 0, black: rep.find((r) => r.side === "black")?.n ?? 0 },
    cardsKnown: cards.filter((c) => Number((c.state as { stability?: number }).stability ?? 0) >= 21).length,
    puzzlesSolved: Number(puzzles.n),
    debriefs: debriefs.n,
    masterGames: masters.n,
    sparring: spar.n,
    drills,
    cleanStreak: gate.cleanStreak,
    puzzleRating: puzzle.played > 0 ? Math.round(puzzle.rating) : null,
  };
}

/** How far along an item is: done out of need. */
export function itemProgress(item: PathItem, f: PathFacts): { done: number; need: number } {
  switch (item.kind) {
    case "lessons": {
      const have = f.lessons[item.slug] ?? new Set();
      return { done: item.ids.filter((id) => have.has(id)).length, need: item.ids.length };
    }
    case "openingChapters":
      return { done: Math.min(item.count, f.openingChapters), need: item.count };
    case "repertoire":
      return { done: Math.min(item.perSide, f.repertoire.white) + Math.min(item.perSide, f.repertoire.black), need: item.perSide * 2 };
    case "cardsKnown":
      return { done: Math.min(item.count, f.cardsKnown), need: item.count };
    case "puzzlesSolved":
      return { done: Math.min(item.count, f.puzzlesSolved), need: item.count };
    case "puzzleRating":
      // Your puzzle rating out of the target, so progress shows before it's met.
      return { done: Math.max(0, Math.min(item.rating, f.puzzleRating ?? 0)), need: item.rating };
    case "debriefs":
      return { done: Math.min(item.count, f.debriefs), need: item.count };
    case "masterGames":
      return { done: Math.min(item.count, f.masterGames), need: item.count };
    case "sparring":
      return { done: Math.min(item.count, f.sparring), need: item.count };
    case "endgameCount":
      return { done: Math.min(item.count, f.lessons["endgames"]?.size ?? 0), need: item.count };
    case "drill":
      return { done: Math.min(item.count, f.drills[item.drill].length), need: item.count };
  }
}

// ---------------------------------------------------------------------------
// Skill tests

export interface TestRecord {
  passed: boolean;
  attempts: number;
  lastAt: number;
  passedAt?: number;
  /** "17 of 20", "Mate in 14 moves, 41 seconds". */
  last: string;
}

async function readTests(): Promise<Record<string, TestRecord>> {
  const row = await db.query.settings.findFirst({ where: eq(settings.key, "skillTests") });
  return (row?.value ?? {}) as Record<string, TestRecord>;
}

/** Records a try at a test you take (mate, safety, repertoire). A pass stays a pass. */
export async function recordTest(id: string, passed: boolean, last: string): Promise<TestRecord> {
  const t = testById(id);
  if (!t || !["mate", "safety", "repertoire"].includes(t.kind)) throw new Error("Unknown test.");
  const all = await readTests();
  const prev = all[id];
  const now = Date.now();
  const rec: TestRecord = { passed: !!prev?.passed || passed, attempts: (prev?.attempts ?? 0) + 1, lastAt: now, passedAt: prev?.passedAt ?? (passed ? now : undefined), last: last.slice(0, 120) };
  all[id] = rec;
  const row = { key: "skillTests", value: all, updatedAt: new Date() };
  await db.insert(settings).values(row).onConflictDoUpdate({ target: settings.key, set: row });
  return rec;
}

export interface TestStatus {
  test: SkillTest;
  passed: boolean;
  /** What stands now: "3 in a row", "best 14", "17 of 20 last time", or null if never tried. */
  status: string | null;
  attempts: number;
  /** Tests you take have a page; record tests point where the record is made. */
  href: string;
}

/** Each test's status: taken tests from their record, record tests from your drills and games. */
export function testStatus(t: SkillTest, f: PathFacts, records: Record<string, TestRecord>): TestStatus {
  const r = records[t.id];
  switch (t.kind) {
    case "clean":
      return { test: t, passed: f.cleanStreak >= t.games, status: `${f.cleanStreak} in a row now`, attempts: 0, href: "/train/practice" };
    case "calculation": {
      const best = f.drills.calculation.find((c) => c.asked >= 10 && c.right >= t.right && c.longest >= t.longest);
      const top = f.drills.calculation.reduce((b, c) => Math.max(b, c.right), 0);
      return { test: t, passed: !!best, status: f.drills.calculation.length ? `best round ${top} of 10` : null, attempts: f.drills.calculation.length, href: "/train/calculation" };
    }
    case "vision": {
      const w = f.drills.coords["find-white"] ?? 0;
      const b = f.drills.coords["find-black"] ?? 0;
      return { test: t, passed: w >= t.score && b >= t.score, status: w || b ? `best ${w} from White's side, ${b} from Black's` : null, attempts: 0, href: "/train/vision" };
    }
    default:
      return { test: t, passed: !!r?.passed, status: r ? `${r.passed ? "Passed" : "Not yet"}: ${r.last}` : null, attempts: r?.attempts ?? 0, href: `/path/test/${t.id}` };
  }
}

// ---------------------------------------------------------------------------
// The whole path

export interface LevelState {
  level: Level;
  items: { item: PathItem; done: number; need: number; complete: boolean }[];
  tests: TestStatus[];
  /** Every skill test passed. */
  passed: boolean;
  /** Share of the checklist done, 0-100. */
  checklist: number;
  /** The checklist and the tests are all done: you know what this milestone asks. */
  studied: boolean;
  /** Your rating has reached this milestone's upper number. */
  ratingReached: boolean;
  /** Studied and rated: the milestone is behind you. */
  reached: boolean;
  /** Outside courses, with the ones you've ticked off. */
  courses: { course: Course; done: boolean }[];
}

export interface PathRating {
  /** The rating the road is measured by: in the time control you play most. */
  now: number | null;
  speed: string | null;
  /** Other time controls, for reference. */
  others: { speed: string; rating: number }[];
}

export interface PathState {
  levels: LevelState[];
  /** The milestone you're working on: the first not reached (the last one once all are). */
  current: number;
  /** The next thing to do on the current milestone, for Today. */
  next: { label: string; href: string } | null;
  facts: PathFacts;
  rating: PathRating;
}

/** The rating the road is measured by: the one the whole app goes by (see `latestRating`), with the others beside it. */
export async function currentRatings(): Promise<PathRating> {
  const r = await latestRating().catch(() => null);
  return { now: r?.rating ?? null, speed: r?.speed ?? null, others: r?.others ?? [] };
}

async function readCourses(): Promise<Record<string, number>> {
  const row = await db.query.settings.findFirst({ where: eq(settings.key, "roadmapCourses") });
  return (row?.value ?? {}) as Record<string, number>;
}

/** Ticks an outside course off (or back on the list). */
export async function setCourseDone(id: string, done: boolean): Promise<Record<string, number>> {
  if (!courseById(id)) throw new Error("Unknown course.");
  const all = await readCourses();
  if (done) all[id] ??= Date.now();
  else delete all[id];
  const row = { key: "roadmapCourses", value: all, updatedAt: new Date() };
  await db.insert(settings).values(row).onConflictDoUpdate({ target: settings.key, set: row });
  return all;
}

export async function buildPath(): Promise<PathState> {
  const [f, records, rating, ticked, disk] = await Promise.all([
    pathFacts(),
    readTests(),
    currentRatings(),
    readCourses(),
    coursesOnDisk().catch(() => ({ folder: "", workMegabytes: 0, courses: [] })),
  ]);
  const ownedIds = new Set(disk.courses.map((c) => c.id));
  const levels = LEVELS.map((level): LevelState => {
    const items = level.items.map((item) => {
      const p = itemProgress(item, f);
      return { item, ...p, complete: p.done >= p.need };
    });
    const tests = level.tests.map((t) => testStatus(t, f, records));
    const done = items.reduce((n, i) => n + i.done / i.need, 0);
    const passed = tests.every((t) => t.passed);
    const studied = passed && items.every((i) => i.complete);
    const ratingReached = rating.now !== null && rating.now >= level.to;
    return {
      level,
      items,
      tests,
      passed,
      checklist: Math.round((done / items.length) * 100),
      studied,
      ratingReached,
      reached: studied && ratingReached,
      courses: level.courses.map((raw) => {
        const imported = raw.courseId && ownedIds.has(raw.courseId);
        const course: Course = imported
          ? { ...raw, owned: true, local: "In the app, under My courses", app: `/learn/my-courses/${raw.courseId}` }
          : raw;
        return { course, done: !!ticked[raw.id] };
      }),
    };
  });
  const firstOpen = levels.findIndex((l) => !l.reached);
  const current = firstOpen < 0 ? levels.length - 1 : firstOpen;
  const cur = levels[current];
  const item = cur.items.find((i) => !i.complete);
  const test = cur.tests.find((t) => !t.passed);
  const next = item ? { label: item.item.label, href: item.item.href } : test ? { label: test.test.title, href: test.href } : null;
  return { levels, current, next, facts: f, rating };
}

/** Your longest prepared line for each colour (your moves and the replies), up to 12 of your moves, for the repertoire test. */
export async function repertoireLines(): Promise<{ side: Color; ucis: string[] }[]> {
  const out: { side: Color; ucis: string[] }[] = [];
  for (const side of ["white", "black"] as const) {
    const rep = await getRepertoire(side);
    if (!rep.size) continue;
    let longest: string[] = [];
    for (const [key, path] of repertoirePaths(rep, side)) {
      const mine = rep.get(key);
      const line = mine ? [...path, mine.uci] : path;
      if (line.length > longest.length) longest = line;
    }
    const cap = side === "white" ? 23 : 24; // 12 of your moves
    if (longest.length) out.push({ side, ucis: longest.slice(0, cap) });
  }
  return out;
}

/** For the weekly summary on Today: lessons finished and tests passed in the last seven days. */
export async function weekOnPath(): Promise<{ lessons: number; testsPassed: string[] }> {
  const weekAgo = new Date(Date.now() - 7 * 86_400_000);
  const [[lessons], records] = await Promise.all([db.select({ n: count() }).from(lessonProgress).where(gte(lessonProgress.completedAt, weekAgo)), readTests()]);
  const testsPassed = Object.entries(records)
    .filter(([, r]) => r.passedAt && r.passedAt >= weekAgo.getTime())
    .map(([id]) => testById(id)?.title ?? id);
  return { lessons: lessons.n, testsPassed };
}


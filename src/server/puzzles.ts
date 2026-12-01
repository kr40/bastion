import "server-only";
import { and, asc, count, desc, eq, gte, inArray, lte, sql } from "drizzle-orm";
import { db } from "@/db/client";
import { games, puzzleAttempts, puzzleKeys, puzzles, repertoire, settings, skillRatings, srsCards } from "@/db/schema";
import { detectMotifs } from "@/lib/analysis/motifs";
import type { Role, StoredAnalysis } from "@/lib/analysis/types";
import { gamePositions, playUci, positionKey, sideToMove, uciToSan } from "@/lib/chess/position";
import { matchesShape, materialOf, shapeOf, themeForMotif } from "@/lib/training/lookalike";
import { openingFamilyOf, openingLabel } from "@/lib/training/puzzle-openings";
import { themeLabel } from "@/lib/training/takeaway";
import { DEFAULT_RATING, type GlickoRating, isProvisional, rate } from "@/lib/training/glicko";
import THEMES from "@/lib/training/themes.json";
import { openingAt } from "./openings/names";
import { playerRating } from "./profile";

export const TRAINING_THEMES = THEMES.map((t) => t.key);
/** The themes the mix draws on. A named mate is rare in games, so it comes up only when you choose it. */
export const MIX_THEMES = THEMES.filter((t) => !("mix" in t && t.mix === false) && t.group !== "other").map((t) => t.key);

export interface PuzzleOpening {
  tag: string;
  label: string;
  puzzles: number;
  /** One of the openings you play most. */
  yours: boolean;
}

export interface Puzzle {
  id: string;
  /** Position before the opponent's first move. */
  fen: string;
  /** UCI: the opponent's move, then the solution alternating with replies. */
  moves: string[];
  rating: number;
  /** Training themes this puzzle belongs to, most specific first. */
  themes: string[];
  /** Your rating when it was served. */
  yourRating: number;
  /** A puzzle you missed before, back for another try (PLAN-3 phase 23). */
  review?: { missedAt: number; streak: number };
}

/** Failed puzzles come back: a few a day, until solved twice in a row. */
export const REVIEWS_PER_DAY = 5;
const REVIEW_AGAIN_DAYS = 1;
const REVIEW_NEXT_DAYS = 3;
const DAY = 86_400_000;

type ReviewState = { streak: number; misses: number; missedAt: number };

const toPuzzle = (p: typeof puzzles.$inferSelect, yourRating: number): Puzzle => {
  const themes = p.themes.trim().split(" ");
  return { id: p.id, fen: p.fen, moves: p.moves.split(" "), rating: p.rating, themes: TRAINING_THEMES.filter((t) => themes.includes(t)), yourRating };
};

/** The review card for a puzzle, by its source. */
async function reviewCard(id: string) {
  const [c] = await db.select().from(srsCards).where(and(eq(srsCards.deck, "puzzle"), eq(srsCards.source, `puzzle:${id}`)));
  return c ?? null;
}

/**
 * After an attempt: a miss puts the puzzle in the review deck, due tomorrow; a
 * solve of a review puzzle counts toward two in a row, and the second retires it.
 */
async function scheduleReview(p: typeof puzzles.$inferSelect, solved: boolean, now = new Date()) {
  const card = await reviewCard(p.id);
  if (!solved) {
    const state: ReviewState = { streak: 0, misses: ((card?.state as ReviewState | undefined)?.misses ?? 0) + 1, missedAt: now.getTime() };
    const due = new Date(now.getTime() + REVIEW_AGAIN_DAYS * DAY);
    if (card) {
      await db.update(srsCards).set({ state, due, suspended: false }).where(eq(srsCards.id, card.id));
      return;
    }
    const moves = p.moves.split(" ");
    const start = playUci(p.fen, moves[0]);
    if (!start) return;
    await db
      .insert(srsCards)
      .values({
        id: crypto.randomUUID(),
        deck: "puzzle",
        side: sideToMove(start),
        positionKey: positionKey(start),
        fen: start,
        uci: moves[1],
        san: uciToSan(start, moves[1]) ?? moves[1],
        path: null,
        source: `puzzle:${p.id}`,
        note: null,
        state,
        due,
        introducedAt: now,
        createdAt: now,
      })
      .onConflictDoNothing();
    return;
  }
  if (!card) return;
  const prev = card.state as ReviewState;
  const streak = (prev.streak ?? 0) + 1;
  if (streak >= 2) {
    await db.delete(srsCards).where(eq(srsCards.id, card.id));
    return;
  }
  await db
    .update(srsCards)
    .set({ state: { ...prev, streak }, due: new Date(now.getTime() + REVIEW_NEXT_DAYS * DAY) })
    .where(eq(srsCards.id, card.id));
}

/** A puzzle from the review deck that's due, if today's few haven't all been served. */
async function dueReview(yourRating: number): Promise<Puzzle | null> {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const [{ n }] = await db
    .select({ n: count() })
    .from(puzzleAttempts)
    .where(and(gte(puzzleAttempts.at, start), eq(puzzleAttempts.review, true)));
  if (n >= REVIEWS_PER_DAY) return null;
  const [c] = await db
    .select()
    .from(srsCards)
    .where(and(eq(srsCards.deck, "puzzle"), eq(srsCards.suspended, false), lte(srsCards.due, new Date())))
    .orderBy(asc(srsCards.due))
    .limit(1);
  if (!c) return null;
  const [p] = await db.select().from(puzzles).where(eq(puzzles.id, c.source.slice("puzzle:".length)));
  if (!p) return null;
  const s = c.state as ReviewState;
  return { ...toPuzzle(p, yourRating), review: { missedAt: s.missedAt, streak: s.streak } };
}

/** Puzzles waiting in the review deck: due now, and in all. */
export async function reviewCounts(): Promise<{ due: number; total: number }> {
  const rows = await db.select({ due: srsCards.due }).from(srsCards).where(eq(srsCards.deck, "puzzle"));
  const now = Date.now();
  return { due: rows.filter((r) => r.due.getTime() <= now).length, total: rows.length };
}

async function getRating(key: string, fallback?: GlickoRating): Promise<GlickoRating & { games: number }> {
  const [r] = await db.select().from(skillRatings).where(eq(skillRatings.key, key));
  // A new puzzle rating starts at your playing strength, not a fixed 1200.
  if (!r) return { ...(fallback ?? { ...DEFAULT_RATING, rating: key === "overall" ? await playerRating() : DEFAULT_RATING.rating }), games: 0 };
  return { rating: r.rating, rd: r.rd, volatility: Number(r.volatility), games: r.games };
}

async function saveRating(key: string, r: GlickoRating, games: number) {
  const row = { key, rating: r.rating, rd: r.rd, volatility: String(r.volatility), games, updatedAt: new Date() };
  await db.insert(skillRatings).values(row).onConflictDoUpdate({ target: skillRatings.key, set: row });
}

// ---- Picking one puzzle out of six million -------------------------------------------------------
//
// The import files every puzzle under each of its themes and its opening (puzzle_index), in rating
// order. Puzzle ids are random letters, so "the first puzzle at rating R whose id comes after a
// random id" is a fair pick, and it is one step down an index however many puzzles there are.

interface KeyRow {
  id: number;
  puzzles: number;
  lesson: string[] | null;
}
let keysCache: { at: number; byKey: Map<string, KeyRow>; variations: Map<string, string> } | null = null;

/** Every key the puzzles are filed under ("fork", "o:Italian_Game", "*"). Empty until the import has built the index. */
async function puzzleKeyRows() {
  // An empty index is looked at again soon: the import may be running.
  if (keysCache && Date.now() - keysCache.at < (keysCache.byKey.size ? 10 * 60_000 : 5_000)) return keysCache;
  const rows = await db.select().from(puzzleKeys);
  const byKey = new Map<string, KeyRow>();
  /** "Italian_Game_Giuoco_Piano" to its key, "v:Italian_Game Italian_Game_Giuoco_Piano". */
  const variations = new Map<string, string>();
  for (const r of rows) {
    byKey.set(r.key, { id: r.id, puzzles: r.puzzles, lesson: r.lesson ?? null });
    if (r.key.startsWith("v:")) variations.set(r.key.slice(r.key.indexOf(" ") + 1), r.key);
  }
  keysCache = { at: Date.now(), byKey, variations };
  return keysCache;
}

/** After the index has been written to in the same process (a test): read it afresh. */
export function forgetPuzzleKeys() {
  keysCache = null;
}

const ID_CHARS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
const randomId = (rand: () => number = Math.random) => Array.from({ length: 5 }, () => ID_CHARS[Math.floor(rand() * ID_CHARS.length)]).join("");

/** The puzzle at or after (forward), or just before, a rating and an id: under one key, or of them all. */
async function stepFrom(key: number | null, rating: number, pivot: string, forward: boolean): Promise<{ id: string; rating: number } | null> {
  const rows =
    key === null
      ? await db.all<{ id: string; rating: number }>(
          forward
            ? sql`select id, rating from puzzles where (rating, id) >= (${rating}, ${pivot}) order by rating, id limit 1`
            : sql`select id, rating from puzzles where (rating, id) < (${rating}, ${pivot}) order by rating desc, id desc limit 1`,
        )
      : await db.all<{ id: string; rating: number }>(
          forward
            ? sql`select puzzle_id as id, rating from puzzle_index where key = ${key} and (rating, puzzle_id) >= (${rating}, ${pivot}) order by rating, puzzle_id limit 1`
            : sql`select puzzle_id as id, rating from puzzle_index where key = ${key} and (rating, puzzle_id) < (${rating}, ${pivot}) order by rating desc, puzzle_id desc limit 1`,
        );
  return rows[0] ? { id: rows[0].id, rating: Number(rows[0].rating) } : null;
}

/** A random puzzle within `spread` of a rating, nearer ones more often; null when there is none that close. */
async function pickNear(key: number | null, rating: number, spread: number): Promise<string | null> {
  const target = Math.round(rating + (Math.random() + Math.random() - 1) * spread);
  const pivot = randomId();
  const after = await stepFrom(key, target, pivot, true);
  if (after && after.rating <= rating + spread) return after.id;
  const before = await stepFrom(key, target, pivot, false);
  return before && before.rating >= rating - spread ? before.id : null;
}

/**
 * Up to `n` different puzzles under a key, rated between two bounds: a few random places in the
 * index, and a short run of neighbours from each (neighbours share a rating and nothing else).
 */
async function sampleIds(key: number, lo: number, hi: number, n: number, rand: () => number = Math.random): Promise<string[]> {
  const out = new Set<string>();
  const run = Math.min(15, n);
  for (let i = 0; i < Math.ceil(n / run) * 3 && out.size < n; i++) {
    const target = Math.round(lo + rand() * (hi - lo));
    const from = (rating: number, id: string) =>
      db.all<{ id: string }>(sql`select puzzle_id as id from puzzle_index where key = ${key} and (rating, puzzle_id) >= (${rating}, ${id}) and rating <= ${hi} order by rating, puzzle_id limit ${run}`);
    let rows = await from(target, randomId(rand));
    // Nothing from there up (a rare theme, or the top of the range): start again from the bottom.
    if (rows.length === 0) rows = await from(lo, "");
    for (const r of rows) if (out.size < n) out.add(r.id);
  }
  return [...out];
}

/** How a key reads in a search through the puzzle rows themselves: only for a database whose index has not been built. */
function slowWhere(key: string | undefined) {
  if (!key) return undefined;
  if (key.startsWith("o:")) return sql`(${puzzles.openingTags} = ${key.slice(2)} or ${puzzles.openingTags} like ${`${key.slice(2)} %`})`;
  if (key.startsWith("v:")) return sql`${puzzles.openingTags} = ${key.slice(2)}`;
  return sql`${puzzles.themes} like ${`% ${key} %`}`;
}

const seen = async (id: string) => (await db.select({ id: puzzleAttempts.id }).from(puzzleAttempts).where(eq(puzzleAttempts.puzzleId, id)).limit(1)).length > 0;

/** A puzzle you have not tried, near a rating: under a key ("fork", "o:Vienna_Game"), or any puzzle at all. */
async function findPuzzle(rating: number, key?: string): Promise<typeof puzzles.$inferSelect | null> {
  const keys = (await puzzleKeyRows()).byKey;
  if (keys.size === 0) {
    for (const spread of [120, 250, 500]) {
      const [p] = await db
        .select()
        .from(puzzles)
        .where(and(sql`${puzzles.rating} between ${rating - spread} and ${rating + spread}`, sql`${puzzles.id} not in (select puzzle_id from puzzle_attempts)`, slowWhere(key)))
        .orderBy(sql`random()`)
        .limit(1);
      if (p) return p;
    }
    return null;
  }
  const k = key ? keys.get(key) : undefined;
  if (key && !k) return null;
  for (const spread of [120, 250, 500]) {
    for (let i = 0; i < 6; i++) {
      const id = await pickNear(k?.id ?? null, rating, spread);
      // Nothing that close at all: look wider.
      if (!id) break;
      if (await seen(id)) continue;
      const [p] = await db.select().from(puzzles).where(eq(puzzles.id, id));
      if (p) return p;
    }
  }
  return null;
}

/** Puzzles of one theme between two ratings, for the drills that borrow positions: `rand` fixes which. */
export async function puzzlesOfTheme(theme: string, n: number, range: [number, number], rand: () => number = Math.random): Promise<{ fen: string; moves: string }[]> {
  const k = (await puzzleKeyRows()).byKey.get(theme);
  if (!k) {
    return db
      .select({ fen: puzzles.fen, moves: puzzles.moves })
      .from(puzzles)
      .where(sql`${puzzles.themes} like ${`% ${theme} %`}`)
      .orderBy(sql`(rowid * ${Math.floor(rand() * 9973) + 1}) % 10007`)
      .limit(n);
  }
  const ids = await sampleIds(k.id, range[0], range[1], n, rand);
  if (!ids.length) return [];
  const rows = await db.select({ id: puzzles.id, fen: puzzles.fen, moves: puzzles.moves }).from(puzzles).where(inArray(puzzles.id, ids));
  // In the order they were picked, so the same seed gives the same session.
  return ids.flatMap((id) => rows.filter((r) => r.id === id));
}

// ---- Openings ------------------------------------------------------------------------------------

/** Every opening family that has puzzles, with how many, the largest first. */
async function openingFamilies(): Promise<{ family: string; n: number }[]> {
  const keys = (await puzzleKeyRows()).byKey;
  if (keys.size) {
    return [...keys.entries()]
      .filter(([k, v]) => k.startsWith("o:") && v.puzzles >= 30)
      .map(([k, v]) => ({ family: k.slice(2), n: v.puzzles }))
      .sort((a, b) => b.n - a.n);
  }
  const rows = await db.all<{ family: string; n: number }>(
    sql`select substr(opening_tags, 1, instr(opening_tags || ' ', ' ') - 1) as family, count(*) as n from puzzles where opening_tags is not null group by 1 having count(*) >= 30 order by 2 desc`,
  );
  return rows.map((r) => ({ family: r.family, n: Number(r.n) }));
}

/** The opening families that have puzzles: the ones you play first (most played first), then the rest by name. */
export async function puzzleOpenings(): Promise<PuzzleOpening[]> {
  const rows = await openingFamilies();
  const mine = await myOpeningTags();
  return rows
    .map((r) => ({ tag: r.family, label: openingLabel(r.family), puzzles: r.n, yours: mine.includes(r.family) }))
    .sort((a, b) => Number(b.yours) - Number(a.yours) || (a.yours ? mine.indexOf(a.tag) - mine.indexOf(b.tag) : a.label.localeCompare(b.label)));
}

/** A family with the variations inside it that have enough puzzles to practise, largest first. */
export interface PuzzleOpeningFamily extends PuzzleOpening {
  variations: { tag: string; label: string; puzzles: number }[];
}

/** "Italian_Game_Giuoco_Piano" inside "Italian_Game" reads "Giuoco Piano". */
const variationLabel = (family: string, tag: string) => openingLabel(tag.startsWith(`${family}_`) ? tag.slice(family.length + 1) : tag);

/** Every opening the puzzles came out of, for the Openings page. */
export async function puzzleOpeningTree(): Promise<PuzzleOpeningFamily[]> {
  const families = await puzzleOpenings();
  const keys = (await puzzleKeyRows()).byKey;
  const inside = new Map<string, PuzzleOpeningFamily["variations"]>();
  for (const [k, v] of keys) {
    if (!k.startsWith("v:") || v.puzzles < 30) continue;
    const [family, tag] = k.slice(2).split(" ");
    const list = inside.get(family) ?? [];
    list.push({ tag, label: variationLabel(family, tag), puzzles: v.puzzles });
    inside.set(family, list);
  }
  return families.map((f) => ({ ...f, variations: (inside.get(f.tag) ?? []).sort((a, b) => b.puzzles - a.puzzles) }));
}

const openingKey = (tag: string, byKey: Map<string, KeyRow>, variations: Map<string, string>) => (byKey.has(`o:${tag}`) ? `o:${tag}` : (variations.get(tag) ?? null));

/** The opening a tag names, a family or a variation of one; null if no puzzles came out of it. */
export async function puzzleOpening(tag: string): Promise<PuzzleOpening | null> {
  const { byKey, variations } = await puzzleKeyRows();
  const key = openingKey(tag, byKey, variations);
  const row = key ? byKey.get(key) : undefined;
  if (key && row) {
    if (key.startsWith("o:")) return { tag, label: openingLabel(tag), puzzles: row.puzzles, yours: false };
    const family = key.slice(2, key.indexOf(" "));
    return { tag, label: `${openingLabel(family)}, ${variationLabel(family, tag)}`, puzzles: row.puzzles, yours: false };
  }
  return (await puzzleOpenings()).find((o) => o.tag === tag) ?? null;
}

/** Opening families you play, as Lichess puzzle opening tags ("Italian_Game"), most played first. */
async function myOpeningTags(): Promise<string[]> {
  const families = (await openingFamilies()).map((r) => r.family);
  const played = new Map<string, number>();
  const add = (name: string | null | undefined, w = 1) => {
    const family = name ? openingFamilyOf(name, families) : null;
    if (family) played.set(family, (played.get(family) ?? 0) + w);
  };
  for (const r of await db.select({ fen: repertoire.fen }).from(repertoire).limit(200)) add(openingAt(r.fen)?.name, 2);
  for (const g of await db.select({ name: games.openingName }).from(games).orderBy(desc(games.playedAt)).limit(300)) add(g.name);
  // An opening you met once or twice isn't one you play.
  return [...played.entries()].filter(([, n]) => n >= 3).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([f]) => f);
}

function pickWeighted<T>(items: T[], weight: (t: T) => number): T {
  const ws = items.map(weight);
  let x = Math.random() * ws.reduce((a, b) => a + b, 0);
  for (let i = 0; i < items.length; i++) {
    x -= ws[i];
    if (x <= 0) return items[i];
  }
  return items.at(-1)!;
}

/**
 * The next puzzle: near your rating, on a theme you're weaker at more often,
 * and now and then from an opening you play. `theme` practises just one theme;
 * `opening` gives only puzzles that came out of one opening family ("Vienna_Game").
 */
export async function nextPuzzle(theme?: string, opening?: string): Promise<Puzzle | null> {
  const overall = await getRating("overall");
  let chosen: typeof puzzles.$inferSelect | null = null;
  // Puzzles you missed come back first, a few a day, in the mix.
  if (!theme && !opening) {
    const back = await dueReview(overall.rating);
    if (back) return back;
  }
  if (opening) {
    const { byKey, variations } = await puzzleKeyRows();
    chosen = await findPuzzle(overall.rating, openingKey(opening, byKey, variations) ?? `o:${opening}`);
  } else if (theme && TRAINING_THEMES.includes(theme)) {
    const r = await getRating(`theme:${theme}`, overall);
    chosen = await findPuzzle(r.rating, theme);
  } else {
    if (Math.random() < 0.2) {
      const tags = await myOpeningTags();
      if (tags.length) {
        const tag = tags[Math.floor(Math.random() * tags.length)];
        chosen = await findPuzzle(overall.rating, `o:${tag}`);
      }
    }
    if (!chosen) {
      const ratings = await Promise.all(MIX_THEMES.map((t) => getRating(`theme:${t}`, overall)));
      // Weaker themes come up more; themes you've barely tried get a nudge too.
      const pick = pickWeighted(MIX_THEMES, (t) => {
        const r = ratings[MIX_THEMES.indexOf(t)];
        return Math.exp(Math.max(-2, Math.min(2, (overall.rating - r.rating) / 150))) * (r.games < 5 ? 1.4 : 1);
      });
      chosen = await findPuzzle(overall.rating, pick);
    }
    chosen ??= await findPuzzle(overall.rating);
  }
  if (!chosen) return null;
  return toPuzzle(chosen, overall.rating);
}

/** A puzzle near a given rating, for the streak and timed runs; unrated, so any you haven't seen will do. */
export async function puzzleNear(rating: number): Promise<Puzzle | null> {
  const p = await findPuzzle(Math.max(400, Math.round(rating)));
  return p ? toPuzzle(p, (await getRating("overall")).rating) : null;
}

/**
 * Endless puzzles: any puzzle of the whole collection, whatever its theme, close to your rating.
 * As your rating moves with each answer, so do the puzzles. Nothing is weighted and nothing comes
 * back here; a puzzle you miss still returns in the mix.
 */
export async function endlessPuzzle(): Promise<Puzzle | null> {
  const overall = await getRating("overall");
  const p = await findPuzzle(Math.round(overall.rating));
  return p ? toPuzzle(p, overall.rating) : null;
}

/** Your best streak and best timed scores, kept in settings. */
export interface PuzzleBests {
  streak: number;
  timed: Record<"3" | "5", number>;
}

export async function getBests(): Promise<PuzzleBests> {
  const row = await db.query.settings.findFirst({ where: eq(settings.key, "puzzleBests") });
  const v = (row?.value ?? {}) as Partial<PuzzleBests>;
  return { streak: Number(v.streak) || 0, timed: { "3": Number(v.timed?.["3"]) || 0, "5": Number(v.timed?.["5"]) || 0 } };
}

/** Records a finished run; returns the bests and whether this one beat them. */
export async function recordRun(kind: "streak" | "timed3" | "timed5", score: number): Promise<{ bests: PuzzleBests; record: boolean }> {
  const b = await getBests();
  const prev = kind === "streak" ? b.streak : b.timed[kind === "timed3" ? "3" : "5"];
  const record = score > prev;
  if (record) {
    if (kind === "streak") b.streak = score;
    else b.timed[kind === "timed3" ? "3" : "5"] = score;
    const row = { key: "puzzleBests", value: b, updatedAt: new Date() };
    await db.insert(settings).values(row).onConflictDoUpdate({ target: settings.key, set: row });
  }
  return { bests: b, record };
}

export interface AttemptResult {
  before: number;
  after: number;
  provisional: boolean;
  themes: { key: string; before: number; after: number }[];
  today: { played: number; solved: number };
}

async function todayPuzzleCounts(): Promise<{ played: number; solved: number }> {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const [today] = await db
    .select({
      played: count(),
      solved: sql<number>`coalesce(sum(case when ${puzzleAttempts.solved} = 1 and ${puzzleAttempts.usedHint} = 0 then 1 else 0 end), 0)`,
    })
    .from(puzzleAttempts)
    .where(and(gte(puzzleAttempts.at, start), eq(puzzleAttempts.review, false)));
  return { played: today.played, solved: Number(today.solved) };
}

/** Rates one attempt: a clean solve wins, a miss loses, and a solve after a hint is logged but leaves your rating alone. */
export async function recordAttempt(
  id: string,
  a: { solved: boolean; usedHint: boolean; tookMs: number },
  opts: { rated?: boolean } = {},
): Promise<AttemptResult> {
  const [p] = await db.select().from(puzzles).where(eq(puzzles.id, id));
  if (!p) throw new Error("Puzzle not found");
  const overall = await getRating("overall");
  // A puzzle back from the review deck, a streak or a timed run: logged, but your rating doesn't move.
  const review = !!(await reviewCard(id));
  const hinted = a.solved && a.usedHint;
  if (opts.rated === false || review || hinted) {
    await db.insert(puzzleAttempts).values({
      puzzleId: id,
      solved: a.solved,
      usedHint: a.usedHint,
      ratingBefore: overall.rating,
      ratingAfter: overall.rating,
      tookMs: Math.round(a.tookMs),
      at: new Date(),
      review,
    });
    if (review) await scheduleReview(p, a.solved && !a.usedHint);
    return { before: overall.rating, after: overall.rating, provisional: isProvisional(overall), themes: [], today: await todayPuzzleCounts() };
  }
  const score = a.solved ? 1 : 0;
  // How sure Lichess is of the puzzle's own rating: a puzzle whose rating is unsure moves yours less.
  const opponent = { rating: p.rating, rd: Math.max(30, Math.min(350, p.rd)) };
  const nextOverall = rate(overall, opponent, score);
  await saveRating("overall", nextOverall, overall.games + 1);

  const themeKeys = TRAINING_THEMES.filter((t) => p.themes.includes(` ${t} `));
  const themes: AttemptResult["themes"] = [];
  for (const t of themeKeys) {
    const r = await getRating(`theme:${t}`, overall);
    const next = rate(r, opponent, score);
    await saveRating(`theme:${t}`, next, r.games + 1);
    themes.push({ key: t, before: r.rating, after: next.rating });
  }
  await db.insert(puzzleAttempts).values({
    puzzleId: id,
    solved: a.solved,
    usedHint: a.usedHint,
    ratingBefore: overall.rating,
    ratingAfter: nextOverall.rating,
    tookMs: Math.round(a.tookMs),
    at: new Date(),
  });
  if (!a.solved) await scheduleReview(p, false);
  return { before: overall.rating, after: nextOverall.rating, provisional: isProvisional(nextOverall), themes, today: await todayPuzzleCounts() };
}

export interface PuzzleStats {
  available: number;
  rating: number;
  provisional: boolean;
  played: number;
  today: { played: number; solved: number };
  /** Themes you've tried, weakest first. */
  themes: { key: string; rating: number; games: number }[];
}

export async function puzzleStats(): Promise<PuzzleStats> {
  // The import writes the total down, so six million rows are not counted on every page.
  const total = (await puzzleKeyRows()).byKey.get("*")?.puzzles;
  const available = total ?? (await db.select({ n: count() }).from(puzzles))[0].n;
  const overall = await getRating("overall");
  const today = await todayPuzzleCounts();
  const rows = await db.select().from(skillRatings).where(sql`${skillRatings.key} like 'theme:%'`);
  const themes = rows
    .map((r) => ({ key: r.key.slice(6), rating: r.rating, games: r.games }))
    .filter((t) => TRAINING_THEMES.includes(t.key))
    .sort((a, b) => a.rating - b.rating);
  return {
    available,
    rating: overall.rating,
    provisional: isProvisional(overall),
    played: overall.games,
    today,
    themes,
  };
}

// ---- Look-alikes (PLAN-3 phase 23) ------------------------------------------

export interface LookAlikes {
  theme: string;
  /** "knight forks", "a free bishop": what the five have in common. */
  shape: string;
  puzzles: Puzzle[];
}

/**
 * Five puzzles like one of your mistakes ("game:<id>:<ply>"): the same theme,
 * the same kind of piece doing it or being won, similar material, close to
 * your rating for that theme. Unattempted puzzles first.
 */
export async function lookAlikes(ref: string, n = 5): Promise<LookAlikes | null> {
  const m = /^game:(.+):(\d+)$/.exec(ref);
  if (!m) return null;
  const [g] = await db.select().from(games).where(eq(games.id, m[1]));
  const ply = Number(m[2]);
  const positions = (g?.analysis as StoredAnalysis | null)?.positions;
  if (!g || !positions?.[ply + 1] || !g.moves[ply]) return null;
  const fens = gamePositions(g.startFen, g.moves.slice(0, ply + 1));
  const fenBefore = fens[ply];
  const fenAfter = fens[ply + 1];
  const mover = sideToMove(fenBefore);
  const motifs = detectMotifs({ fenBefore, fenAfter, playedUci: g.moves[ply], mover, before: positions[ply], after: positions[ply + 1], plyIndex: ply });
  const motif = motifs.find((x) => themeForMotif(x));
  const theme = themeForMotif(motif);
  if (!motif || !theme) return null;
  const shape = shapeOf(motif);
  const overall = await getRating("overall");
  const r = await getRating(`theme:${theme}`, overall);
  const material = materialOf(fenBefore);
  const k = (await puzzleKeyRows()).byKey.get(theme);
  const unseen = sql`${puzzles.id} not in (select puzzle_id from puzzle_attempts)`;
  const pool = k
    ? await db
        .select()
        .from(puzzles)
        .where(and(inArray(puzzles.id, await sampleIds(k.id, r.rating - 300, r.rating + 300, 600)), unseen))
    : await db
        .select()
        .from(puzzles)
        .where(and(sql`${puzzles.themes} like ${`% ${theme} %`}`, sql`${puzzles.rating} between ${r.rating - 300} and ${r.rating + 300}`, unseen))
        .orderBy(sql`random()`)
        .limit(600);
  const picked = pool.filter((p) => matchesShape(p, shape, material)).slice(0, n);
  // Not enough of the exact shape: the theme alone fills the rest.
  for (const p of pool) if (picked.length < n && !picked.includes(p)) picked.push(p);
  const word = (role?: Role) => role ?? "";
  const label =
    motif.kind === "fork" || motif.kind === "pin" || motif.kind === "skewer" || motif.kind === "discovered"
      ? `${word(shape.mover)} ${themeLabel(theme).toLowerCase()}`.trim()
      : shape.takes
        ? `winning a loose ${shape.takes}`
        : themeLabel(theme).toLowerCase();
  return { theme, shape: label, puzzles: picked.map((p) => toPuzzle(p, overall.rating)) };
}

// ---- The Puzzles page and the lessons (PLAN-7, parts B and C) ---------------

let countsCache: { at: number; counts: Record<string, number> } | null = null;

/** How many puzzles the app holds for each theme: written down by the import, or counted (and remembered for ten minutes) where there is no index. */
export async function themeCounts(): Promise<Record<string, number>> {
  const keys = (await puzzleKeyRows()).byKey;
  if (keys.size) return Object.fromEntries(TRAINING_THEMES.map((k) => [k, keys.get(k)?.puzzles ?? 0]));
  if (countsCache && Date.now() - countsCache.at < 600_000) return countsCache.counts;
  const counts: Record<string, number> = Object.fromEntries(TRAINING_THEMES.map((k) => [k, 0]));
  for (const r of await db.select({ themes: puzzles.themes }).from(puzzles)) for (const t of r.themes.trim().split(" ")) if (t in counts) counts[t]++;
  countsCache = { at: Date.now(), counts };
  return counts;
}

/** A puzzle as a lesson plays it: the position with the solver to move, and the line from there. */
export interface LessonPuzzle {
  id: string;
  fen: string;
  /** UCI: your move, the reply, your move, and so on. */
  line: string[];
  rating: number;
}

/** The levels a lesson's examples climb through, easiest first. */
const LESSON_RATINGS = [550, 700, 850, 1000, 1150, 1300, 1500, 1700];

/**
 * The examples a lesson adds from the puzzle collection: for each of eight rising levels, the
 * best-liked puzzle of the theme. They are positions from real games played on Lichess. The same
 * eight every time, so a lesson is the same lesson tomorrow; they are not rated and do not count as
 * puzzles you have seen.
 */
export async function lessonPuzzles(theme: string): Promise<LessonPuzzle[]> {
  if (!TRAINING_THEMES.includes(theme)) return [];
  const out: LessonPuzzle[] = [];
  const keys = (await puzzleKeyRows()).byKey;
  if (keys.size) {
    // Chosen by the import: looking through a theme's hundreds of thousands of puzzles is its work, not a page's.
    const ids = keys.get(theme)?.lesson ?? [];
    if (!ids.length) return [];
    const rows = await db.select().from(puzzles).where(inArray(puzzles.id, ids));
    for (const p of rows.sort((x, y) => x.rating - y.rating)) {
      const moves = p.moves.split(" ");
      const start = playUci(p.fen, moves[0]);
      if (start && moves.length > 1) out.push({ id: p.id, fen: start, line: moves.slice(1), rating: p.rating });
    }
    return out;
  }
  for (const target of LESSON_RATINGS) {
    const rows = await db
      .select()
      .from(puzzles)
      .where(and(sql`${puzzles.themes} like ${`% ${theme} %`}`, sql`${puzzles.rating} between ${target - 75} and ${target + 74}`))
      .orderBy(sql`${puzzles.popularity} desc, ${puzzles.plays} desc, ${puzzles.id}`)
      .limit(4);
    const p = rows.find((r) => !out.some((o) => o.id === r.id));
    if (!p) continue;
    const moves = p.moves.split(" ");
    const start = playUci(p.fen, moves[0]);
    if (start && moves.length > 1) out.push({ id: p.id, fen: start, line: moves.slice(1), rating: p.rating });
  }
  return out;
}

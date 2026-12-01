import "server-only";
import { and, desc, eq, gte, isNotNull } from "drizzle-orm";
import { db } from "@/db/client";
import { games } from "@/db/schema";
import { OPENINGS, openingBySlug } from "@/data/openings";
import { START_FEN, gamePositions, positionKey } from "@/lib/chess/position";
import type { Color } from "@/lib/chess/types";
import { type FitGame, type GameIndex, type OpeningFit, indexGames, lessonSides, lessonStartKeys, openingFit } from "@/lib/openings/fit";
import { outcomeOf } from "@/lib/games/outcome";

/**
 * Lessons against your own games (PLAN-4 phase 34): the last 12 months,
 * replayed for the first 15 moves and indexed by position.
 */

const PLIES = 30;
const YEAR = 365 * 86_400_000;

// A game's opening positions never change: kept in memory.
const replayed = ((globalThis as unknown as { __outpostFitGames?: Map<string, FitGame | null> }).__outpostFitGames ??= new Map<string, FitGame | null>());
let cached: { at: number; count: number; index: GameIndex } | null = null;

async function yearIndex(): Promise<GameIndex> {
  if (cached && Date.now() - cached.at < 60_000) return cached.index;
  const rows = await db
    .select({ id: games.id, moves: games.moves, you: games.playerColor, result: games.result })
    .from(games)
    .where(and(isNotNull(games.playerColor), eq(games.startFen, START_FEN), gte(games.playedAt, new Date(Date.now() - YEAR))))
    .orderBy(desc(games.playedAt))
    .limit(20_000);
  if (cached && cached.count === rows.length && Date.now() - cached.at < 600_000) {
    cached.at = Date.now();
    return cached.index;
  }
  const list: FitGame[] = [];
  for (const g of rows) {
    if (!replayed.has(g.id)) {
      const outcome = outcomeOf(g.result, g.you);
      let game: FitGame | null = null;
      if (g.you && outcome) {
        try {
          const ucis = g.moves.slice(0, PLIES);
          game = { keys: gamePositions(START_FEN, ucis).map(positionKey), ucis, you: g.you, points: outcome === "win" ? 1 : outcome === "draw" ? 0.5 : 0 };
        } catch {
          game = null;
        }
      }
      replayed.set(g.id, game);
    }
    const game = replayed.get(g.id);
    if (game) list.push(game);
  }
  cached = { at: Date.now(), count: rows.length, index: indexGames(list) };
  return cached.index;
}

/** How one lesson fits your games of the last 12 months. */
export async function lessonFit(slug: string): Promise<OpeningFit | null> {
  const o = openingBySlug(slug);
  if (!o) return null;
  return openingFit(o, await yearIndex());
}

export interface PlanLesson {
  slug: string;
  name: string;
  side: Color;
  /** Your games in the last 12 months that the lesson's starting positions cover. */
  games: number;
  score: number | null;
  chapters: number;
}

/**
 * The lessons that make up your repertoire: every opening lesson (not a
 * gambit or trap) whose starting position you reached at least `min` times
 * in the last 12 months, most played first.
 */
export async function repertoirePlan(min = 8): Promise<PlanLesson[] & { covered: number; of: number }> {
  const index = await yearIndex();
  const out: PlanLesson[] = [];
  // A game that two lessons reach is counted once in the share the plan covers.
  const covered = new Set<number>();
  for (const o of OPENINGS) {
    if (o.category === "gambit" || o.category === "trap") continue;
    const sides = lessonSides(o);
    if (sides.length !== 1) continue;
    const hit = new Set<number>();
    for (const k of lessonStartKeys(o)) for (const h of index.at.get(k) ?? []) if (index.games[h.g].you === sides[0]) hit.add(h.g);
    if (hit.size < min) continue;
    const points = [...hit].reduce((n, g) => n + index.games[g].points, 0);
    for (const g of hit) covered.add(g);
    out.push({ slug: o.slug, name: o.name, side: sides[0], games: hit.size, score: Math.round((points / hit.size) * 100), chapters: o.chapters.length });
  }
  // `covered` of `of`: how many of the year's games the plan's lessons reach. Both are counted over the
  // same twelve months, whatever period the page around it is showing.
  return Object.assign(out.sort((a, b) => b.games - a.games), { covered: covered.size, of: index.games.length });
}

import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db/client";
import { explorerCache } from "@/db/schema";
import { endingsAt, mismatchGames } from "./refdb";

/**
 * Searches over the reference databases that read many games (several seconds each on a large
 * database) and whose answers barely change. Results are kept in memory for the day and in the
 * database between runs, so a page that needs one is fast from its first visit. A stored answer
 * older than a day is shown at once and refreshed behind the page; after 30 days it is searched again.
 */
const DAY = 86_400_000;
const memory = ((globalThis as unknown as { __outpostKept?: Map<string, { at: number; r: unknown }> }).__outpostKept ??= new Map());
const refreshing = new Set<string>();

async function searchAndKeep<T>(key: string, run: () => Promise<T | null>): Promise<T | null> {
  const r = await run().catch(() => null);
  if (!r) return null;
  memory.set(key, { at: Date.now(), r });
  const row = { key, data: r as object, fetchedAt: new Date() };
  await db.insert(explorerCache).values(row).onConflictDoUpdate({ target: explorerCache.key, set: row }).catch(() => {});
  return r;
}

export async function keptSearch<T>(key: string, run: () => Promise<T | null>): Promise<T | null> {
  const hit = memory.get(key);
  if (hit && Date.now() - hit.at < DAY) return hit.r as T;
  const stored = await db.query.explorerCache.findFirst({ where: eq(explorerCache.key, key) }).catch(() => null);
  const age = stored ? Date.now() - stored.fetchedAt.getTime() : Infinity;
  if (stored && age < 30 * DAY) {
    memory.set(key, { at: stored.fetchedAt.getTime(), r: stored.data });
    if (age >= DAY && !refreshing.has(key)) {
      refreshing.add(key);
      void searchAndKeep(key, run).finally(() => refreshing.delete(key));
    }
    return stored.data as T;
  }
  return searchAndKeep(key, run);
}

/** Masters beating club players from a position (24 games), kept between runs. */
export const keptMismatches = (fen: string) => keptSearch(`mismatch:${fen}`, () => mismatchGames(fen, { limit: 24 }));

/** Which endgames strong games from a position end in, kept between runs. */
export const keptEndings = (fen: string) => keptSearch(`endings:${fen}`, () => endingsAt(fen));

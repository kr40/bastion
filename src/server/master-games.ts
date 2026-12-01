import "server-only";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db/client";
import { guessGames, studyGames } from "@/db/schema";
import type { Color } from "@/lib/chess/types";
import { keptMismatches } from "./kept-search";
import type { RefGameAt } from "./refdb";
import { yourTopOpenings } from "./your-openings";

/**
 * Master games (PLAN-3 phase 26): strong players beating club players in
 * your openings, a list of games to study, and guess-the-move sessions saved
 * after every move.
 */

/** A calibrated "worth studying" score (0-5): differentiates crisp GM/IM instructional wins from ordinary mismatches. */
export function worthStudying(g: Pick<RefGameAt, "result" | "whiteElo" | "blackElo"> & { plies?: number }): number {
  const decisive = g.result === "1-0" || g.result === "0-1";
  if (!decisive) return 0;
  let n = 1;
  if (g.plies !== undefined && g.plies >= 40 && g.plies <= 100) n += 1;
  if (g.plies !== undefined && g.plies >= 46 && g.plies <= 76) n += 1;
  const w = g.whiteElo ?? 0;
  const b = g.blackElo ?? 0;
  const winner = g.result === "1-0" ? w : b;
  const loser = g.result === "1-0" ? b : w;
  if (winner >= 2400) n += 1;
  if (winner >= 2600 || winner - loser >= 450) n += 1;
  return n;
}

export interface OpeningMasterGames {
  name: string;
  as: Color;
  yours: number;
  fen: string;
  /** Games where the stronger player won with your colour. */
  games: RefGameAt[];
  checked: number;
}

/** For your most-played openings: masters beating club players with your colour, from your databases. */
export async function mastersInYourOpenings(limit = 6): Promise<{ openings: OpeningMasterGames[]; available: boolean; ms: number }> {
  const started = performance.now();
  const out: OpeningMasterGames[] = [];
  const seen = new Set<string>();
  // The position after four moves first; if strong games rarely reach it, after three, then two.
  const [deep, mid, early] = await Promise.all([yourTopOpenings(limit, 8), yourTopOpenings(limit, 6), yourTopOpenings(limit, 4)]);
  for (const o of deep) {
    let best: OpeningMasterGames | null = null;
    for (const at of [o, mid.find((x) => x.name === o.name && x.as === o.as), early.find((x) => x.name === o.name && x.as === o.as)]) {
      if (!at) continue;
      const r = await keptMismatches(at.fen);
      if (!r) return { openings: out, available: false, ms: Math.round(performance.now() - started) };
      const won = r.games
        .filter((g: RefGameAt) => (o.as === "white" ? g.result === "1-0" : g.result === "0-1") && !seen.has(`${g.db}-${g.id}`))
        .slice(0, 12);
      best = { ...o, fen: at.fen, games: won, checked: r.checked };
      if (won.length >= 3) break;
    }
    if (best && best.games.length > 0) {
      for (const g of best.games) seen.add(`${g.db}-${g.id}`);
      out.push(best);
    }
  }
  return { openings: out, available: true, ms: Math.round(performance.now() - started) };
}

export const gameTitleOf = (g: Pick<RefGameAt, "white" | "black" | "year">) => `${g.white} vs ${g.black}${g.year ? `, ${g.year}` : ""}`;

// ---- The study list ---------------------------------------------------------

export async function listStudy() {
  return db.select().from(studyGames).orderBy(desc(studyGames.addedAt));
}

export async function addStudy(dbId: number, gameId: number, title: string) {
  await db.insert(studyGames).values({ dbId, gameId, title: title.slice(0, 200), addedAt: new Date() }).onConflictDoNothing();
}

export async function removeStudy(dbId: number, gameId: number) {
  await db.delete(studyGames).where(and(eq(studyGames.dbId, dbId), eq(studyGames.gameId, gameId)));
}

// ---- Guess the move ---------------------------------------------------------

export type GuessState = typeof guessGames.$inferSelect;

export async function getGuess(ref: string): Promise<GuessState | null> {
  const [g] = await db.select().from(guessGames).where(eq(guessGames.ref, ref));
  return g ?? null;
}

export async function saveGuess(s: Omit<GuessState, "updatedAt">) {
  const row = { ...s, updatedAt: new Date() };
  await db.insert(guessGames).values(row).onConflictDoUpdate({ target: guessGames.ref, set: row });
}

export async function listGuesses(limit = 20) {
  return db.select().from(guessGames).orderBy(desc(guessGames.updatedAt)).limit(limit);
}

import "server-only";
import { desc, eq, isNotNull } from "drizzle-orm";
import { db } from "@/db/client";
import { games, sparringPositions } from "@/db/schema";
import { courseItems } from "@/data/endgames";
import type { StoredAnalysis } from "@/lib/analysis/types";
import { gamePositions, sideToMove, validateFen } from "@/lib/chess/position";
import type { Color } from "@/lib/chess/types";
import { gameTitle } from "./review-data";

/**
 * Play it out (PLAN-3 phase 28): positions to play against the engine with a
 * goal. "Win it" and "Save it" come straight from your analysed games;
 * lessons offer their key positions; anything else you save goes in the
 * library. Every try is recorded per position.
 */

export type Goal = "win" | "draw" | "good";

export interface SparPosition {
  source: string;
  fen: string;
  side: Color;
  goal: Goal;
  title: string;
  /** Your winning chances there, from the game's analysis, when it comes from a game. */
  chances?: number;
  plays: number;
  successes: number;
  lastResult: string | null;
}

const WON = 90;
const LOST = 10;

/** Your winning chances (0-100) before each of your moves. */
function yourChances(a: StoredAnalysis, you: Color) {
  return a.positions.map((p) => (you === "white" ? p.whiteWin : 100 - p.whiteWin));
}

/**
 * From your analysed games: where you were clearly winning but didn't win
 * (win), and where the game turned clearly lost for you (save). The first
 * such moment in each game, with you to move; newest games first.
 */
export async function fromYourGames(limit = 30): Promise<{ winIt: SparPosition[]; saveIt: SparPosition[] }> {
  const rows = await db
    .select()
    .from(games)
    .where(isNotNull(games.playerColor))
    .orderBy(desc(games.playedAt))
    .limit(200);
  const records = new Map((await db.select().from(sparringPositions)).map((r) => [r.source, r]));
  const winIt: SparPosition[] = [];
  const saveIt: SparPosition[] = [];
  for (const g of rows) {
    const a = g.analysis as StoredAnalysis | null;
    const you = g.playerColor as Color;
    if (g.analysisStatus !== "done" || !a || g.source === "practice") continue;
    const won = (g.result === "1-0" && you === "white") || (g.result === "0-1" && you === "black");
    const chances = yourChances(a, you);
    const fens = gamePositions(g.startFen, g.moves);
    const title = gameTitle(g);
    const pick = (test: (c: number, i: number) => boolean) => fens.findIndex((f, i) => i < fens.length - 1 && sideToMove(f) === you && test(chances[i], i));
    if (!won && winIt.length < limit) {
      const i = pick((c) => c >= WON);
      if (i >= 0) winIt.push(entry(`game:${g.id}:${i}`, fens[i], you, "win", `${title}, move ${Math.floor(i / 2) + 1}`, chances[i], records));
    }
    if (saveIt.length < limit) {
      // The moment it turned: lost now, not lost a move before.
      const i = pick((c, k) => c <= LOST && (k < 2 || chances[k - 2] > LOST));
      if (i >= 0) saveIt.push(entry(`game:${g.id}:${i}`, fens[i], you, "draw", `${title}, move ${Math.floor(i / 2) + 1}`, chances[i], records));
    }
  }
  return { winIt, saveIt };
}

function entry(source: string, fen: string, side: Color, goal: Goal, title: string, chances: number | undefined, records: Map<string, typeof sparringPositions.$inferSelect>): SparPosition {
  const r = records.get(source);
  return { source, fen, side, goal, title, chances: chances === undefined ? undefined : Math.round(chances), plays: r?.plays ?? 0, successes: r?.successes ?? 0, lastResult: r?.lastResult ?? null };
}

/** The endgame course's positions, each with its goal, as sparring positions. */
export async function fromLessons(): Promise<SparPosition[]> {
  const records = new Map((await db.select().from(sparringPositions)).map((r) => [r.source, r]));
  return courseItems().map(({ item, section }) =>
    entry(`lesson:${item.id}`, item.fen, sideToMove(item.fen), item.goal === "draw" ? "draw" : "win", `${section.title}: ${item.title}`, undefined, records),
  );
}

/** Your saved positions. */
export async function library(): Promise<SparPosition[]> {
  const rows = await db.select().from(sparringPositions).where(eq(sparringPositions.saved, true)).orderBy(desc(sparringPositions.createdAt));
  return rows.map((r) => ({ source: r.source, fen: r.fen, side: r.side, goal: r.goal, title: r.title, plays: r.plays, successes: r.successes, lastResult: r.lastResult }));
}

/** Saves a position to the library. */
export async function savePosition(p: { fen: string; side: Color; goal: Goal; title: string; source?: string }): Promise<string> {
  const v = validateFen(p.fen);
  if ("error" in v) throw new Error(v.error);
  const source = p.source ?? `manual:${Date.now()}`;
  await db
    .insert(sparringPositions)
    .values({ source, fen: v.fen, side: p.side, goal: p.goal, title: p.title.slice(0, 200), saved: true, createdAt: new Date() })
    .onConflictDoUpdate({ target: sparringPositions.source, set: { saved: true, goal: p.goal, title: p.title.slice(0, 200) } });
  return source;
}

export async function removePosition(source: string) {
  await db.update(sparringPositions).set({ saved: false }).where(eq(sparringPositions.source, source));
}

/** Records one try: whether the goal was met, and how the game ended. */
export async function recordResult(p: { source: string; fen: string; side: Color; goal: Goal; title: string; success: boolean; result: string }) {
  const [have] = await db.select().from(sparringPositions).where(eq(sparringPositions.source, p.source));
  const now = new Date();
  if (have) {
    await db
      .update(sparringPositions)
      .set({ plays: have.plays + 1, successes: have.successes + (p.success ? 1 : 0), lastResult: p.result.slice(0, 40), lastPlayedAt: now })
      .where(eq(sparringPositions.id, have.id));
  } else {
    await db.insert(sparringPositions).values({
      source: p.source,
      fen: p.fen,
      side: p.side,
      goal: p.goal,
      title: p.title.slice(0, 200),
      plays: 1,
      successes: p.success ? 1 : 0,
      lastResult: p.result.slice(0, 40),
      lastPlayedAt: now,
      createdAt: now,
    });
  }
}

/** Whether a finished game met the goal, from its result. */
export function metGoal(goal: Goal, side: Color, result: string): boolean {
  const won = (result === "1-0" && side === "white") || (result === "0-1" && side === "black");
  const lost = (result === "1-0" && side === "black") || (result === "0-1" && side === "white");
  return goal === "win" ? won : !lost;
}

import "server-only";
import { and, desc, gte, isNotNull, ne, sql } from "drizzle-orm";
import { db } from "@/db/client";
import { games } from "@/db/schema";
import { outcomeOf } from "@/lib/games/outcome";
import { type ConnectedAccount, accountGamesWhere } from "./accounts";
import type { Period } from "./insights";

/**
 * Your results, counted every way the games allow (Insights, Results): by colour, time control,
 * the opponent's strength, the length of the game, how it ended, the day and the hour. Every game
 * you played against a person counts, analysed or not; practice games and other people's games do not.
 */
export interface ResultRow {
  label: string;
  games: number;
  wins: number;
  draws: number;
  losses: number;
  /** Points scored out of the games, as a percentage. */
  score: number;
}

export interface ResultStats {
  all: ResultRow;
  streaks: { bestWin: number; worstLoss: number; current: { kind: "win" | "loss" | "draw"; n: number } | null };
  averageOpponent: number | null;
  byColour: ResultRow[];
  bySpeed: (ResultRow & { rating: number | null })[];
  byOpponent: ResultRow[];
  byLength: ResultRow[];
  byWeekday: ResultRow[];
  byHour: ResultRow[];
  wonBy: { label: string; n: number }[];
  lostBy: { label: string; n: number }[];
  bestWins: { id: string; opponent: string; rating: number; yours: number | null; at: number | null }[];
  /** Month by month, newest first: games, score and the rating at the month's end in the time control played most. */
  months: { month: string; games: number; score: number; rating: number | null; change: number | null }[];
}

type G = { id: string; you: "white" | "black"; outcome: "win" | "draw" | "loss"; speed: string | null; mine: number | null; theirs: number | null; opponent: string; ending: string | null; plies: number; at: Date | null };

function row(label: string, list: G[]): ResultRow {
  const wins = list.filter((g) => g.outcome === "win").length;
  const draws = list.filter((g) => g.outcome === "draw").length;
  return { label, games: list.length, wins, draws, losses: list.length - wins - draws, score: list.length ? Math.round(((wins + draws / 2) / list.length) * 100) : 0 };
}

const group = (list: G[], keys: string[], of: (g: G) => string | null): ResultRow[] => keys.map((k) => row(k, list.filter((g) => of(g) === k))).filter((r) => r.games > 0);

const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const HOURS = ["Morning (6 to 12)", "Afternoon (12 to 18)", "Evening (18 to 24)", "Night (0 to 6)"];
const LENGTHS = ["Under 20 moves", "20 to 39 moves", "40 to 59 moves", "60 moves or more"];
const BANDS = ["Rated 100 or more below you", "Within 100 of you", "Rated 100 or more above you"];

export async function resultStats(period: Period, account?: ConnectedAccount | null): Promise<ResultStats> {
  const since = period === "year" ? new Date(Date.now() - 365 * 86_400_000) : null;
  const rows = await db
    .select({ id: games.id, you: games.playerColor, result: games.result, tc: games.timeControl, w: games.whiteRating, b: games.blackRating, white: games.white, black: games.black, ending: games.termination, at: games.playedAt, plies: sql<number>`json_array_length(${games.moves})` })
    .from(games)
    .where(and(isNotNull(games.playerColor), ne(games.source, "practice"), since ? gte(games.playedAt, since) : undefined, accountGamesWhere(account)))
    .orderBy(desc(games.playedAt))
    .limit(period === "recent" ? 100 : 50_000);
  const list: G[] = [];
  for (const r of rows) {
    const outcome = outcomeOf(r.result, r.you);
    if (!r.you || !outcome) continue;
    list.push({ id: r.id, you: r.you, outcome, speed: r.tc?.split(" ")[0] ?? null, mine: r.you === "white" ? r.w : r.b, theirs: r.you === "white" ? r.b : r.w, opponent: r.you === "white" ? r.black : r.white, ending: r.ending, plies: r.plies, at: r.at });
  }

  // Runs of wins and losses, oldest game first.
  const inOrder = [...list].reverse();
  let bestWin = 0;
  let worstLoss = 0;
  let run = 0;
  let kind: G["outcome"] | null = null;
  for (const g of inOrder) {
    run = g.outcome === kind ? run + 1 : 1;
    kind = g.outcome;
    if (kind === "win") bestWin = Math.max(bestWin, run);
    if (kind === "loss") worstLoss = Math.max(worstLoss, run);
  }

  const speeds = [...new Set(list.map((g) => g.speed).filter((x): x is string => !!x))].sort((a, b) => list.filter((g) => g.speed === b).length - list.filter((g) => g.speed === a).length);
  const main = speeds[0] ?? null;
  const rated = list.filter((g) => g.theirs && g.mine);
  const band = (g: G) => (!g.mine || !g.theirs ? null : g.theirs - g.mine <= -100 ? BANDS[0] : g.theirs - g.mine >= 100 ? BANDS[2] : BANDS[1]);
  const moves = (g: G) => Math.ceil(g.plies / 2);
  const endings = (of: G["outcome"]) => {
    const count = new Map<string, number>();
    for (const g of list) if (g.outcome === of) count.set(g.ending ?? "Not recorded", (count.get(g.ending ?? "Not recorded") ?? 0) + 1);
    return [...count.entries()].map(([label, n]) => ({ label, n })).sort((a, b) => b.n - a.n);
  };

  // Month by month, from the oldest: the rating is the last one of the month in the time control played most.
  const byMonth = new Map<string, G[]>();
  for (const g of inOrder) {
    if (!g.at) continue;
    const key = `${g.at.getFullYear()}-${String(g.at.getMonth() + 1).padStart(2, "0")}`;
    byMonth.set(key, [...(byMonth.get(key) ?? []), g]);
  }
  let before: number | null = null;
  const months = [...byMonth.entries()].map(([month, gs]) => {
    const r = row(month, gs);
    const rating = [...gs].reverse().find((g) => g.speed === main && g.mine)?.mine ?? null;
    const change = rating !== null && before !== null ? rating - before : null;
    if (rating !== null) before = rating;
    return { month, games: r.games, score: r.score, rating, change };
  });

  return {
    all: row("All games", list),
    streaks: { bestWin, worstLoss, current: kind ? { kind, n: run } : null },
    averageOpponent: rated.length ? Math.round(rated.reduce((n, g) => n + g.theirs!, 0) / rated.length) : null,
    byColour: [row("White", list.filter((g) => g.you === "white")), row("Black", list.filter((g) => g.you === "black"))].filter((r) => r.games > 0),
    bySpeed: speeds.map((s) => ({ ...row(s, list.filter((g) => g.speed === s)), rating: list.find((g) => g.speed === s && g.mine)?.mine ?? null })),
    byOpponent: group(list, BANDS, band),
    byLength: group(list, LENGTHS, (g) => (moves(g) < 20 ? LENGTHS[0] : moves(g) < 40 ? LENGTHS[1] : moves(g) < 60 ? LENGTHS[2] : LENGTHS[3])),
    byWeekday: group(list, WEEKDAYS, (g) => (g.at ? WEEKDAYS[(g.at.getDay() + 6) % 7] : null)),
    byHour: group(list, HOURS, (g) => (g.at ? HOURS[g.at.getHours() >= 6 && g.at.getHours() < 12 ? 0 : g.at.getHours() >= 12 && g.at.getHours() < 18 ? 1 : g.at.getHours() >= 18 ? 2 : 3] : null)),
    wonBy: endings("win"),
    lostBy: endings("loss"),
    bestWins: list
      .filter((g) => g.outcome === "win" && g.theirs)
      .sort((a, b) => b.theirs! - a.theirs!)
      .slice(0, 6)
      .map((g) => ({ id: g.id, opponent: g.opponent, rating: g.theirs!, yours: g.mine, at: g.at?.getTime() ?? null })),
    months: months.reverse(),
  };
}

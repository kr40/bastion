import "server-only";
import { and, desc, isNotNull, ne } from "drizzle-orm";
import { db } from "@/db/client";
import { games } from "@/db/schema";
import { getPlayerSetup } from "./onboarding";

export interface RatingSummary {
  /** "Blitz", "Rapid"... */
  speed: string;
  rating: number;
  /** Change over the last 30 days in the same speed, when there are older games to compare. */
  change30d: number | null;
  /** The same over the last 7 days. */
  change7d: number | null;
  /** Your latest rating in the other time controls you play, for reference. */
  others: { speed: string; rating: number }[];
}

const speedOf = (tc: string | null) => tc?.split(" ")[0] ?? null;

/**
 * Your rating, and the time control it is for. Blitz and rapid ratings differ by a hundred points or
 * more, so the app goes by one of them everywhere (Today, the road, "at your level", the practice
 * opponent): **the time control you play most**, counted over the 90 days up to your latest game.
 * A couple of games at another speed don't change it; your other ratings are given beside it.
 * Chess.com games are used when you have any (Lichess otherwise), since the two sites' numbers differ too.
 * Null before any import.
 */
export async function latestRating(): Promise<RatingSummary | null> {
  const rows = await db
    .select({ playerColor: games.playerColor, whiteRating: games.whiteRating, blackRating: games.blackRating, timeControl: games.timeControl, playedAt: games.playedAt, source: games.source })
    .from(games)
    .where(and(isNotNull(games.playerColor), isNotNull(games.playedAt), ne(games.source, "practice")))
    .orderBy(desc(games.playedAt))
    .limit(600);
  const site = rows.some((r) => r.source === "chesscom") ? "chesscom" : rows[0]?.source;
  const rated = rows
    .filter((r) => r.source === site)
    .map((r) => ({ at: r.playedAt!.getTime(), rating: r.playerColor === "white" ? r.whiteRating : r.blackRating, speed: speedOf(r.timeControl) }))
    .filter((r): r is { at: number; rating: number; speed: string } => !!r.rating && !!r.speed);
  if (rated.length === 0) return null;
  const DAY = 86_400_000;
  const window = rated.filter((r) => r.at >= rated[0].at - 90 * DAY);
  const played = new Map<string, number>();
  for (const r of window) played.set(r.speed, (played.get(r.speed) ?? 0) + 1);
  // The most played; the list is newest first, so of two played equally the one played last comes first.
  const speed = [...played.entries()].sort((a, b) => b[1] - a[1])[0][0];
  const same = rated.filter((r) => r.speed === speed);
  const latest = same[0];
  const since = (days: number) => {
    const oldest = same.filter((r) => r.at >= latest.at - days * DAY).at(-1);
    return oldest && oldest !== latest ? latest.rating - oldest.rating : null;
  };
  const others: RatingSummary["others"] = [];
  for (const r of rated) if (r.speed !== speed && !others.some((o) => o.speed === r.speed)) others.push({ speed: r.speed, rating: r.rating });
  return { speed, rating: latest.rating, change30d: since(30), change7d: since(7), others };
}

/** Your playing strength for choosing material: your latest game rating, else the level from onboarding, else 1200. */
export async function playerRating(): Promise<number> {
  const r = await latestRating().catch(() => null);
  if (r) return r.rating;
  return (await getPlayerSetup().catch(() => null))?.level ?? 1200;
}

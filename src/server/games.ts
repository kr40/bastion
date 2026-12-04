import "server-only";
import { createHash } from "node:crypto";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db/client";
import { games, settings } from "@/db/schema";
import type { ImportedGame } from "./import/types";
import { USERNAME } from "./import/types";

export interface Accounts {
  lichess?: string;
  chesscom?: string;
}

export async function getAccounts(): Promise<Accounts> {
  const row = await db.query.settings.findFirst({ where: eq(settings.key, "accounts") });
  const v = (row?.value ?? {}) as Accounts;
  return {
    lichess: typeof v.lichess === "string" && USERNAME.test(v.lichess) ? v.lichess : undefined,
    chesscom: typeof v.chesscom === "string" && USERNAME.test(v.chesscom) ? v.chesscom : undefined,
  };
}

export async function setAccounts(next: Accounts): Promise<void> {
  const row = { key: "accounts", value: next, updatedAt: new Date() };
  await db.insert(settings).values(row).onConflictDoUpdate({ target: settings.key, set: row });
}

/** A short, URL-safe id that is stable for the same source game. */
export function gameId(g: ImportedGame): string {
  const prefix = g.source === "lichess" ? "li" : g.source === "chesscom" ? "cc" : g.source === "practice" ? "pr" : "pgn";
  const raw = g.sourceId ?? g.pgn;
  const short = g.source === "lichess" && g.sourceId && /^[A-Za-z0-9]{8}$/.test(g.sourceId) ? g.sourceId : createHash("sha256").update(raw).digest("base64url").slice(0, 12);
  return `${prefix}-${short}`;
}

/** Stores games, skipping any already imported. */
export async function saveGames(
  list: ImportedGame[],
  opts: {
    /** A history import: the games count as seen, so Today's inbox doesn't fill with years of games. */
    seen?: boolean;
    /** Leave these games unanalysed until asked (returns true for a game to skip). */
    skipAnalysis?: (g: ImportedGame) => boolean;
  } = {},
): Promise<{ added: number; skipped: number }> {
  let added = 0;
  for (const g of list) {
    if (g.moves.length === 0) throw new Error(`Refusing to store game ${g.sourceId ?? ""} without moves.`);
    const id = gameId(g);
    const result = await db
      .insert(games)
      .values({
        id,
        source: g.source,
        sourceId: g.sourceId,
        sourceUrl: g.sourceUrl,
        white: g.white,
        black: g.black,
        whiteRating: g.whiteRating,
        blackRating: g.blackRating,
        result: g.result,
        playerColor: g.playerColor,
        timeControl: g.timeControl,
        openingName: g.openingName,
        eco: g.eco,
        bookPlies: g.bookPlies,
        termination: g.termination,
        pgn: g.pgn,
        startFen: g.startFen,
        moves: g.moves,
        playedAt: g.playedAt,
        importedAt: new Date(),
        ...(opts.seen ? { viewedAt: new Date() } : {}),
        ...(opts.skipAnalysis?.(g) ? { analysisStatus: "skipped" as const } : {}),
      })
      .onConflictDoNothing();
    if (result.rowsAffected > 0) {
      added++;
    } else if (g.source === "chesscom" || g.source === "lichess") {
      // Refresh stored player names if an existing game UUID is re-fetched after an upstream username rename.
      await db
        .update(games)
        .set({ white: g.white, black: g.black })
        .where(and(eq(games.id, id), sql`(${games.white} != ${g.white} or ${games.black} != ${g.black})`));
    }
  }
  return { added, skipped: list.length - added };
}

/** Summary rows for the games list (no PGN or analysis payload). */
/** Somebody else's game, kept for its review: a broadcast's or a reference database's (PLAN-6, item 21). */
const KEPT = sql<number>`(coalesce(${games.sourceId}, '') like 'broadcast:%' or coalesce(${games.sourceId}, '') like 'ref:%')`;

/** Your games, newest first. `others` lists instead the games of other people you kept for their review. */
export async function listGames(limit = 2000, offset = 0, others = false) {
  return db
    .select({
      id: games.id,
      source: games.source,
      white: games.white,
      black: games.black,
      whiteRating: games.whiteRating,
      blackRating: games.blackRating,
      result: games.result,
      playerColor: games.playerColor,
      timeControl: games.timeControl,
      openingName: games.openingName,
      eco: games.eco,
      termination: games.termination,
      playedAt: games.playedAt,
      analysisStatus: games.analysisStatus,
      analysisError: games.analysisError,
      analysedAt: games.analysedAt,
      summary: games.summary,
      /** When you first opened it; null while it is still new to you. */
      viewedAt: games.viewedAt,
      /** Half-moves in the game. */
      plies: sql<number>`json_array_length(${games.moves})`,
      other: KEPT,
    })
    .from(games)
    .where(others ? KEPT : sql`not ${KEPT}`)
    .orderBy(others ? desc(games.importedAt) : desc(games.playedAt), desc(games.importedAt))
    .limit(limit)
    .offset(offset);
}

/** Where a game kept for its review came from, by the mark it was kept with. */
export function keptFrom(sourceId: string | null): "broadcast" | "masters" | "database" | null {
  if (!sourceId) return null;
  return sourceId.startsWith("broadcast:") ? "broadcast" : sourceId.startsWith("ref:master-") ? "masters" : sourceId.startsWith("ref:") ? "database" : null;
}

/**
 * The database "Reviewed games" (PLAN-8, step 1): other people's games that were given a review,
 * newest review first. Each says where it came from and which event it was played in.
 */
export async function listKept(limit = 500) {
  const rows = await db
    .select({
      id: games.id,
      white: games.white,
      black: games.black,
      whiteRating: games.whiteRating,
      blackRating: games.blackRating,
      result: games.result,
      openingName: games.openingName,
      eco: games.eco,
      playedAt: games.playedAt,
      importedAt: games.importedAt,
      analysisStatus: games.analysisStatus,
      analysedAt: games.analysedAt,
      summary: games.summary,
      sourceId: games.sourceId,
      pgn: games.pgn,
      plies: sql<number>`json_array_length(${games.moves})`,
    })
    .from(games)
    .where(KEPT)
    .orderBy(desc(games.importedAt))
    .limit(limit);
  return rows.map(({ pgn, sourceId, ...g }) => ({
    ...g,
    from: keptFrom(sourceId),
    event: pgn.match(/\[BroadcastName "([^"?]+)"\]/)?.[1] ?? pgn.match(/\[Event "([^"?]+)"\]/)?.[1] ?? null,
    year: pgn.match(/\[Date "(\d{4})/)?.[1] ?? null,
  }));
}

/** How many games are in "Reviewed games". */
export async function countKept(): Promise<number> {
  const [r] = await db.select({ n: sql<number>`count(*)` }).from(games).where(KEPT);
  return r?.n ?? 0;
}

/** Take games out of "Reviewed games": the copy and its review go. Only ever a game kept for its review, never one of your own. */
export async function forgetKept(ids: string[]): Promise<number> {
  if (ids.length === 0) return 0;
  const gone = await db
    .delete(games)
    .where(and(inArray(games.id, ids), KEPT))
    .returning({ id: games.id });
  return gone.length;
}

/** How many games there are, and how many of each analysis status. */
export async function gameCounts(where?: ReturnType<typeof and>): Promise<{ total: number; done: number; pending: number; skipped: number; error: number }> {
  const q = db.select({ status: games.analysisStatus, n: sql<number>`count(*)` }).from(games);
  const rows = await (where ? q.where(where) : q).groupBy(games.analysisStatus);
  const of = (s: string) => rows.find((r) => r.status === s)?.n ?? 0;
  return { total: rows.reduce((n, r) => n + r.n, 0), done: of("done"), pending: of("pending") + of("running"), skipped: of("skipped"), error: of("error") };
}

export async function getGame(id: string) {
  return db.query.games.findFirst({ where: eq(games.id, id) });
}

export type GameRow = NonNullable<Awaited<ReturnType<typeof getGame>>>;

import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db/client";
import { games } from "@/db/schema";
import { requeue, startQueue } from "./analysis/queue";
import { gameId, saveGames } from "./games";
import { gamesFromPgnText } from "./import/pgn";
import { masterGamePgn } from "./openings/explorer";
import { refGamePgn } from "./refdb";
import { broadcastPgn } from "./watch";

/**
 * One game page for every game (PLAN-6, item 21). A game from a broadcast or from a reference
 * database is stored beside your own, marked as nobody's side (so it never counts in your numbers,
 * your inbox or your training), and analysed ahead of the backlog. It then opens as a review:
 * every move with its sign, the evaluation graph, the engine and the key moments, the same page
 * your own games have. Asking again for a game that has gone on (a live one) brings it up to date.
 */
async function keep(pgn: string, key: string, url: string | null): Promise<string | null> {
  const [g] = gamesFromPgnText(pgn);
  if (!g) return null;
  g.sourceId = key;
  g.sourceUrl = url ?? g.sourceUrl;
  g.playerColor = null;
  const id = gameId(g);
  const have = await db.query.games.findFirst({ where: eq(games.id, id), columns: { moves: true, result: true, analysisStatus: true } });
  if (!have) {
    await saveGames([g], { seen: true });
    await requeue([id]);
  } else if (have.moves.length !== g.moves.length || have.result !== g.result) {
    await db.update(games).set({ pgn: g.pgn, moves: g.moves, result: g.result, termination: g.termination, followedUpAt: null }).where(eq(games.id, id));
    await requeue([id]);
  } else if (have.analysisStatus === "skipped" || have.analysisStatus === "error") {
    await requeue([id]);
  }
  startQueue();
  return id;
}

/** A game of a broadcast round. */
export async function keepBroadcastGame(roundId: string, game: string): Promise<string | null> {
  const pgn = await broadcastPgn(roundId, game);
  return pgn ? keep(pgn, `broadcast:${game}`, `https://lichess.org/broadcast/-/-/${roundId}/${game}`) : null;
}

/** A game of one of the reference databases. */
export async function keepReferenceGame(dbId: number, id: number): Promise<string | null> {
  const pgn = await refGamePgn(dbId, id);
  return pgn ? keep(pgn, `ref:${dbId}-${id}`, null) : null;
}

/** A game of the Lichess masters database (the games listed under the Explorer's masters numbers). */
export async function keepMasterGame(id: string): Promise<string | null> {
  const pgn = await masterGamePgn(id);
  return pgn ? keep(pgn, `ref:master-${id}`, `https://lichess.org/${id}`) : null;
}

/**
 * The stored copy of a database or masters game that has had its review, if there is one: a game
 * that has been analysed opens as its review from wherever it is opened.
 */
export async function keptGame(ref: string): Promise<{ id: string; done: boolean } | null> {
  // "b-<game>" is a broadcast game, by the mark it is kept with.
  const key = /^\d+-\d+$/.test(ref) ? `ref:${ref}` : /^b-[A-Za-z0-9]{6,12}$/.test(ref) ? `broadcast:${ref.slice(2)}` : /^[A-Za-z0-9]{8}$/.test(ref) ? `ref:master-${ref}` : null;
  if (!key) return null;
  const row = await db.query.games.findFirst({ where: eq(games.sourceId, key), columns: { id: true, analysisStatus: true } });
  return row ? { id: row.id, done: row.analysisStatus === "done" } : null;
}

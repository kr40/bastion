import { connection, type NextRequest, NextResponse } from "next/server";
import { eventNews, newsEnabled } from "@/server/news";
import { keepBroadcastGame, keepMasterGame, keepReferenceGame, keptGame } from "@/server/other-games";
import { fromAnotherSite } from "@/server/same-origin";
import { playerFace } from "@/server/players";
import { broadcastPgn, eventResults, gameMoves, roundGames, standings } from "@/server/watch";
import { eventStreams } from "@/server/event-stream";
import { evalBoards, gradeLine } from "@/server/watch-grade";

/**
 * GET ?round=ID            the boards of a broadcast round as they stand (asked every few seconds while it is live)
 * GET ?round=ID&game=ID    one of its games, move by move
 * GET ?round=ID&evals=1            how each board being played stands (the engine's score), worked out on this computer
 * GET ?round=ID&game=ID&grade=1   the sign of each move so far (best, mistake, blunder...), worked out a few at a time
 * GET ?stream=NAME&tour=ID  the event's stream: what is live on the organiser's own page or channel, else a search by name: { streams, checked }
 * GET ?news=NAME          the headlines that name it
 * GET ?standings=TOUR     the event's table: every player with their points, by rank
 * GET ?results=TOUR       every round with its games' players and results, for the crosstable, the teams and the knockout tree
 * GET ?player=NAME         a player in FIDE's list by name, with a photograph when there is one
 * GET ?kept=REF            the stored copy of a database ("3-1245") or masters ("AbCd1234") game, if it has one: { id, done }
 * POST { round, game }     keeps a broadcast game beside yours so it has the full review; answers { id }
 * POST { ref: "db-id" }    the same for a game of a reference database (needs no internet)
 * POST { master: "id" }    the same for a game of the Lichess masters database
 */
export async function GET(request: NextRequest) {
  await connection();
  // Asked of this computer only, so it works with events from the internet switched off.
  const kept = request.nextUrl.searchParams.get("kept");
  if (kept) return NextResponse.json({ kept: await keptGame(kept) });
  if (!(await newsEnabled())) return NextResponse.json({ error: "Events from the internet are switched off in Settings." }, { status: 403 });
  const q = request.nextUrl.searchParams;
  const name = q.get("player");
  // The same face on every screen: the picture the player's own page has, else FIDE's photograph.
  if (name) return NextResponse.json({ player: await playerFace(name) });
  // An event's own page: the streams about it that are live on YouTube, and the headlines that name it.
  const about = q.get("stream") ?? q.get("news");
  if (about) {
    if (fromAnotherSite(request)) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
    const words = about.split("|")[0].trim().slice(0, 100);
    // The event's stream: the organiser's own page first, then their channel, then a search by name.
    if (q.get("stream")) return NextResponse.json(await eventStreams(q.get("tour") ?? "", words).catch(() => ({ streams: [], checked: false })));
    return NextResponse.json({ news: await eventNews(words) });
  }
  const table = q.get("standings");
  if (table) return NextResponse.json({ standings: await standings(table) });
  const results = q.get("results");
  if (results) return NextResponse.json((await eventResults(results)) ?? { format: null, rounds: null });
  const round = q.get("round") ?? "";
  const game = q.get("game");
  if (game && q.get("grade")) {
    const moves = await gameMoves(round, game);
    if (!moves) return NextResponse.json({ error: "Couldn't read that from the broadcast." }, { status: 502 });
    return NextResponse.json((await gradeLine(moves.moves)) ?? { kinds: [], whiteWin: [], total: moves.moves.length });
  }
  // &pgn=1: the game as PGN, for the analysis board (a finished broadcast game opens there).
  if (game && q.get("pgn")) {
    const pgn = await broadcastPgn(round, game);
    return pgn ? new NextResponse(pgn, { headers: { "content-type": "application/x-chess-pgn; charset=utf-8" } }) : NextResponse.json({ error: "Couldn't read that from the broadcast." }, { status: 502 });
  }
  if (game) {
    const moves = await gameMoves(round, game, q.get("fresh") === "1");
    return moves ? NextResponse.json(moves) : NextResponse.json({ error: "Couldn't read that from the broadcast." }, { status: 502 });
  }
  const data = await roundGames(round);
  if (!data) return NextResponse.json({ error: "Couldn't read that from the broadcast." }, { status: 502 });
  // &evals=1: the evaluation of each board still being played, by game, for the bars beside the small boards.
  if (q.get("evals")) {
    const playing = data.games.filter((x) => x.status === "*" && !!x.fen);
    const evals = await evalBoards(playing.map((x) => x.fen));
    return NextResponse.json({ evals: Object.fromEntries(playing.map((x, i) => [x.id, evals[i]]).filter(([, e]) => e)) });
  }
  // How long ago the boards were read: a running clock is counted on from then.
  return NextResponse.json({ round: data.round, games: data.games, age: Math.max(0, Date.now() - data.readAt) });
}

export async function POST(request: NextRequest) {
  if (fromAnotherSite(request)) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  const b = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  let id: string | null = null;
  try {
    if (typeof b?.ref === "string" && /^\d+-\d+$/.test(b.ref)) {
      const [dbId, gameId] = b.ref.split("-").map(Number);
      id = await keepReferenceGame(dbId, gameId);
    } else if (typeof b?.master === "string" && /^[A-Za-z0-9]{8}$/.test(b.master)) {
      id = await keepMasterGame(b.master);
    } else if (typeof b?.round === "string" && typeof b?.game === "string") {
      if (!(await newsEnabled())) return NextResponse.json({ error: "Events from the internet are switched off in Settings." }, { status: 403 });
      id = await keepBroadcastGame(b.round, b.game);
    } else {
      return NextResponse.json({ error: "Bad request" }, { status: 400 });
    }
  } catch (e) {
    console.error(e);
  }
  if (!id) return NextResponse.json({ error: "That game couldn't be read. It may have no moves yet." }, { status: 502 });
  return NextResponse.json({ id });
}

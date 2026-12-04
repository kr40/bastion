import { type NextRequest, NextResponse } from "next/server";
import { listConnectedAccounts } from "@/server/accounts";
import { queueStatus, requeue, startQueue } from "@/server/analysis/queue";
import { countKept, forgetKept, gameCounts, getAccounts, getGame, listGames, listKept } from "@/server/games";
import { buildStoredGamePayload } from "@/server/game-payload";
import { accuracyOf } from "@/server/review-data";

/** The games list with analysis progress. Polled by My Games while analysis runs. */
export async function GET(request: NextRequest) {
  // ?id= returns one game's moves, for opening it on the analysis board.
  const id = request.nextUrl.searchParams.get("id");
  if (id) {
    const payload = await buildStoredGamePayload(id);
    if (!payload) return NextResponse.json({ error: "Game not found" }, { status: 404 });
    return NextResponse.json(payload);
  }
  // ?status=<id>: one game's analysis state, for the waiting screen (no list).
  const one = request.nextUrl.searchParams.get("status");
  if (one) {
    const g = await getGame(one);
    const status = await queueStatus();
    if (!status.running && status.pending > 0) startQueue();
    return NextResponse.json({ analysisStatus: g?.analysisStatus ?? null, current: status.current, pending: status.pending });
  }
  // ?kept=1: the database "Reviewed games", other people's games that were given a review. ?kept=count: how many.
  const kept = request.nextUrl.searchParams.get("kept");
  if (kept === "count") return NextResponse.json({ games: await countKept() });
  if (kept) {
    const list = [];
    for (const g of await listKept()) list.push({ ...g, accuracy: await accuracyOf(g) });
    return NextResponse.json({ games: list });
  }
  // ?limit= how many of the newest games to list (300 unless asked; your whole history can be thousands).
  const limit = Math.max(1, Math.min(10_000, Number(request.nextUrl.searchParams.get("limit")) || 300));
  // Your games. The games of other people that were given a review are a database of their own (Databases, "Reviewed games").
  const [list, status, accounts, connectedAccounts, counts] = await Promise.all([
    listGames(limit),
    queueStatus(),
    getAccounts(),
    listConnectedAccounts(),
    gameCounts(),
  ]);
  const games = [];
  // "New" is what Today's inbox counts: your own games you haven't opened (practice games you saw as you played).
  for (const g of list) games.push({ ...g, accuracy: await accuracyOf(g), unseen: !g.viewedAt && g.source !== "practice" && !!g.playerColor });
  // Resume work after a server restart.
  if (!status.running && status.pending > 0) startQueue();
  return NextResponse.json({ games, status, accounts, connectedAccounts, counts });
}

/**
 * { action: "retry", ids } puts games back in the analysis queue.
 * { action: "forget", ids } takes games out of "Reviewed games" (never a game of your own).
 */
export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => null)) as { action?: string; ids?: unknown } | null;
  if ((body?.action !== "retry" && body?.action !== "forget") || !Array.isArray(body.ids)) return NextResponse.json({ error: "Bad request" }, { status: 400 });
  const ids = body.ids.filter((x): x is string => typeof x === "string" && /^[a-z]+-[A-Za-z0-9_-]{4,40}$/.test(x)).slice(0, 200);
  if (body.action === "forget") return NextResponse.json({ removed: await forgetKept(ids) });
  await requeue(ids);
  startQueue();
  return NextResponse.json({ queued: ids.length });
}

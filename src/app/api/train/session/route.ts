import { connection, type NextRequest, NextResponse } from "next/server";
import { type Deck, deckCounts, drillSession, lineSession, openingLines, punishStats } from "@/server/training";

const deckOf = (v: string | null): Deck | null => (v === "opening" || v === "mistake" || v === "punish" || v === "concept" ? v : null);

/**
 * GET ?deck=opening|mistake|punish → today's cards and the deck's counts. Add &counts=1 for just the numbers.
 * GET ?deck=opening&side=white&line=e2e4,e7e5 → every card of that line of your repertoire, due or not.
 * GET ?deck=opening&lines=1 → the lines you can drill, each to the end of what you know.
 */
export async function GET(request: NextRequest) {
  await connection();
  const deck = deckOf(request.nextUrl.searchParams.get("deck"));
  if (!deck) return NextResponse.json({ error: "deck must be opening, mistake, punish or concept" }, { status: 400 });
  if (request.nextUrl.searchParams.get("counts")) return NextResponse.json(await deckCounts(deck));
  if (deck === "opening" && request.nextUrl.searchParams.get("lines")) return NextResponse.json(await openingLines());
  const line = request.nextUrl.searchParams.get("line");
  const side = request.nextUrl.searchParams.get("side");
  if (deck === "opening" && line !== null && (side === "white" || side === "black")) {
    const path = line.split(",").filter((m) => /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(m));
    return NextResponse.json({ cards: await lineSession(side, path), counts: await deckCounts(deck) });
  }
  const gameId = request.nextUrl.searchParams.get("game") ?? undefined;
  const cards = await drillSession(deck, { gameId });
  // Punish: how often you took the chance in your games.
  return NextResponse.json({ cards, counts: await deckCounts(deck), ...(deck === "punish" ? { punished: await punishStats() } : {}) });
}

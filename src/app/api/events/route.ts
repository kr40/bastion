import { connection, type NextRequest, NextResponse } from "next/server";
import { EngineUnavailable } from "@/server/engine";
import { eventPage, findEvents } from "@/server/events";

/**
 * GET ?q=&year=&contains=1   → tournaments in your reference databases (the most recent when nothing is given)
 * GET ?db=&name=&year=       → one tournament: games, standings and cross-table
 */
export async function GET(request: NextRequest) {
  await connection();
  const p = request.nextUrl.searchParams;
  try {
    const name = p.get("name");
    if (name !== null) {
      const db = Number(p.get("db"));
      if (!Number.isInteger(db) || db <= 0) return NextResponse.json({ error: "Bad database" }, { status: 400 });
      return NextResponse.json(await eventPage(db, name.slice(0, 200), Number(p.get("year")) || 0));
    }
    const year = Number(p.get("year"));
    return NextResponse.json(await findEvents({ query: (p.get("q") ?? "").slice(0, 80), year: year > 0 ? year : undefined, contains: p.get("contains") === "1" }));
  } catch (e) {
    const status = e instanceof EngineUnavailable ? 503 : 400;
    return NextResponse.json({ error: (e as Error).message }, { status });
  }
}

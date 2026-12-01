import { connection, type NextRequest, NextResponse } from "next/server";
import { getGuess, listGuesses, saveGuess } from "@/server/master-games";
import { fromAnotherSite } from "@/server/same-origin";

const REF = /^\d+-\d+$/;

/** GET ?ref=<db>-<id> → where you are in that game; GET → your recent guess-the-move games. */
export async function GET(request: NextRequest) {
  await connection();
  const ref = request.nextUrl.searchParams.get("ref");
  if (ref === null) return NextResponse.json(await listGuesses());
  if (!REF.test(ref)) return NextResponse.json({ error: "Bad request" }, { status: 400 });
  return NextResponse.json(await getGuess(ref));
}

/** Saves the session after a move: { ref, title, side, ply, points, asked, log, finished }. */
export async function POST(request: NextRequest) {
  if (fromAnotherSite(request)) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  const b = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!b || typeof b.ref !== "string" || !REF.test(b.ref) || (b.side !== "white" && b.side !== "black") || !Array.isArray(b.log)) {
    return NextResponse.json({ error: "Bad request" }, { status: 400 });
  }
  const log = (b.log as Record<string, unknown>[]).slice(0, 400).map((e) => ({
    ply: Number(e.ply) || 0,
    yours: String(e.yours ?? "").slice(0, 10),
    master: String(e.master ?? "").slice(0, 10),
    credit: Number(e.credit) === 1 ? 1 : Number(e.credit) === 0.5 ? 0.5 : 0,
    loss: e.loss === null || e.loss === undefined ? null : Math.round(Number(e.loss) * 100) / 100,
  }));
  await saveGuess({
    ref: b.ref,
    title: String(b.title ?? b.ref).slice(0, 200),
    side: b.side,
    ply: Math.max(0, Math.floor(Number(b.ply) || 0)),
    points: log.reduce((n, e) => n + e.credit, 0),
    asked: log.length,
    log,
    finished: b.finished === true,
  });
  return NextResponse.json({ ok: true });
}

import { connection, type NextRequest, NextResponse } from "next/server";
import { validateFen } from "@/lib/chess/position";
import { bookMoves, savePracticeGame } from "@/server/practice";

/** GET ?fen=&rating=[&book=<id>|none] → what the practice opponent plays from in this position. */
export async function GET(request: NextRequest) {
  await connection();
  const valid = validateFen(request.nextUrl.searchParams.get("fen") ?? "");
  if ("error" in valid) return NextResponse.json({ error: valid.error }, { status: 400 });
  const rating = Number(request.nextUrl.searchParams.get("rating")) || undefined;
  const book = request.nextUrl.searchParams.get("book");
  return NextResponse.json(await bookMoves(valid.fen, rating, book === null ? undefined : book === "none" ? null : book.slice(0, 40)));
}

/** { startFen, moves, you, result, opponentRating, termination } saves a finished game for review. */
export async function POST(request: NextRequest) {
  const b = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const valid = validateFen(typeof b?.startFen === "string" ? b.startFen : "");
  if (!b || "error" in valid || !Array.isArray(b.moves) || (b.you !== "white" && b.you !== "black")) {
    return NextResponse.json({ error: "Bad request" }, { status: 400 });
  }
  try {
    const id = await savePracticeGame({
      startFen: valid.fen,
      moves: b.moves.filter((m): m is string => typeof m === "string").slice(0, 600),
      you: b.you,
      result: String(b.result),
      opponentRating: Math.max(400, Math.min(3000, Math.round(Number(b.opponentRating) || 1200))),
      termination: String(b.termination ?? "Normal").slice(0, 40),
    });
    return NextResponse.json({ id });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}

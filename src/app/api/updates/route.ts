import { connection, type NextRequest, NextResponse } from "next/server";
import { checkAllUpdates } from "@/server/updates";

/** GET /api/updates[?force=1] — Checks Bastion, Stockfish, Lumbra's Gigabase, Maia-3, and Lichess puzzles for newer releases. */
export async function GET(request: NextRequest) {
  await connection();
  try {
    const force = request.nextUrl.searchParams.get("force") === "1";
    return NextResponse.json(await checkAllUpdates({ force }));
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}

import { connection, type NextRequest, NextResponse } from "next/server";
import { validateFen } from "@/lib/chess/position";
import { ImportError, USERNAME } from "@/server/import/types";
import { scoutFromDatabase, withYourAngle } from "@/server/opponent";
import { myGamesAt, scoutOpponent } from "@/server/prep";

/**
 * GET ?fen=...                      → what's been played from this position in your games
 * GET ?site=lichess|chesscom&user=  → a scouting report on an opponent, with how their lines meet your repertoire
 * GET ?player=Name                  → the same for a player in your reference databases
 */
export async function GET(request: NextRequest) {
  await connection();
  const q = request.nextUrl.searchParams;
  const player = q.get("player");
  if (player !== null) {
    const name = player.trim().slice(0, 80);
    if (!name) return NextResponse.json({ error: "Enter a player's name." }, { status: 400 });
    const r = await scoutFromDatabase(name).catch(() => null);
    if (!r) return NextResponse.json({ error: `No games by ${name} in your reference databases. Check the spelling on the Players page.` }, { status: 404 });
    return NextResponse.json(await withYourAngle(r));
  }
  const user = q.get("user");
  if (user !== null) {
    const site = q.get("site") === "chesscom" ? "chesscom" : "lichess";
    if (!USERNAME.test(user)) return NextResponse.json({ error: "That doesn't look like a username." }, { status: 400 });
    try {
      return NextResponse.json(await withYourAngle(await scoutOpponent(site, user)));
    } catch (e) {
      if (e instanceof ImportError) return NextResponse.json({ error: e.message }, { status: e.status });
      return NextResponse.json({ error: "Couldn't fetch that player's games. Try again." }, { status: 500 });
    }
  }
  const fen = q.get("fen") ?? "";
  const valid = validateFen(fen);
  if ("error" in valid) return NextResponse.json({ error: valid.error }, { status: 400 });
  return NextResponse.json(await myGamesAt(valid.fen));
}

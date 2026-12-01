import { connection, type NextRequest, NextResponse } from "next/server";
import { exportBackup, exportGamesPgn, exportRepertoirePgn, importRepertoirePgn, restoreBackup } from "@/server/backup";
import { fromAnotherSite } from "@/server/same-origin";
import { startAgain, startedAgainAt } from "@/server/start-again";

const stamp = () => new Date().toISOString().slice(0, 10);

/**
 * GET ?what=backup → a JSON backup file. ?what=games → all games as PGN.
 * ?what=repertoire&side=white|black → that repertoire as PGN.
 */
export async function GET(request: NextRequest) {
  await connection();
  const what = request.nextUrl.searchParams.get("what");
  // ?what=started: when the app was last started again (0 if never), for a browser to compare with what it remembers.
  if (what === "started") return NextResponse.json({ at: await startedAgainAt() });
  if (what === "games") {
    return new NextResponse(await exportGamesPgn(), {
      headers: { "content-type": "application/x-chess-pgn", "content-disposition": `attachment; filename="bastion-games-${stamp()}.pgn"` },
    });
  }
  if (what === "repertoire") {
    const side = request.nextUrl.searchParams.get("side") === "black" ? "black" : "white";
    return new NextResponse(await exportRepertoirePgn(side), {
      headers: { "content-type": "application/x-chess-pgn", "content-disposition": `attachment; filename="bastion-repertoire-${side}-${stamp()}.pgn"` },
    });
  }
  return new NextResponse(JSON.stringify(await exportBackup()), {
    headers: { "content-type": "application/json", "content-disposition": `attachment; filename="bastion-backup-${stamp()}.json"` },
  });
}

/**
 * { restore: <backup> } replaces your data; { repertoirePgn, side } adds lines to a repertoire;
 * { startAgain: "keep-games" | "everything", sure: true } puts the app back as first installed, after saving a copy of the database.
 */
export async function POST(request: NextRequest) {
  const b = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!b) return NextResponse.json({ error: "That file couldn't be read." }, { status: 400 });
  if (b.startAgain !== undefined) {
    // Only from the app's own Settings page, and only with both answers given.
    if (fromAnotherSite(request)) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
    if ((b.startAgain !== "keep-games" && b.startAgain !== "everything") || b.sure !== true) return NextResponse.json({ error: "Bad request" }, { status: 400 });
    try {
      return NextResponse.json(await startAgain({ games: b.startAgain === "everything", caches: b.caches === true }));
    } catch (e) {
      console.error("Start again failed", e);
      return NextResponse.json({ error: "It couldn't be done, and nothing has changed. Is another program using the database?" }, { status: 500 });
    }
  }
  try {
    if (b.restore) return NextResponse.json(await restoreBackup(b.restore));
    if (typeof b.repertoirePgn === "string" && (b.side === "white" || b.side === "black")) {
      return NextResponse.json(await importRepertoirePgn(b.side, b.repertoirePgn.slice(0, 2_000_000)));
    }
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
  return NextResponse.json({ error: "Nothing to do" }, { status: 400 });
}

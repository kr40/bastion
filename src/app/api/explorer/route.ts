import { connection, type NextRequest, NextResponse } from "next/server";
import { validateFen } from "@/lib/chess/position";
import { bandsFor, explore, masterGamePgn } from "@/server/openings/explorer";
import { playerRating } from "@/server/profile";
import { clubLevel } from "@/server/refdb";

/**
 * GET ?db=masters|lichess&fen=...  → explorer statistics (lichess = players at your level)
 * GET ?db=club&fen=...              → the same shape from your reference databases, club-level games only
 * GET ?game=<id>                   → a master game's PGN
 */
export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams;
  const game = q.get("game");
  if (game) {
    const pgn = await masterGamePgn(game);
    return pgn ? new NextResponse(pgn, { headers: { "content-type": "application/x-chess-pgn" } }) : NextResponse.json({ error: "Game not found" }, { status: 404 });
  }
  const fen = q.get("fen") ?? "";
  const valid = validateFen(fen);
  if ("error" in valid) return NextResponse.json({ ok: false, reason: "unavailable", message: valid.error }, { status: 400 });
  // Club level: games from your own reference databases where the players average under 1500 (1700 if too few).
  if (q.get("db") === "club") {
    await connection();
    const r = await clubLevel(valid.fen);
    if (r.databases === 0) return NextResponse.json({ ok: false, reason: "unavailable", message: "Add a reference database first: club-level games come from your own databases." });
    const sum = (k: "white" | "draws" | "black") => r.moves.reduce((n, m) => n + m[k], 0);
    return NextResponse.json({
      ok: true,
      cached: false,
      band: r.band,
      exact: r.exact,
      ms: r.ms,
      data: {
        white: sum("white"),
        draws: sum("draws"),
        black: sum("black"),
        moves: r.moves.map((m) => ({ uci: m.uci, san: m.san, white: m.white, draws: m.draws, black: m.black, averageRating: m.avgElo ?? undefined })),
        topGames: [],
        opening: null,
      },
    });
  }
  const which = q.get("db") === "lichess" ? "lichess" : "masters";

  let ratings: number[] | undefined;
  if (which === "lichess") {
    ratings = bandsFor(Number(q.get("rating")) || (await playerRating()));
  }
  const result = await explore(which, valid.fen, { ratings });
  return NextResponse.json(ratings ? { ...result, ratings } : result);
}

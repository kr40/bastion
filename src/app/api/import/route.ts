import { type NextRequest, NextResponse } from "next/server";
import { startQueue } from "@/server/analysis/queue";
import { getAccounts, saveGames, setAccounts } from "@/server/games";
import { fetchChesscomGames } from "@/server/import/chesscom";
import { fetchLichessGames } from "@/server/import/lichess";
import { gamesFromPgnText } from "@/server/import/pgn";
import { ImportError, USERNAME } from "@/server/import/types";

/**
 * Imports games and starts background analysis.
 * Body: { source: "lichess" | "chesscom", username, max? } or { source: "pgn", pgn }.
 * { source: "chesscom", username, all: true } brings in every game the account has (PLAN-4 phase 32):
 * they count as seen, and bullet games are stored but not analysed until asked.
 */
export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return NextResponse.json({ error: "Missing request body." }, { status: 400 });
  const max = Math.min(300, Math.max(1, Number(body.max) || 50));

  try {
    let list;
    if (body.source === "pgn") {
      if (typeof body.pgn !== "string" || !body.pgn.trim()) throw new ImportError("Paste some PGN first.");
      const accounts = await getAccounts();
      // Recognise which side you were if the PGN uses one of your usernames.
      const name = [accounts.lichess, accounts.chesscom].find((n) => n && body.pgn && (body.pgn as string).includes(`"${n}"`));
      list = gamesFromPgnText(body.pgn, name);
    } else if (body.source === "lichess" || body.source === "chesscom") {
      const username = typeof body.username === "string" ? body.username.trim() : "";
      if (!USERNAME.test(username)) throw new ImportError("Enter a username: letters, numbers, - and _ only.");
      list = body.source === "lichess" ? await fetchLichessGames(username, max) : await fetchChesscomGames(username, max, { all: body.all === true });
      if (list.length === 0) throw new ImportError(`No standard games found for ${username} yet.`, 404);
      const accounts = await getAccounts();
      await setAccounts({ ...accounts, [body.source]: username });
    } else {
      throw new ImportError("Unknown source.");
    }

    const history = body.source === "chesscom" && body.all === true;
    const result = await saveGames(list, history ? { seen: true, skipAnalysis: (g) => /^bullet/i.test(g.timeControl ?? "") } : {});
    startQueue();
    return NextResponse.json({ ...result, found: list.length });
  } catch (e) {
    if (e instanceof ImportError) return NextResponse.json({ error: e.message }, { status: e.status });
    console.error(e);
    return NextResponse.json({ error: "Something went wrong while importing. Try again." }, { status: 500 });
  }
}

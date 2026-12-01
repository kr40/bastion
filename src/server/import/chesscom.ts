import "server-only";
import { tidyOpeningName } from "@/lib/games/opening-name";
import { politeFetch } from "./http";
import { fromPgn, terminationLabel } from "./normalize";
import { type ImportedGame, ImportError, timeControlLabel, USERNAME } from "./types";

interface ChesscomPlayer {
  username: string;
  rating: number;
  result: string;
}

interface ChesscomGame {
  url: string;
  uuid?: string;
  pgn?: string;
  time_control: string;
  time_class: string;
  end_time: number;
  rules: string;
  white: ChesscomPlayer;
  black: ChesscomPlayer;
}

/** Opening name from the ECOUrl header, e.g. ".../openings/Italian-Game-Two-Knights-Defense" */
function openingFromPgn(pgn: string): { name: string | null; eco: string | null } {
  const eco = pgn.match(/\[ECO "([A-E]\d\d)"\]/)?.[1] ?? null;
  const url = pgn.match(/\[ECOUrl "[^"]*\/openings\/([^"]+)"\]/)?.[1];
  const name = url ? decodeURIComponent(url).replace(/-/g, " ").replace(/\s+\d+\..*$/, "").trim() : null;
  return { name: tidyOpeningName(name), eco };
}

function timeControl(g: ChesscomGame): string | null {
  if (g.time_class === "daily") return "Daily";
  const [base, inc] = g.time_control.split("+").map(Number);
  return timeControlLabel(g.time_class, Number.isFinite(base) ? base : undefined, inc || 0);
}

function result(g: ChesscomGame): string {
  if (g.white.result === "win") return "1-0";
  if (g.black.result === "win") return "0-1";
  return "1/2-1/2";
}

/**
 * Games from Chess.com's public monthly archives, newest first: the newest
 * `max` from the last two years, or with `all` every game the account has
 * (PLAN-4 phase 32), month by month, one request at a time.
 */
export async function fetchChesscomGames(username: string, max = 20, opts: { all?: boolean; onMonth?: (done: number, total: number, games: number) => void } = {}): Promise<ImportedGame[]> {
  if (!USERNAME.test(username)) throw new ImportError("That doesn't look like a Chess.com username.");
  const user = username.toLowerCase();
  const res = await politeFetch(
    `https://api.chess.com/pub/player/${encodeURIComponent(user)}/games/archives`,
    "application/json",
    "Chess.com",
  );
  if (res.status === 404) throw new ImportError(`Chess.com has no player called "${username}".`, 404);
  if (!res.ok) throw new ImportError(`Chess.com answered with an error (${res.status}). Try again later.`, 502);
  const archives = ((await res.json()) as { archives?: string[] }).archives ?? [];

  const games: ImportedGame[] = [];
  // Newest month first; stop once we have enough. Requests are made one at a time.
  const months = opts.all ? [...archives].reverse() : [...archives].reverse().slice(0, 24);
  let monthsDone = 0;
  for (const url of months) {
    opts.onMonth?.(monthsDone++, months.length, games.length);
    if (!url.startsWith("https://api.chess.com/")) continue;
    const monthRes = await politeFetch(url, "application/json", "Chess.com");
    if (!monthRes.ok) continue;
    const month = ((await monthRes.json()) as { games?: ChesscomGame[] }).games ?? [];
    for (const g of [...month].reverse()) {
      if (g.rules !== "chess" || !g.pgn) continue;
      const opening = openingFromPgn(g.pgn);
      const loser = g.white.result === "win" ? g.black.result : g.white.result;
      const game = fromPgn(
        g.pgn,
        {
          source: "chesscom",
          sourceId: g.uuid ?? g.url,
          sourceUrl: g.url,
          white: g.white.username,
          black: g.black.username,
          whiteRating: g.white.rating,
          blackRating: g.black.rating,
          result: result(g),
          timeControl: timeControl(g),
          openingName: opening.name,
          eco: opening.eco,
          bookPlies: null,
          termination: terminationLabel(loser),
          playedAt: new Date(g.end_time * 1000),
        },
        username,
      );
      if (game) games.push(game);
      if (!opts.all && games.length >= max) return games;
    }
  }
  return games;
}

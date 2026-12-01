import "server-only";
import { politeFetch } from "./http";
import { fromPgn, terminationLabel } from "./normalize";
import { type ImportedGame, ImportError, timeControlLabel, USERNAME } from "./types";

interface LichessGame {
  id: string;
  variant: string;
  speed: string;
  createdAt: number;
  status: string;
  winner?: "white" | "black";
  players: {
    white: { user?: { name: string }; rating?: number; aiLevel?: number };
    black: { user?: { name: string }; rating?: number; aiLevel?: number };
  };
  opening?: { eco: string; name: string; ply: number };
  clock?: { initial: number; increment: number };
  pgn?: string;
}

const playerName = (p: LichessGame["players"]["white"]) =>
  p.user?.name ?? (p.aiLevel ? `Stockfish level ${p.aiLevel}` : "Anonymous");

/** Exports a user's most recent standard games (public API, no token needed). */
export async function fetchLichessGames(username: string, max = 20): Promise<ImportedGame[]> {
  if (!USERNAME.test(username)) throw new ImportError("That doesn't look like a Lichess username.");
  const params = new URLSearchParams({
    max: String(max),
    pgnInJson: "true",
    opening: "true",
    clocks: "false",
    evals: "false",
    perfType: "ultraBullet,bullet,blitz,rapid,classical,correspondence",
  });
  const res = await politeFetch(
    `https://lichess.org/api/games/user/${encodeURIComponent(username)}?${params}`,
    "application/x-ndjson",
    "Lichess",
  );
  if (res.status === 404) throw new ImportError(`Lichess has no player called "${username}".`, 404);
  if (!res.ok) throw new ImportError(`Lichess answered with an error (${res.status}). Try again later.`, 502);

  const text = await res.text();
  const games: ImportedGame[] = [];
  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    let g: LichessGame;
    try {
      g = JSON.parse(line) as LichessGame;
    } catch {
      continue;
    }
    if (g.variant !== "standard" && g.variant !== "fromPosition") continue;
    if (!g.pgn) continue;
    const result = g.winner === "white" ? "1-0" : g.winner === "black" ? "0-1" : g.status === "draw" || g.status === "stalemate" ? "1/2-1/2" : "*";
    const game = fromPgn(
      g.pgn,
      {
        source: "lichess",
        sourceId: g.id,
        sourceUrl: `https://lichess.org/${g.id}`,
        white: playerName(g.players.white),
        black: playerName(g.players.black),
        whiteRating: g.players.white.rating ?? null,
        blackRating: g.players.black.rating ?? null,
        result,
        timeControl: timeControlLabel(g.speed, g.clock?.initial, g.clock?.increment),
        openingName: g.opening?.name ?? null,
        eco: g.opening?.eco ?? null,
        bookPlies: g.opening?.ply ?? null,
        termination: terminationLabel(g.status),
        playedAt: new Date(g.createdAt),
      },
      username,
    );
    if (game) games.push(game);
    if (games.length >= max) break;
  }
  return games;
}

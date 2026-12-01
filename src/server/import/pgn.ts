import { createHash } from "node:crypto";
import { parsePgn, makePgn } from "chessops/pgn";
import { fromPgn, terminationLabel } from "./normalize";
import { type ImportedGame, ImportError } from "./types";

/** Games pasted or uploaded as PGN text. Several games in one paste are fine. */
export function gamesFromPgnText(text: string, username?: string): ImportedGame[] {
  if (text.length > 2_000_000) throw new ImportError("That PGN is too large. Paste up to about 500 games at a time.");
  const parsed = parsePgn(text);
  if (parsed.length === 0) throw new ImportError("No games found in that text.");

  const games: ImportedGame[] = [];
  for (const g of parsed.slice(0, 500)) {
    const pgn = makePgn(g);
    const h = (k: string) => g.headers.get(k) ?? null;
    const rating = (k: string) => {
      const n = Number(h(k));
      return Number.isFinite(n) && n > 0 ? n : null;
    };
    const date = h("UTCDate") ?? h("Date");
    const time = h("UTCTime") ?? "12:00:00";
    const playedAt = date && /^\d{4}\.\d{2}\.\d{2}$/.test(date) ? new Date(`${date.replace(/\./g, "-")}T${time}Z`) : null;
    const game = fromPgn(
      pgn,
      {
        source: "pgn",
        // Same text pasted twice should not create two games.
        sourceId: createHash("sha256").update(pgn).digest("hex").slice(0, 24),
        sourceUrl: h("Site")?.startsWith("http") ? h("Site") : null,
        whiteRating: rating("WhiteElo"),
        blackRating: rating("BlackElo"),
        timeControl: h("TimeControl"),
        openingName: h("Opening"),
        eco: h("ECO"),
        bookPlies: null,
        termination: terminationLabel(h("Termination")?.toLowerCase()) ?? h("Termination"),
        playedAt: playedAt && !Number.isNaN(playedAt.getTime()) ? playedAt : null,
      },
      username,
    );
    if (game) games.push(game);
  }
  if (games.length === 0) throw new ImportError("None of those games could be read. Check that the moves are legal standard chess.");
  return games;
}

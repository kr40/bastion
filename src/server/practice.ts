import "server-only";
import { START_FEN, playUci, uciToSan } from "@/lib/chess/position";
import type { Color } from "@/lib/chess/types";
import { startQueue } from "./analysis/queue";
import { bookById, bookMovesAt, getBookSettings } from "./books";
import { gameId, saveGames } from "./games";
import { gamesFromPgnText } from "./import/pgn";
import { bandsFor, explore, getLichessToken } from "./openings/explorer";
import { opponentsAt } from "./prep";
import { playerRating } from "./profile";

export interface BookMoves {
  /** Where the numbers come from: your opening book, your own opponents, players near your rating, or masters when there's no Lichess token. */
  source: "opening book" | "your games" | "your level" | "masters";
  total: number;
  moves: { uci: string; san: string; games: number }[];
}

/** What people actually play here, for the practice opponent's opening moves (PLAN.md 6.3). */
export async function bookMoves(fen: string, rating?: number, bookChoice?: string | null): Promise<BookMoves | null> {
  // A Polyglot book decides while it has moves: the one picked for this game, or the one ticked in Settings.
  // `null` means "no book": play what real opponents play.
  const chosen = bookChoice === undefined ? (await getBookSettings()).practice : bookChoice;
  const book = chosen ? await bookById(chosen) : null;
  if (book) {
    try {
      const moves = bookMovesAt(book.path, fen);
      if (moves.length) return { source: "opening book", total: moves.reduce((n, m) => n + m.weight, 0), moves: moves.map((m) => ({ uci: m.uci, san: m.san, games: m.weight })) };
    } catch {
      // A book that can't be read (moved or deleted) is skipped.
    }
  }
  // First choice: what your real opponents have played against you here, when there are a few games to go on.
  const mine = await opponentsAt(fen);
  if (mine.total >= 3) {
    return { source: "your games", total: mine.total, moves: mine.moves.map((m) => ({ uci: m.uci, san: m.san, games: m.games })) };
  }
  const r = rating ?? (await playerRating());
  const token = await getLichessToken();
  const res = token ? await explore("lichess", fen, { ratings: bandsFor(r) }) : await explore("masters", fen);
  if (!res.ok) return null;
  const moves = res.data.moves.map((m) => ({ uci: m.uci, san: m.san, games: m.white + m.draws + m.black }));
  return { source: token ? "your level" : "masters", total: moves.reduce((n, m) => n + m.games, 0), moves };
}

const pgnDate = (d: Date) =>
  `${d.getUTCFullYear()}.${String(d.getUTCMonth() + 1).padStart(2, "0")}.${String(d.getUTCDate()).padStart(2, "0")}`;

/** Saves a finished practice game to My Games and queues it for review. Returns its id. */
export async function savePracticeGame(g: { startFen: string; moves: string[]; you: Color; result: string; opponentRating: number; termination: string }) {
  if (g.moves.length === 0) throw new Error("Play at least one move first.");
  if (!["1-0", "0-1", "1/2-1/2"].includes(g.result)) throw new Error("Bad result");
  const sans: string[] = [];
  let fen = g.startFen;
  for (const u of g.moves) {
    const san = uciToSan(fen, u);
    const next = playUci(fen, u);
    if (!san || !next) throw new Error("Illegal move in game");
    sans.push(san);
    fen = next;
  }
  const now = new Date();
  const black = g.startFen.split(" ")[1] === "b";
  const moveNo = Number(g.startFen.split(" ")[5] ?? 1);
  const body = sans
    .map((s, i) => {
      const ply = i + (black ? 1 : 0);
      const n = moveNo + Math.floor(ply / 2);
      if (ply % 2 === 0) return `${n}. ${s}`;
      return i === 0 ? `${n}... ${s}` : s;
    })
    .join(" ");
  const opponent = `Practice opponent (${g.opponentRating})`;
  const headers = [
    `[Event "Practice game"]`,
    `[Site "Bastion"]`,
    `[Date "${pgnDate(now)}"]`,
    `[UTCDate "${pgnDate(now)}"]`,
    `[UTCTime "${now.toISOString().slice(11, 19)}"]`,
    `[White "${g.you === "white" ? "You" : opponent}"]`,
    `[Black "${g.you === "black" ? "You" : opponent}"]`,
    `[${g.you === "white" ? "BlackElo" : "WhiteElo"} "${g.opponentRating}"]`,
    `[Result "${g.result}"]`,
    `[Termination "${g.termination}"]`,
    ...(g.startFen !== START_FEN ? [`[SetUp "1"]`, `[FEN "${g.startFen}"]`] : []),
  ];
  const [parsed] = gamesFromPgnText(`${headers.join("\n")}\n\n${body} ${g.result}\n`, "You");
  const game = { ...parsed, source: "practice" as const, termination: g.termination };
  await saveGames([game]);
  startQueue();
  return gameId(game);
}

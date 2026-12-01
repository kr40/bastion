import type { Color } from "@/lib/chess/types";
import { formatScore } from "@/lib/engine/uci";
import { clocksOf, timeControlOf } from "@/lib/games/clock";

/**
 * A game on the analysis board (PLAN-8, step 2): who played it, how it ended and what the clocks
 * said, apart from the tree of moves the board works on. With one of these the board shows a game
 * the way a game screen does: the players round the board, the clock at the move shown, the result
 * over the last position, the facts under the title. Without one it is a board for a position.
 */
export interface GameOnBoard {
  players: Record<Color, { name: string; rating: number | null; title: string | null }>;
  /** "1-0", "0-1", "1/2-1/2" or "*". */
  result: string;
  /** How it ended, in words, when that is known ("by resignation"). */
  how: string | null;
  /** Seconds on the clock after each move of the game, when the game has them. */
  clocks: number[] | null;
  increment: number;
  /** The side that was the owner's, in a game of his own. */
  you: Color | null;
  site: "chesscom" | "lichess" | null;
  /** The event with its year, for a game that is not his. */
  event: string | null;
  /** "Friday", "20 Nov": when a game of his own was played. */
  day: string | null;
  timeControl: string | null;
  /** The game's own moves: the board shows a move of the game while the line on it starts the same way. */
  ucis: string[];
}

const known = (v: string | null | undefined) => (v && v !== "?" && v !== "-" ? v : null);
const rating = (v: unknown) => (Number(v) > 0 ? Number(v) : null);

/** A game read from a PGN's headers (a database game, a master game, a broadcast's): `pgn` is its text when there is one, for the clocks. */
export function gameFromHeaders(h: Record<string, string>, ucis: string[], pgn?: string): GameOnBoard | null {
  if (!known(h.White) && !known(h.Black)) return null;
  const year = known(h.Date)?.slice(0, 4) ?? null;
  const event = known(h.BroadcastName) ?? known(h.Event);
  return {
    players: {
      white: { name: known(h.White) ?? "White", rating: rating(h.WhiteElo), title: known(h.WhiteTitle) },
      black: { name: known(h.Black) ?? "Black", rating: rating(h.BlackElo), title: known(h.BlackTitle) },
    },
    result: h.Result ?? "*",
    how: null,
    clocks: pgn ? clocksOf(pgn, ucis.length) : null,
    increment: pgn ? (timeControlOf(pgn)?.inc ?? 0) : 0,
    you: null,
    site: null,
    event: [event, year && !event?.includes(year) ? year : null].filter(Boolean).join(", ") || null,
    day: null,
    timeControl: known(h.TimeControl),
    ucis,
  };
}

/** What the app's server says about a stored game (GET /api/games?id=). */
export interface StoredGameInfo {
  white: string;
  black: string;
  whiteRating?: number | null;
  blackRating?: number | null;
  result: string;
  moves: string[];
  playerColor?: Color | null;
  source?: string | null;
  timeControl?: string | null;
  termination?: string | null;
  clocks?: number[] | null;
  increment?: number;
  day?: string | null;
  event?: string | null;
}

/** A stored game: one of the owner's own, or one kept for its review. */
export function gameFromStored(g: StoredGameInfo): GameOnBoard {
  return {
    players: { white: { name: g.white, rating: rating(g.whiteRating), title: null }, black: { name: g.black, rating: rating(g.blackRating), title: null } },
    result: g.result,
    how: g.termination ?? null,
    clocks: g.clocks && g.clocks.length === g.moves.length ? g.clocks : null,
    increment: g.increment ?? 0,
    you: g.playerColor ?? null,
    site: g.source === "chesscom" || g.source === "lichess" ? g.source : null,
    event: g.event ?? null,
    day: g.day ?? null,
    timeControl: g.timeControl ?? null,
    ucis: g.moves,
  };
}

/**
 * How many moves of the game have been played in the line on the board, or null when the line has
 * left the game (a side line, or moves of the owner's own). `line` is the moves from the start to
 * the position shown.
 */
export function movesIntoGame(game: GameOnBoard | null, line: string[]): number | null {
  if (!game || line.length > game.ucis.length) return null;
  for (let i = 0; i < line.length; i++) if (line[i] !== game.ucis[i]) return null;
  return line.length;
}

/** A side's clock at the position shown, in seconds: what it had after its last move up to here. `whiteFirst` is false for a game that starts with Black to move. */
export function clockAt(game: GameOnBoard | null, played: number | null, side: Color, whiteFirst = true): number | null {
  if (!game?.clocks || played === null) return null;
  for (let i = played - 1; i >= 0; i--) if ((i % 2 === 0) === (whiteFirst ? side === "white" : side === "black")) return game.clocks[i] ?? null;
  return null;
}

/** White's winning chances (0 to 100) as the engine's score in pawns ("+1.3", "\u22120.4"), the way a review writes it. */
export function pawnsFromWin(whiteWin: number): string {
  const w = Math.min(99.9, Math.max(0.1, whiteWin));
  return formatScore({ cp: Math.round(-Math.log(100 / w - 1) / 0.00368208), mate: null });
}

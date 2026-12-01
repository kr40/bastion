import { readPgn } from "@/lib/chess/pgn";
import type { Color } from "@/lib/chess/types";
import type { ImportedGame } from "./types";

/**
 * Validates a PGN and fills the parts every source shares. Returns null for
 * games we can't use (variants, illegal moves, no moves).
 */
export function fromPgn(
  pgn: string,
  base: Omit<ImportedGame, "pgn" | "startFen" | "moves" | "white" | "black" | "result" | "playerColor"> & {
    white?: string;
    black?: string;
    result?: string;
  },
  username?: string,
): ImportedGame | null {
  const parsed = readPgn(pgn);
  if ("error" in parsed || parsed.moves.length === 0) return null;
  const variant = parsed.headers.Variant;
  if (variant && !/^(standard|chess)$/i.test(variant)) return null;

  const white = base.white ?? parsed.headers.White ?? "White";
  const black = base.black ?? parsed.headers.Black ?? "Black";
  let playerColor: Color | null = null;
  if (username) {
    const u = username.toLowerCase();
    if (white.toLowerCase() === u) playerColor = "white";
    else if (black.toLowerCase() === u) playerColor = "black";
  }
  return {
    ...base,
    white,
    black,
    result: base.result ?? parsed.headers.Result ?? "*",
    playerColor,
    pgn,
    startFen: parsed.startFen,
    moves: parsed.moves.map((m) => m.uci),
  };
}

const TERMINATIONS: Record<string, string> = {
  mate: "Checkmate",
  checkmated: "Checkmate",
  resign: "Resignation",
  resigned: "Resignation",
  outoftime: "Time ran out",
  timeout: "Time ran out",
  stalemate: "Stalemate",
  draw: "Draw agreed",
  agreed: "Draw agreed",
  repetition: "Draw by repetition",
  insufficient: "Draw, not enough material",
  timevsinsufficient: "Draw, time ran out with too little material to win",
  "50move": "Draw by the 50-move rule",
  abandoned: "Game abandoned",
  aborted: "Game aborted",
  noStart: "Game never started",
};

export function terminationLabel(code: string | undefined | null): string | null {
  if (!code) return null;
  return TERMINATIONS[code] ?? null;
}

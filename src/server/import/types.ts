import type { Color } from "@/lib/chess/types";

/** A game from any source, validated and ready to store. */
export interface ImportedGame {
  source: "lichess" | "chesscom" | "pgn" | "practice";
  sourceId: string | null;
  sourceUrl: string | null;
  white: string;
  black: string;
  whiteRating: number | null;
  blackRating: number | null;
  result: string;
  playerColor: Color | null;
  timeControl: string | null;
  openingName: string | null;
  eco: string | null;
  bookPlies: number | null;
  termination: string | null;
  pgn: string;
  startFen: string;
  moves: string[];
  playedAt: Date | null;
}

export class ImportError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}

export const USERNAME = /^[A-Za-z0-9][A-Za-z0-9_-]{1,29}$/;

/** "Rapid 10+0" from a speed name and a base/increment in seconds. */
export function timeControlLabel(kind: string | null, baseSeconds?: number, increment?: number): string | null {
  const name = kind ? kind[0].toUpperCase() + kind.slice(1) : null;
  if (baseSeconds === undefined) return name;
  const base = baseSeconds % 60 === 0 ? `${baseSeconds / 60}` : `${Math.round((baseSeconds / 60) * 10) / 10}`;
  return `${name ? `${name} ` : ""}${base}+${increment ?? 0}`;
}

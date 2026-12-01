import "server-only";
import names from "@/data/openings/names.json";
import { gamePositions, positionKey } from "@/lib/chess/position";

type Entry = { e: string; n: string; p: number };
const BY_POSITION = names as Record<string, Entry>;

/** The opening name for a position, if it's a named one. */
export function openingAt(fen: string): { eco: string; name: string } | null {
  const e = BY_POSITION[positionKey(fen)];
  return e ? { eco: e.e, name: e.n } : null;
}

/**
 * The deepest named position along a game: its name, and how many plies of
 * the game were known opening theory (used for "book" moves).
 */
export function openingOfLine(startFen: string, moves: string[]): { eco: string; name: string; plies: number } | null {
  const fens = gamePositions(startFen, moves.slice(0, 40));
  let found: { eco: string; name: string; plies: number } | null = null;
  fens.forEach((fen, i) => {
    const o = openingAt(fen);
    if (o) found = { ...o, plies: i };
  });
  return found;
}

import "server-only";
import { OPENINGS } from "@/data/openings";
import { START_FEN, positionKey, replaySan } from "@/lib/chess/position";

// Each lesson's opening moves as positions: an opening is matched by where it is on the board, not by a similar name.
const PATHS = OPENINGS.filter((o) => o.category !== "trap").map((o) => {
  const keys = replaySan(START_FEN, o.tabiya).map((p) => positionKey(p.fen));
  return { slug: o.slug, name: o.name, end: keys.at(-1)!, length: keys.length };
});

const norm = (x: string) => x.toLowerCase().replace(/[^a-z ]/g, "").replace(/\s+/g, " ").trim();

/**
 * The library's lesson on an opening, for linking its name wherever it is shown (a game's heading, the
 * analysis board): the lesson whose own position the game passes through (the longest such, so the
 * Vienna Gambit wins over the Vienna Game), or failing that the lesson of the same name. Null when the
 * library has none.
 */
export function lessonLink(name: string | null, sans: string[]): { slug: string; name: string } | null {
  let keys: string[] = [];
  try {
    keys = replaySan(START_FEN, sans.slice(0, 40)).map((p) => positionKey(p.fen));
  } catch {
    // Moves that don't replay from the usual start: go by the name alone.
  }
  const seen = new Set(keys);
  // From the third half-move on, so 1.e4 alone doesn't match every e4 opening.
  const byBoard = PATHS.filter((l) => l.length >= 3 && seen.has(l.end)).sort((a, b) => b.length - a.length)[0];
  if (byBoard) return { slug: byBoard.slug, name: byBoard.name };
  if (!name) return null;
  const n = norm(name.split(":")[0]);
  const byName = PATHS.find((l) => norm(l.name) === norm(name)) ?? PATHS.find((l) => norm(l.name) === n);
  return byName ? { slug: byName.slug, name: byName.name } : null;
}

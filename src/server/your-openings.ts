import "server-only";
import { isNotNull } from "drizzle-orm";
import { db } from "@/db/client";
import { games } from "@/db/schema";
import { START_FEN, gamePositions, positionKey } from "@/lib/chess/position";
import type { Color } from "@/lib/chess/types";
import { openingAt } from "./openings/names";

export interface YourOpening {
  /** The opening's family name, as the games list names it ("Vienna Game"). */
  name: string;
  as: Color;
  /** Your games in it. */
  yours: number;
  /** The position your games in it reach most often after `ply` half-moves. */
  fen: string;
}

/**
 * The openings you play most, by family and colour, each with the position
 * your games most often reach after a few moves: used to look up what strong
 * players do from the same place (endings in phase 24, master games in 26).
 */
export async function yourTopOpenings(limit = 4, ply = 8): Promise<YourOpening[]> {
  const rows = await db
    .select({ startFen: games.startFen, moves: games.moves, you: games.playerColor })
    .from(games)
    .where(isNotNull(games.playerColor));
  const by = new Map<string, { name: string; as: Color; yours: number; at: Map<string, { fen: string; n: number }> }>();
  for (const g of rows) {
    if (g.startFen !== START_FEN || g.moves.length < ply || !g.you) continue;
    // The name: the deepest named position in the first moves.
    const fens = gamePositions(START_FEN, g.moves.slice(0, Math.max(ply, 16)));
    let name: string | undefined;
    for (const f of fens) name = openingAt(f)?.name.split(":")[0] ?? name;
    if (!name) continue;
    const key = `${g.you}|${name}`;
    const e = by.get(key) ?? { name, as: g.you as Color, yours: 0, at: new Map() };
    e.yours++;
    const k = positionKey(fens[ply]);
    const p = e.at.get(k) ?? { fen: fens[ply], n: 0 };
    p.n++;
    e.at.set(k, p);
    by.set(key, e);
  }
  return [...by.values()]
    .sort((a, b) => b.yours - a.yours)
    .slice(0, limit)
    .map((o) => ({ name: o.name, as: o.as, yours: o.yours, fen: [...o.at.values()].sort((a, b) => b.n - a.n)[0].fen }));
}

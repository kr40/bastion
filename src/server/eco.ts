import "server-only";
import names from "@/data/openings/names.json";
import { ecoCounts } from "./refdb";

type Entry = { e: string; n: string; p: number };

export interface EcoRow {
  eco: string;
  /** The most general named opening with this code. */
  name: string | null;
  /** Its position, for the opening report. */
  fen: string | null;
  games: number;
}

/**
 * Codes that hold several unrelated openings: the shortest named position would name only one of them
 * (A00 would read "Grob Opening" for a game that began 1.b4), so these are named for the whole group.
 */
const MIXED: Record<string, string> = {
  A00: "Uncommon first moves",
  A05: "Réti and Zukertort Opening",
  A07: "King's Indian Attack",
  A08: "King's Indian Attack",
  A40: "Queen's Pawn: uncommon replies",
  A41: "Queen's Pawn: Old Indian and Modern setups",
  A45: "Indian Defense: Trompowsky and sidelines",
  A46: "Indian Defense: Torre and sidelines",
  A47: "Queen's Indian setups without c4",
  A48: "London and Torre against the King's Indian",
  A50: "Indian Defense",
  A57: "Benko Gambit",
  B00: "King's Pawn: Nimzowitsch, Owen and others",
  B06: "Modern Defense",
  B07: "Pirc Defense",
  C21: "Center Game and Danish Gambit",
  C25: "Vienna Game",
  C40: "King's Knight: Latvian, Elephant and others",
  C44: "Scotch Game and Ponziani",
  D00: "Queen's Pawn Game",
  E00: "Catalan and Indian setups",
  E10: "Indian Defense: Blumenfeld and others",
  E60: "King's Indian Defense",
};

let byCode: Map<string, { name: string; fen: string; plies: number }> | null = null;

function names_(): Map<string, { name: string; fen: string; plies: number }> {
  if (byCode) return byCode;
  byCode = new Map();
  for (const [key, e] of Object.entries(names as Record<string, Entry>)) {
    const have = byCode.get(e.e);
    if (!have || e.p < have.plies || (e.p === have.plies && e.n.length < have.name.length)) byCode.set(e.e, { name: e.n, fen: `${key} 0 1`, plies: e.p });
  }
  return byCode;
}

/** The opening an ECO code stands for, in words. */
export function ecoName(eco: string): string | null {
  return MIXED[eco] ?? names_().get(eco)?.name ?? null;
}

/** Every ECO code with games in your databases, A00 to E99. */
export async function ecoTable(): Promise<EcoRow[]> {
  const { ecos } = await ecoCounts();
  const n = names_();
  return ecos
    .filter((x) => /^[A-E]\d\d$/.test(x.eco))
    .map((x) => ({ eco: x.eco, name: ecoName(x.eco), fen: n.get(x.eco)?.fen ?? null, games: x.games }));
}

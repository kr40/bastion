/** Opening families as the puzzle collection names them ("Vienna_Game"), and how the names your games use map onto them. */

/** "Queens_Pawn_Game" as it reads: "Queen's Pawn Game". */
export function openingLabel(tag: string): string {
  return tag.replace(/_/g, " ").replace(/\b(King|Queen|Bishop)s\b/g, "$1's");
}

const plain = (text: string) => text.toLowerCase().replace(/['\u2019]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
/** Names your games use for an opening that the puzzles file under another family. */
const SAME_OPENING: [string, string][] = [
  ["kings pawn opening", "Kings_Pawn_Game"],
  ["queens pawn opening", "Queens_Pawn_Game"],
  ["giuoco piano", "Italian_Game"],
  ["van t kruijs opening", "Vant_Kruijs_Opening"],
  ["petrovs defense", "Russian_Game"],
];

/**
 * The puzzle family an opening's name belongs to: "Vienna Game Max Lange Defense" is the Vienna Game.
 * The longest family name the opening's name starts with wins.
 */
export function openingFamilyOf(name: string, families: string[]): string | null {
  const n = plain(name);
  for (const [alias, family] of SAME_OPENING) if ((n === alias || n.startsWith(`${alias} `)) && families.includes(family)) return family;
  let best: string | null = null;
  let length = 0;
  for (const f of families) {
    const p = plain(f);
    if ((n === p || n.startsWith(`${p} `)) && p.length > length) {
      best = f;
      length = p.length;
    }
  }
  return best;
}

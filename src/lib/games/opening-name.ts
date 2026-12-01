/**
 * Chess.com gives opening names as URL slugs ("Kings-Pawn-Opening",
 * "Caro-Kann-Defense"), so once the dashes become spaces the apostrophes and
 * real hyphens are gone. This puts back the common ones. The same list is
 * applied to already-imported games by migration 0014.
 */
export const OPENING_NAME_FIXES: [string, string][] = [
  ["Kings ", "King's "],
  ["Queens ", "Queen's "],
  ["Bishops ", "Bishop's "],
  ["Alekhines ", "Alekhine's "],
  ["Petrovs ", "Petrov's "],
  ["Birds ", "Bird's "],
  ["Owens ", "Owen's "],
  ["Anderssens ", "Anderssen's "],
  ["Caro Kann", "Caro-Kann"],
  ["Nimzo Indian", "Nimzo-Indian"],
  ["Bogo Indian", "Bogo-Indian"],
  ["Semi Slav", "Semi-Slav"],
  ["Neo Grunfeld", "Neo-Grünfeld"],
  ["Grunfeld", "Grünfeld"],
];

export function tidyOpeningName(name: string | null): string | null {
  if (!name) return name;
  let out = name;
  for (const [from, to] of OPENING_NAME_FIXES) out = out.split(from).join(to);
  return out;
}

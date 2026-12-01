import { START_FEN, playUci, sanToUci, validateFen } from "./position";

/** "e4 e5 Nf3", "1. e4 e5 2. Nf3", "1.e4 c5 2.Nf3 d6" or a FEN → a position and the moves that reach it. */
export function parsePosition(text: string): { fen: string; line: string[] } | { error: string } {
  const t = text.trim();
  if (!t) return { fen: START_FEN, line: [] };
  if (t.includes("/")) {
    const v = validateFen(t);
    return "error" in v ? { error: v.error } : { fen: v.fen, line: [] };
  }
  const sans = t
    .replace(/\d+\s*\.(\.\.)?|…/g, " ")
    .split(/\s+/)
    .filter((s) => s && !["*", "1-0", "0-1", "1/2-1/2"].includes(s));
  let fen = START_FEN;
  const line: string[] = [];
  for (const s of sans) {
    const uci = sanToUci(fen, s);
    if (!uci) return { error: `${s} isn't a legal move there.` };
    fen = playUci(fen, uci)!;
    line.push(s);
  }
  return { fen, line };
}

/**
 * The moves in a sentence of plain words ("Your opponent just played Ng4. Punish it."), so that a
 * screen can draw them as moves (PLAN-9: a move always looks like a move). A move number written in
 * front ("8.Ng4", "8…Ng4", "8...Ng4") stays with its move.
 *
 * It errs on the side of leaving words alone: a square named after "on", "to", "from" and the like is
 * a square ("the pawn on e4"), not a pawn move, and nothing is taken out of the middle of a word.
 */
export type Piece = string | { san: string; number?: string };

const SAN = /(\d+(?:\.{3}|…|\.)\s?)?((?:[KQRBN][a-h]?[1-8]?x?[a-h][1-8]|[a-h]x[a-h][1-8]|[a-h][1-8])(?:=[QRBN])?[+#]?|O-O(?:-O)?[+#]?)(?![\w-])/g;
const SQUARE_WORDS = /(\bon|\bto|\bat|from|\bof|and|\bor|\bvia|square|squares)\s$/;

export function splitMoves(text: string): Piece[] {
  const out: Piece[] = [];
  let last = 0;
  for (const m of text.matchAll(SAN)) {
    const at = m.index ?? 0;
    const san = m[2];
    const bareSquare = /^[a-h][1-8]$/.test(san) && !m[1];
    if (bareSquare && SQUARE_WORDS.test(text.slice(Math.max(0, at - 9), at).toLowerCase())) continue;
    // Not out of the middle of a word or a number ("Be3" inside a name, "1e4").
    if (at > 0 && /[\w…]/.test(text[at - 1])) continue;
    if (at > last) out.push(text.slice(last, at));
    out.push(m[1] ? { san, number: m[1].replace(/\s/g, "").replace("...", "…") } : { san });
    last = at + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

/**
 * The numbers in a sentence of plain words ("After two losses in a row you score 37% (8 games); overall
 * 72%."), so that a screen can draw them strong and leave the words round them quiet (PLAN-9: a label
 * never looks like its value). Many sentences are made as plain words on the server; this is how their
 * figures are found.
 *
 * What is not a figure and is left alone: the number of a move ("8.Ng4", "move 11" is a figure, "8…f5"
 * is not), a square ("e4"), a year after a month or "in" ("November 2026", "in 2021"), and the 3 of "3D".
 */
export type NumberPiece = string | { n: string };

const NUM = /[+−-]?\d[\d,]*(?:\.\d+)?%?/g;

export function splitNumbers(text: string): NumberPiece[] {
  const out: NumberPiece[] = [];
  let last = 0;
  for (const m of text.matchAll(NUM)) {
    const at = m.index ?? 0;
    const end = at + m[0].length;
    const before = text.slice(Math.max(0, at - 12), at);
    const after = text.slice(end, end + 3);
    // part of a word, a square or a move: "e4", "Nf3", "O-O", "B12"
    if (/[A-Za-z]$/.test(before)) continue;
    // a move number: "8.Ng4", "8…f5", "8...f5"
    if (/^(\.|…)[A-Za-z.…]/.test(after) || /^\.\.\./.test(after)) continue;
    // a letter straight after: "3D", "10x"
    if (/^[A-Za-z]/.test(after)) continue;
    // a year named as one: "November 2026", "in 2021", "since 2017"
    if (/^(19|20)\d\d$/.test(m[0]) && /(January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec|in|since|from|to|of) $/.test(before)) continue;
    // a sign that is only a hyphen between words: "two-3" is not a negative number
    let token = m[0];
    let start = at;
    if (/^[-−+]/.test(token) && /\S$/.test(before)) {
      token = token.slice(1);
      start = at + 1;
    }
    if (start > last) out.push(text.slice(last, start));
    out.push({ n: token });
    last = end;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

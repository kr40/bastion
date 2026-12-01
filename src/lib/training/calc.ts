import { attackersOf, gameEnd, isCheck } from "@/lib/chess/position";

/** A line to follow in your head (PLAN-3 phase 30): the position shown, the moves, and where they end. */
export interface CalcLine {
  fen: string;
  ucis: string[];
  sans: string[];
  endFen: string;
}

export type CalcQuestion =
  | { kind: "where"; from: string; to: string; piece: string }
  | { kind: "status"; answer: "mate" | "check" | "neither" }
  /** Is this piece attacked at the end of the line? `now` is where it stands then, `by` the squares it is attacked from. */
  | { kind: "attacked"; from: string; now: string; piece: string; answer: boolean; by: string[] };

const ROLE: Record<string, string> = { p: "pawn", n: "knight", b: "bishop", r: "rook", q: "queen", k: "king" };

/** Follows each piece through the line: where the piece that started on a square ends up (null if it was taken). */
export function trackPieces(fen: string, ucis: string[]): Map<string, string | null> {
  const at = new Map<string, string>(); // current square -> starting square
  const board = fen.split(" ")[0].split("/");
  board.forEach((row, r) => {
    let f = 0;
    for (const ch of row) {
      if (/\d/.test(ch)) f += Number(ch);
      else {
        const sq = `${"abcdefgh"[f]}${8 - r}`;
        at.set(sq, sq);
        f++;
      }
    }
  });
  const fate = new Map<string, string | null>([...at.keys()].map((s) => [s, s]));
  for (const u of ucis) {
    const from = u.slice(0, 2);
    const to = u.slice(2, 4);
    const origin = at.get(from);
    const victim = at.get(to);
    if (victim) fate.set(victim, null);
    at.delete(from);
    if (origin) at.set(to, origin);
    // Castling moves the rook too (UCI writes the king's two-square move).
    const castle: Record<string, [string, string]> = { e1g1: ["h1", "f1"], e1c1: ["a1", "d1"], e8g8: ["h8", "f8"], e8c8: ["a8", "d8"] };
    if (castle[u] && origin === castle[u][0].replace(/[a-h]/, "e")) {
      const [rf, rt] = castle[u];
      const rook = at.get(rf);
      if (rook) {
        at.delete(rf);
        at.set(rt, rook);
      }
    }
    // En passant: a pawn moving diagonally to an empty square takes the pawn beside it.
    if (origin && !victim && from[0] !== to[0] && /[pP]/.test(pieceAt(fen, origin))) {
      const passed = `${to[0]}${from[1]}`;
      const ep = at.get(passed);
      if (ep) {
        fate.set(ep, null);
        at.delete(passed);
      }
    }
  }
  for (const [now, origin] of at) fate.set(origin, now);
  return fate;
}

export function pieceAt(fen: string, sq: string): string {
  const rows = fen.split(" ")[0].split("/");
  const row = rows[8 - Number(sq[1])];
  let f = 0;
  for (const ch of row) {
    if (/\d/.test(ch)) f += Number(ch);
    else {
      if ("abcdefgh"[f] === sq[0]) return ch;
      f++;
    }
  }
  return "";
}

const name = (ch: string) => `${ch === ch.toUpperCase() ? "white" : "black"} ${ROLE[ch.toLowerCase()]}`;

/**
 * Pieces (kings aside) for which "is it attacked?" has a different answer at the end of the line than at
 * the start: the ones you can only answer by following the moves.
 */
export function attackChanges(line: CalcLine): Extract<CalcQuestion, { kind: "attacked" }>[] {
  const out: Extract<CalcQuestion, { kind: "attacked" }>[] = [];
  for (const [from, now] of trackPieces(line.fen, line.ucis)) {
    const ch = pieceAt(line.fen, from);
    if (!now || !ch || ch.toLowerCase() === "k") continue;
    // A pawn that promoted is no longer the piece the question names.
    if (pieceAt(line.endFen, now) !== ch) continue;
    const enemy = ch === ch.toUpperCase() ? "black" : "white";
    const before = attackersOf(line.fen, from, enemy).length > 0;
    const by = attackersOf(line.endFen, now, enemy);
    if (before !== by.length > 0) out.push({ kind: "attacked", from, now, piece: name(ch), answer: by.length > 0, by });
  }
  return out;
}

/**
 * A question about the end of the line: where a piece that moved earlier stands, whether it ends in
 * check or mate, or whether a piece is attacked there.
 */
export function questionFor(line: CalcLine, rand = Math.random): CalcQuestion {
  const end = gameEnd(line.endFen);
  const status: CalcQuestion = { kind: "status", answer: end?.kind === "checkmate" ? "mate" : isCheck(line.endFen) ? "check" : "neither" };
  if (status.answer !== "neither" && rand() < 0.6) return status;
  if (rand() > 0.6) {
    const changes = attackChanges(line);
    // Half the time a piece that is attacked, half one that no longer is, when the line has both.
    const want = rand() < 0.5;
    const pool = changes.filter((c) => c.answer === want);
    const from = pool.length ? pool : changes;
    if (from.length) return from[Math.floor(rand() * from.length)];
  }
  const fate = trackPieces(line.fen, line.ucis);
  // Pieces that moved and are still on the board, preferring ones that didn't make the last move (harder to follow).
  const candidates = [...fate].filter(([origin, now]) => now && now !== origin).map(([from, to]) => ({ from, to: to! }));
  const lastTo = line.ucis.at(-1)!.slice(2, 4);
  const harder = candidates.filter((c) => c.to !== lastTo);
  const pool = harder.length ? harder : candidates;
  if (!pool.length) return status;
  const pick = pool[Math.floor(rand() * pool.length)];
  return { kind: "where", from: pick.from, to: pick.to, piece: name(pieceAt(line.fen, pick.from)) };
}


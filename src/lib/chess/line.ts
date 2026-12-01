import { START_FEN, playUci, uciToSan } from "./position";

/** A line of UCI moves from the start as SAN, and the position it reaches. */
export function uciLineToSan(ucis: string[], start: string = START_FEN): { moves: string[]; fen: string } {
  const moves: string[] = [];
  let fen = start;
  for (const u of ucis) {
    const san = uciToSan(fen, u);
    const next = playUci(fen, u);
    if (!san || !next) break;
    moves.push(san);
    fen = next;
  }
  return { moves, fen };
}

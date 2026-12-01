import { Chess } from "chessops/chess";
import { makeFen, parseFen } from "chessops/fen";
import { parsePgn, startingPosition } from "chessops/pgn";
import { parseSan } from "chessops/san";
import { makeUci } from "chessops/util";

export interface ParsedGame {
  startFen: string;
  /** Main line as UCI moves, with the FEN after each. */
  moves: { uci: string; san: string; fen: string }[];
  headers: Record<string, string>;
}

/**
 * Reads the first game's main line from PGN text. Variations and comments are
 * ignored for now (the analysis board is main-line only in phase 0b).
 */
export function readPgn(text: string): ParsedGame | { error: string } {
  const games = parsePgn(text);
  const game = games[0];
  if (!game) return { error: "No game found in that text." };

  const start = startingPosition(game.headers);
  if (start.isErr) return { error: "The game's starting position isn't valid." };
  const pos = start.value as Chess;
  const startFen = makeFen(pos.toSetup());

  const moves: ParsedGame["moves"] = [];
  for (const node of game.moves.mainline()) {
    const move = parseSan(pos, node.san);
    if (!move) {
      const n = Math.floor(moves.length / 2) + 1;
      return { error: `Move ${n} (${node.san}) isn't legal in that position.` };
    }
    moves.push({ uci: makeUci(move), san: node.san, fen: "" });
    pos.play(move);
    moves[moves.length - 1].fen = makeFen(pos.toSetup());
  }
  if (moves.length === 0 && text.trim().length > 0 && !/\d\./.test(text) && !game.headers.get("FEN")) {
    return { error: "No moves found. Paste a PGN, or a FEN for a single position." };
  }

  return { startFen, moves, headers: Object.fromEntries(game.headers) };
}

/** Writes a main line as PGN movetext ("1. e4 e5 2. Nf3"). */
export function toMovetext(startFen: string, sans: string[]): string {
  const setup = parseFen(startFen).unwrap();
  const pos = Chess.fromSetup(setup).unwrap();
  let ply = (pos.fullmoves - 1) * 2 + (pos.turn === "black" ? 1 : 0);
  const parts: string[] = [];
  sans.forEach((san, i) => {
    if (ply % 2 === 0) parts.push(`${Math.floor(ply / 2) + 1}.`);
    else if (i === 0) parts.push(`${Math.floor(ply / 2) + 1}...`);
    parts.push(san);
    // Validate as we go so the output is always legal.
    const m = parseSan(pos, san);
    if (!m) throw new Error(`Illegal move ${san}`);
    pos.play(m);
    ply++;
  });
  return parts.join(" ");
}

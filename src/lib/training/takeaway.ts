import { Chess } from "chessops/chess";
import { parseFen } from "chessops/fen";
import { parseSquare, parseUci } from "chessops/util";
import THEMES from "./themes.json";

const ROLE: Record<string, string> = { pawn: "Pawn", knight: "Knight", bishop: "Bishop", rook: "Rook", queen: "Queen", king: "King" };

export const themeLabel = (key: string) => THEMES.find((t) => t.key === key)?.label ?? key;
export const themeBlurb = (key: string) => THEMES.find((t) => t.key === key)?.blurb ?? "";

/**
 * The one-line lesson after a puzzle (PLAN.md 6.3), e.g. "Pattern: knight fork on c7."
 * Built from the puzzle's most specific theme and the first move you had to find.
 */
export function takeaway(fen: string, moves: string[], themes: string[]): string {
  const theme = themes[0];
  const pattern = THEMES.find((t) => t.key === theme)?.pattern;
  if (!pattern || moves.length < 2) return "";
  let piece = "";
  let to = moves[1].slice(2, 4);
  try {
    const pos = Chess.fromSetup(parseFen(fen).unwrap()).unwrap();
    const first = parseUci(moves[0]);
    if (first) pos.play(first);
    const from = parseSquare(moves[1].slice(0, 2));
    const p = from === undefined ? undefined : pos.board.get(from);
    if (p) piece = ROLE[p.role];
    // Castling is written king-to-rook; describe where the king lands.
    if (p?.role === "king" && Math.abs(moves[1].charCodeAt(0) - moves[1].charCodeAt(2)) > 1) to = (moves[1][2] > "e" ? "g" : "c") + moves[1][3];
  } catch {
    // An unreadable position just gets the plain pattern.
  }
  const who = piece ? piece.toLowerCase() : "";
  switch (theme) {
    case "fork":
    case "skewer":
    case "pin":
      return `Pattern: ${who} ${pattern} on ${to}.`.replace("  ", " ");
    case "mateIn1":
    case "mateIn2":
    case "backRankMate":
    case "smotheredMate":
      return `Pattern: ${pattern}${who ? `, starting with the ${who} to ${to}` : ""}.`;
    case "hangingPiece":
      return `Pattern: a free piece on ${to}. Before every move, check what's undefended.`;
    default:
      return `Pattern: ${pattern}${who ? `, starting with the ${who} to ${to}` : ""}.`;
  }
}

import { legalUcis, uciToSan } from "@/lib/chess/position";

/**
 * The coach's guardrail (PLAN.md 6.5): every move in a reply must be one the
 * tools produced this conversation, or a legal move in a position the coach
 * was given or looked at. Anything else is sent back for a rewrite.
 */

/** Strips check, mate and annotation marks, and writes castling with letters. */
export function normaliseSan(s: string): string {
  return s
    .replace(/[+#!?]+$/g, "")
    .replace(/^0-0-0$/, "O-O-O")
    .replace(/^0-0$/, "O-O");
}

const PIECE_MOVE = /^[KQRBN][a-h]?[1-8]?x?[a-h][1-8][+#]?[!?]*$/;
const PAWN_CAPTURE = /^[a-h]x[a-h][1-8](=[QRBN])?[+#]?[!?]*$/;
const PROMOTION = /^[a-h][18]=[QRBN][+#]?[!?]*$/;
const CASTLE = /^(O-O(-O)?|0-0(-0)?)[+#]?[!?]*$/;
const BARE_PAWN = /^[a-h][1-8][+#]?[!?]*$/;

/**
 * Finds move notation in prose. Piece moves, captures, castling and
 * promotions always count. A bare square ("e4") only counts as a pawn move
 * when it follows a move number (1.e4, 12…e5) or continues a numbered line
 * (1.e4 e5), so "the knight on f3" isn't read as a move.
 */
export function extractMoves(text: string): string[] {
  const out: string[] = [];
  // Split "12.Nf3" and "12…e5" into number + move, keep everything else as words.
  const tokens = text.replace(/(\d+)(\.{1,3}|…)(?=\S)/g, "$1$2 ").split(/[\s,;:[\]"“”]+/).filter(Boolean);
  let inLine = false;
  for (const raw of tokens) {
    if (/^\d+(\.{1,3}|…)$/.test(raw)) {
      inLine = true;
      continue;
    }
    const clean = raw.replace(/^\(+/, "").replace(/[).]+$/, "");
    const ellipsis = /^(\.\.\.|…)/.test(clean);
    const t = clean.replace(/^(\.\.\.|…)/, "");
    const isMove = PIECE_MOVE.test(t) || PAWN_CAPTURE.test(t) || PROMOTION.test(t) || CASTLE.test(t);
    if (isMove || (BARE_PAWN.test(t) && (ellipsis || inLine))) {
      out.push(normaliseSan(t));
      // A sentence ends a numbered line.
      inLine = !/\.$/.test(raw) || /^\d/.test(raw);
      continue;
    }
    inLine = false;
  }
  return out;
}

/** Every legal move in a position, as normalised SAN. */
export function legalSans(fen: string): Set<string> {
  const out = new Set<string>();
  for (const u of legalUcis(fen)) {
    const san = uciToSan(fen, u);
    if (san) out.add(normaliseSan(san));
  }
  return out;
}

export interface MoveCheck {
  ok: boolean;
  /** Moves that are neither from a tool nor legal in any known position. */
  unverified: string[];
}

export function checkMoves(text: string, known: { sans: Iterable<string>; positions: Iterable<string> }): MoveCheck {
  const allowed = new Set([...known.sans].map(normaliseSan));
  for (const fen of known.positions) for (const s of legalSans(fen)) allowed.add(s);
  const unverified = [...new Set(extractMoves(text).filter((m) => !allowed.has(m)))];
  return { ok: unverified.length === 0, unverified };
}

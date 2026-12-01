import type { MoveKind } from "./types";

/**
 * How each kind of move is shown: its name, its colour and its sign. One table for the whole app, so
 * the sign in the move list, the one on the board and the one in the summary are the same drawing.
 * The signs are the ones players know from other chess sites (!! ! a book, a star, a thumb, a tick,
 * ?! ? a cross, ??), drawn here as plain shapes on a coloured disc. The colours are fixed, not
 * themed: a sign has to look the same on a light square, a dark square and either page colour.
 */
export interface KindLook {
  label: string;
  /** For a count: "2 mistakes". */
  plural: string;
  /** The disc. */
  colour: string;
  /** The sign, as SVG drawn in white inside a 24 by 24 box. */
  glyph: string;
  /** The move in a sentence, for the card beside the board. */
  says: string;
}

const text = (s: string, size = 14) =>
  `<text x="12" y="12.6" text-anchor="middle" dominant-baseline="central" font-family="system-ui, 'Segoe UI', sans-serif" font-weight="800" font-size="${size}" fill="#fff">${s}</text>`;
const stroke = (d: string, width = 2.8) => `<path d="${d}" fill="none" stroke="#fff" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`;
// Outline icons drawn for a 24-pixel box, shrunk to sit inside the disc.
const small = (paths: string[]) =>
  `<g transform="translate(5.5 5.3) scale(0.54)" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">${paths.map((d) => `<path d="${d}"/>`).join("")}</g>`;

const STAR = "M12 5.2l2.05 4.25 4.65.62-3.4 3.25.85 4.63L12 15.7l-4.15 2.25.85-4.63-3.4-3.25 4.65-.62z";
const BOOK = ["M12 7v14", "M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z"];
const THUMB = ["M7 10v12", "M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88Z"];

export const KIND: Record<MoveKind, KindLook> = {
  brilliant: { label: "Brilliant", plural: "brilliant moves", colour: "#17a39b", glyph: text("!!", 14), says: "A sacrifice that works." },
  great: { label: "Great", plural: "great moves", colour: "#4a82b4", glyph: text("!", 15), says: "The move that punishes the mistake." },
  book: { label: "Book", plural: "book moves", colour: "#a5825b", glyph: small(BOOK), says: "Opening theory." },
  best: { label: "Best", plural: "best moves", colour: "#5a9e3c", glyph: `<path d="${STAR}" fill="#fff"/>`, says: "The engine's first choice." },
  excellent: { label: "Excellent", plural: "excellent moves", colour: "#5a9e3c", glyph: small(THUMB), says: "As good as the engine's move, near enough." },
  good: { label: "Good", plural: "good moves", colour: "#7d9f6d", glyph: stroke("M7.2 12.6l3.2 3.2 6.4-7"), says: "A sound move. The engine liked another a little more." },
  inaccuracy: { label: "Inaccuracy", plural: "inaccuracies", colour: "#d6a312", glyph: text("?!", 13), says: "A small slip." },
  mistake: { label: "Mistake", plural: "mistakes", colour: "#e0862b", glyph: text("?", 15), says: "This gave something away." },
  miss: { label: "Miss", plural: "misses", colour: "#e2625c", glyph: stroke("M8.2 8.2l7.6 7.6M15.8 8.2l-7.6 7.6", 3), says: "Your opponent had gone wrong, and this let them off." },
  blunder: { label: "Blunder", plural: "blunders", colour: "#c5302c", glyph: text("??", 13), says: "A serious error." },
};

/** The kinds worth a sign beside a move in a list: the rest are the ordinary run of a game. */
export const NOTABLE: ReadonlySet<MoveKind> = new Set<MoveKind>(["brilliant", "great", "inaccuracy", "mistake", "miss", "blunder"]);
/** The kinds where a better move was there to find. */
export const SLIP: ReadonlySet<MoveKind> = new Set<MoveKind>(["inaccuracy", "mistake", "miss", "blunder"]);

/** The sign as SVG for the board, which draws custom shapes in a 100 by 100 square: top-right corner. */
export function kindBadgeSvg(kind: MoveKind): string {
  const k = KIND[kind];
  return `<g transform="translate(78 22) scale(1.62) translate(-12 -12)"><circle cx="12" cy="12" r="12" fill="${k.colour}" stroke="#fff" stroke-width="1.7"/>${k.glyph}</g>`;
}

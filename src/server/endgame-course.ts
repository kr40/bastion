import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db/client";
import { lessonProgress } from "@/db/schema";
import { ENDGAME_SECTIONS, type EndgameSection, courseItems } from "@/data/endgames";
import type { Color } from "@/lib/chess/types";
import { keptEndings } from "./kept-search";
import type { EndingKind, RefGameAt } from "./refdb";
import { yourTopOpenings } from "./your-openings";

/**
 * The endgames your openings lead to (PLAN-3 phase 24): for the openings you
 * play most, the strongest games in your reference databases that reach the
 * same position, and which endgames they ended in. The course order follows.
 */

export const KIND_LABEL: Record<EndingKind, string> = {
  pawn: "pawn endings",
  rook: "rook endings",
  queen: "queen endings",
  rookMinor: "rook and minor piece endings",
  rookVsMinor: "rook against a minor piece",
  knightVsBishop: "knight against bishop",
  bishops: "bishop endings",
  knights: "knight endings",
  minor: "other minor-piece endings",
  other: "other endings",
};

export interface OpeningEndings {
  name: string;
  as: Color;
  /** Your games in this opening. */
  yours: number;
  fen: string;
  /** Reference games reaching the position, and how many of them ended in an endgame. */
  games: number;
  endgames: number;
  exact: boolean;
  kinds: { kind: EndingKind; share: number; examples: RefGameAt[] }[];
}

/** The position your games in an opening most often reach after this many half-moves. */
const PLY = 8;

// The endings behind a position only change when your databases do: kept for a day (PLAN-3 phase 31 speed pass; the search takes about 0.4 s per opening).
// The search behind this is slow on a large database; its answers are kept between runs.
const cachedEndings = (fen: string) => keptEndings(fen);

export async function endingsFromYourOpenings(limit = 4): Promise<{ openings: OpeningEndings[]; ms: number; available: boolean }> {
  const started = performance.now();
  const top = await yourTopOpenings(limit, PLY);
  const openings: OpeningEndings[] = [];
  let available = true;
  for (const o of top) {
    const fen = o.fen;
    const r = await cachedEndings(fen);
    if (!r) {
      available = false;
      break;
    }
    openings.push({
      name: o.name,
      as: o.as,
      yours: o.yours,
      fen,
      games: r.games,
      endgames: r.endgames,
      exact: r.exact,
      kinds: r.kinds.map((k) => ({ kind: k.kind, share: r.endgames ? k.games / r.endgames : 0, examples: k.examples })),
    });
  }
  return { openings, ms: Math.round(performance.now() - started), available };
}

/** The course sections, most relevant to your openings first; fundamentals keep their order when nothing is known. */
export function orderSections(openings: OpeningEndings[]): EndgameSection[] {
  const weight = (s: EndgameSection) => openings.reduce((n, o) => n + o.kinds.filter((k) => s.kinds.includes(k.kind)).reduce((m, k) => m + k.share, 0), 0);
  return [...ENDGAME_SECTIONS].map((s, i) => ({ s, w: weight(s), i })).sort((a, b) => b.w - a.w || a.i - b.i).map((x) => x.s);
}

/** Exercises you've finished in the course. */
export async function courseProgress(): Promise<Set<string>> {
  const rows = await db.select({ chapter: lessonProgress.chapter }).from(lessonProgress).where(eq(lessonProgress.slug, "endgames"));
  // The basics endgames count too, wherever you finished them.
  const basics = await db.select({ chapter: lessonProgress.chapter }).from(lessonProgress).where(eq(lessonProgress.slug, "basics"));
  const ids = new Set(courseItems().map((x) => x.item.id));
  return new Set([...rows, ...basics].map((r) => r.chapter).filter((c) => ids.has(c)));
}

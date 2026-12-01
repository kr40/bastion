import { basicsItem } from "@/data/basics";
import { courseItem } from "@/data/endgames";
import { FAMOUS_GAMES } from "@/data/famous-games";
import { OPENINGS } from "@/data/openings";
import { strategyLesson } from "@/data/strategy";
import { tacticLesson } from "@/data/tactics";

/**
 * Progress kept under these names isn't an opening lesson: the basics track, the endgame and middlegame
 * courses, the tactic lessons, and the famous games (a game read to its last move).
 */
export const NON_OPENING_SLUGS = ["basics", "endgames", "strategy", "tactics", "famous-games"];

/**
 * Whether a finished chapter may be saved: the name a screen saves under, and the chapter, must be ones
 * the app has. Every screen that saves progress goes through this (by way of /api/lessons), and
 * src/data/syllabus.test.ts asks it about every lesson on the map, so that a new kind of lesson cannot
 * be added to the app without being added here. (The famous games were, for a week: the audit of
 * 28 November 2026 found that no game had ever been kept as read.)
 */
export function isKnownLesson(slug: string, chapter: string): boolean {
  if (slug === "basics") return !!basicsItem(chapter);
  if (slug === "endgames") return !!courseItem(chapter);
  if (slug === "strategy") return !!strategyLesson(chapter);
  if (slug === "tactics") return !!tacticLesson(chapter);
  if (slug === "famous-games") return FAMOUS_GAMES.some((g) => g.id === chapter);
  return !!OPENINGS.find((o) => o.slug === slug)?.chapters.some((c) => c.id === chapter);
}

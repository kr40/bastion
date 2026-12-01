/**
 * Everything the app teaches, as one list (PLAN-7, part F): every lesson, exercise, opening and
 * famous game with its level, for the "Everything to learn" page and for search. Built only from the
 * app's own lessons. TO_COME holds the names PLAN-7 asked for that have no lesson yet, so that a gap
 * is visible and not forgotten; src/data/syllabus.test.ts keeps the two lists apart.
 */
import { BASICS } from "./basics";
import { courseItems } from "./endgames";
import { FAMOUS_GAMES } from "./famous-games";
import { OPENINGS } from "./openings";
import { LEVELS } from "./path";
import { STRATEGY_LESSONS } from "./strategy";
import { TACTIC_LESSONS, tacticTitle } from "./tactics";

export const SYLLABUS_LEVELS = ["Beginner", "Intermediate", "Advanced", "Master"] as const;
export type SyllabusLevel = (typeof SYLLABUS_LEVELS)[number];

export const SYLLABUS_SUBJECTS = ["Checkmates", "Piece safety", "Tactics", "Middlegame", "Endgames", "Openings", "Gambits", "Traps", "Games"] as const;
export type SyllabusSubject = (typeof SYLLABUS_SUBJECTS)[number];

export interface SyllabusItem {
  name: string;
  href: string;
  subject: SyllabusSubject;
  level: SyllabusLevel;
  /** Where its progress is kept: the lesson slug and the id under it. Openings keep one id per chapter. */
  slug: string;
  ids: string[];
}

/** The level the Road to 2000 asks for a lesson at: its first two milestones are beginner's work, and so on up. */
const ROAD: Record<string, SyllabusLevel> = { l1: "Beginner", l2: "Beginner", l3: "Intermediate", l4: "Advanced", l5: "Master", l6: "Master" };
const onRoad = new Map<string, SyllabusLevel>();
for (const level of LEVELS) for (const item of level.items) if (item.kind === "lessons") for (const id of item.ids) if (!onRoad.has(`${item.slug}:${id}`)) onRoad.set(`${item.slug}:${id}`, ROAD[level.id] ?? "Advanced");

const levelOf = (slug: string, id: string, otherwise: SyllabusLevel) => onRoad.get(`${slug}:${id}`) ?? otherwise;
const DIFFICULTY: Record<number, SyllabusLevel> = { 1: "Beginner", 2: "Intermediate", 3: "Advanced" };

/** Every lesson in the app, in the order the lists show them. */
export function syllabus(): SyllabusItem[] {
  const out: SyllabusItem[] = [];
  for (const section of BASICS) {
    for (const i of section.items) {
      if (i.kind === "endgame") continue; // In the endgame course, below.
      out.push({ name: i.title, href: `/train/basics/${i.id}`, subject: i.kind === "mate" ? "Checkmates" : "Piece safety", level: levelOf("basics", i.id, section.id === "named-mates" ? "Intermediate" : "Beginner"), slug: "basics", ids: [i.id] });
    }
  }
  for (const l of TACTIC_LESSONS) out.push({ name: tacticTitle(l.theme), href: `/train/tactics/${l.theme}`, subject: "Tactics", level: l.level ?? levelOf("tactics", l.theme, "Intermediate"), slug: "tactics", ids: [l.theme] });
  for (const l of STRATEGY_LESSONS) out.push({ name: l.title, href: `/learn/strategy/${l.id}`, subject: "Middlegame", level: levelOf("strategy", l.id, "Intermediate"), slug: "strategy", ids: [l.id] });
  for (const { item, section } of courseItems()) {
    const otherwise: SyllabusLevel = section.id === "famous" ? "Advanced" : section.id === "mates" || section.id === "pawns" ? "Beginner" : "Intermediate";
    out.push({ name: item.title, href: `/learn/endgames/${item.id}`, subject: "Endgames", level: levelOf("endgames", item.id, levelOf("basics", item.id, otherwise)), slug: "endgames", ids: [item.id] });
  }
  for (const o of OPENINGS) {
    out.push({ name: o.name, href: `/learn/${o.slug}`, subject: o.category === "gambit" ? "Gambits" : o.category === "trap" ? "Traps" : "Openings", level: DIFFICULTY[o.difficulty] ?? "Intermediate", slug: o.slug, ids: o.chapters.map((c) => c.id) });
  }
  for (const g of FAMOUS_GAMES) out.push({ name: `${g.title}: ${g.white} against ${g.black}, ${g.year}`, href: `/learn/games/${g.id}`, subject: "Games", level: "Intermediate", slug: "games", ids: [g.id] });
  return out;
}

/**
 * Asked for in PLAN-7 and not in the app yet. A name leaves this list in the same commit that adds
 * its lesson. The famous games still to add are counted from docs/FAMOUS-GAMES-LISTS.md and not named here.
 */
/** Games on the two lists in docs/FAMOUS-GAMES-LISTS.md that are not in the app yet. */
export const GAMES_TO_COME = 0;

/**
 * Asked for in PLAN-7 and left out at the owner's word on 27 November 2026: endings too deep to play
 * out against an engine, endings whose positions failed the tablebase check, and two things he said
 * were not needed. They are not owed; the list is kept so that nobody adds them back to TO_COME.
 * Two came back on the same day as short lessons that show one idea each, when he asked for
 * everything to be added (PLAN-10): queen and pawn against queen, and rook and bishop against rook.
 */
export const LEFT_OUT: string[] = [
  "The Plachutta",
  "The Monticelli Trap",
  "Two knights against a pawn (the Troitsky line)",
  "Rook and knight against rook",
  "The distant opposition",
  "The reserve tempo",
  "Two pawns against one on the same side",
  "Corresponding squares",
  "Bähr's rule",
  "Karpov against Kasparov 1984, game 9, as an ending to win",
  "Queen against rook: the third-rank defence",
  "Two bishops against a knight",
  "The Lasker and Reichhelm position",
  // The fortress of two bishops against a knight, which is left out above; PLAN-7 had named it apart.
  "The Kling and Horwitz position",
];

export const TO_COME: { subject: SyllabusSubject; names: string[] }[] = [
  { subject: "Checkmates", names: [] },
  // The sacrifice on e6 has its position since 27 November 2026 (PLAN-10): the knight on e6 in the Caro-Kann.
  { subject: "Tactics", names: [] },
  { subject: "Middlegame", names: [] },
  // All written on 27 November 2026 (PLAN-10), but for the Kling and Horwitz position, which belongs to an ending the owner left out.
  { subject: "Endgames", names: [] },
  // Both written on 27 November 2026 (PLAN-10): the Morphy Gambit is a chapter of "Sicilian Defence: the named gambits", the Krejcik of the Dutch lesson.
  { subject: "Gambits", names: [] },
  {
    subject: "Traps",
    // All eight looked up on 27 November 2026: three written, two were already chapters, three were not real traps (docs/HISTORY.md).
    names: [],
  },
];

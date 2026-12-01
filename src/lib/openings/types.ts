import type { BoardArrow, Color } from "@/lib/chess/types";

export type Category = "white" | "vs-e4" | "vs-d4" | "vs-other" | "gambit" | "trap";

export interface LineStep {
  san: string;
  /** One sentence on why this move is played. */
  why: string;
  arrows?: BoardArrow[];
  /** An opponent's error the line punishes (traps). The validator checks it really is one. */
  mistake?: boolean;
  /** A learner move that is objectively risky (trap bait, gambit offers). The validator allows a bigger loss. */
  dubious?: boolean;
  /** Extra hint for this move when the learner gets stuck. */
  hint?: string;
}

export type ChapterKind = "main" | "play" | "face" | "spring" | "avoid";

export interface Chapter {
  id: string;
  title: string;
  kind: ChapterKind;
  /** The side the learner plays in this chapter. */
  side: Color;
  intro: string;
  /** The whole line from the starting position. */
  line: LineStep[];
  /** How many plies are shown as known before the learner starts playing. */
  known: number;
  outro: string;
  /** What the end of the line proves; checked by the validator. */
  claim?: "mate" | "material";
  /**
   * "your-games": the chapter was built from the owner's own games (PLAN-7 section 7). Set where the
   * library is put together, not in the lesson files; it changes nothing on screen today.
   */
  from?: "your-games";
}

export interface Opening {
  slug: string;
  name: string;
  category: Category;
  /** The side you play when you choose this opening. */
  side: Color;
  style: string;
  difficulty: 1 | 2 | 3;
  theory: "Light" | "Medium" | "Heavy";
  /** Gambits and traps: an honest risk label. */
  risk?: "Sound" | "Playable" | "Risky";
  /** Two or three sentences: the idea. */
  idea: string;
  plans: { you: string[]; them: string[] };
  /** Moves to the position that defines the opening (for the diagram and statistics). */
  tabiya: string[];
  /** Other move orders that reach this opening (a system played against several first moves): your games through any of them count as covered by the lesson. */
  covers?: string[][];
  arrows?: BoardArrow[];
  gambit?: { gives: string; gets: string; accepted: string; declined: string; bailout: string };
  trap?: { springs: Color; bait: string; punish: string };
  chapters: Chapter[];
}

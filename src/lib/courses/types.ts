/**
 * A course you own, read from your own copy (PLAN-4 phase 35, My courses).
 * The file is made by scripts/courses and lives in data/courses on this
 * computer, outside the repository: the book's text and figures, its
 * exercises with their hints and explanations, and positions for all of it.
 */

/** A part of the book, with what it says about itself: opened from the part's heading on the course page. */
export interface CoursePart {
  title: string;
  intro: BookBlock[];
}

export interface CourseChapter {
  id: string;
  title: string;
  /** What the chapter asks you to find, in the app's own words. */
  goal: string;
  /** First and last exercise number. */
  from: number;
  to: number;
  /** The part of the book the chapter belongs to: the course page groups its chapters under it. */
  part?: string;
  /**
   * A short lesson before the exercises (PLAN-5): typed text and live diagrams, shown on the chapter's
   * own page. A native exercise course has these in place of a book to read.
   */
  lesson?: BookBlock[];
}

/** A piece an exercise asks you to add to the board. */
export type PlacePiece = "N" | "B" | "R" | "Q" | "P";

export interface CourseExercise {
  /** The exercise number printed in the book. */
  n: number;
  chapter: string;
  fen: string;
  /** The solution, UCI, starting with your move; replies alternate. Empty when the exercise asks for a piece to be added. */
  line: string[];
  /**
   * "Add a knight and it's mate": the exercise asks for a piece of the side shown to be put on the board,
   * not for a move. `squares` are those that do the job, the book's first. `win` when the piece wins
   * rather than mates, with `then`, the line that follows (UCI, the other side first).
   */
  place?: { piece: PlacePiece; squares: string[]; win?: boolean; then?: string[] };
  /** Other first moves the engine found just as good. */
  also: string[];
  /** Moves to mate when the solution is a forced mate. */
  mate: number | null;
  /** Page of your PDF the diagram is on. */
  page?: number;
  /** The book's hint for the exercise, shown when you ask. */
  hint?: string;
  /** What the book says before the exercise (whose game it is from, what happened), shown above the board. */
  intro?: string;
  /** The book's explanation of the answer, shown once you have finished. */
  explain?: string;
  /** The moves in the explanation, linked to positions. */
  explainMoves?: LinkedMove[];
}

/** A move written in the book's text: where it is in the paragraph, and the position after it. */
export interface LinkedMove {
  /** Start and end of the move in the paragraph's text. */
  s: number;
  e: number;
  fen: string;
  uci: string;
}

/** A piece of the book, in reading order. */
export type BookBlock =
  | { t: "h"; level: number; text: string }
  | { t: "p"; text: string; bold?: boolean; italic?: boolean; moves?: LinkedMove[] }
  /** A figure from the book. Each board in it that could be read has its position; `at` is where it sits in the image (left, top, right, bottom, 0 to 1). */
  | {
      t: "fig";
      src: string;
      width: number;
      height: number;
      boards: { fen?: string; at: number[] }[];
      /** On a page shown as printed: the moves in its text that could be played, each with where it sits on the page and the position after it. */
      moves?: { at: number[]; fen: string; uci: string; label: string }[];
      /** A name other pages can link to ("page-139"). */
      anchor?: string;
      /** Places on the page that lead to another page of the book, such as "(solution on page 139)". */
      links?: { at: number[]; section: string; anchor: string }[];
    }
  /** A position shown in a lesson as a live diagram: select it and it is on the board. */
  | { t: "board"; fen: string; caption?: string }
  /** The place of exercise `n` in the text. */
  | { t: "x"; n: number; label?: string }
  /** A lesson's video, played from the course's folder on this computer. */
  | { t: "video"; lesson: string; title: string }
  /** A whole game (a course made from a PGN): its main line in UCI, to open on the analysis board. `start` when it doesn't begin from the usual position. */
  | { t: "game"; moves: string[]; start?: string };

export interface BookSection {
  id: string;
  title: string;
  /** The part of the book the chapter belongs to. */
  part?: string;
  blocks: BookBlock[];
}

/** One lesson of a video course: the episode, what it is about in the app's own words, and its practice positions. */
export interface CourseLesson {
  id: string;
  n: number;
  title: string;
  /** The video's file name inside the course's folder. */
  file: string;
  about: string;
  /** What to take from it, a few plain statements. */
  points: string[];
}

export interface CourseFile {
  id: string;
  title: string;
  authors: string;
  publisher: string;
  /** "exercises": a workbook. "video": episodes on this computer, each with notes and practice positions. */
  kind: "exercises" | "video";
  /** Video courses: the folder on this computer that holds the episodes. They are played from there and never copied. */
  videoDir?: string;
  lessons?: CourseLesson[];
  /** Exercises the reader couldn't confirm, with the reason, so they can be done from the book. */
  notRead?: { n: number; why: string }[];
  /** The book itself: its chapters as text and figures. */
  book?: { sections: BookSection[] };
  chapters: CourseChapter[];
  /** The book's parts, where it has them. */
  parts?: CoursePart[];
  /** The engine check the file passed when it was built. */
  checked: { depth: number; passed: number; leftOut: number[] };
  exercises: CourseExercise[];
}

/** What a move does to an exercise in progress. */
export type MoveVerdict =
  | { kind: "wrong" }
  /** Right, and there is more to play. */
  | { kind: "right" }
  /** The solution is complete. `other` is set when you solved it with a different move from the book's. */
  | { kind: "solved"; other: boolean };

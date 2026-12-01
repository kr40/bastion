import { type GameTree, ROOT, type TreeNode, treeFromPgn } from "@/lib/chess/tree";
import type { BookBlock, BookSection, CourseFile, LinkedMove } from "./types";

/**
 * A course from a PGN (PLAN-4 phase 38): an annotated PGN file (a public study, a book sold as PGN,
 * your own analysis) becomes a book to read in My courses. Each game is a section: its moves and
 * comments as text, every move selectable so the board follows, side lines in brackets, and a link
 * that opens the whole game on the analysis board.
 */

const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

/** The separate games of a PGN file. */
export function splitGames(pgn: string): string[] {
  const text = pgn.replace(/\r/g, "").trim();
  if (!text) return [];
  // A new game starts at a tag section that follows a blank line.
  const parts = text.split(/\n\s*\n(?=\[)/);
  return parts.map((p) => p.trim()).filter((p) => /\d+\.|\[/.test(p));
}

const slug = (t: string) =>
  t
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 60);

const known = (v: string | undefined) => (v && v !== "?" && v !== "*" && !/^\?+$/.test(v) ? v : "");

/** A game's name: its chapter, or its players and year, or its event. */
function titleOf(h: Record<string, string>, n: number): string {
  const chapter = known(h.ChapterName) || (known(h.Event).includes(":") ? known(h.Event).split(":").slice(1).join(":").trim() : "");
  if (chapter) return chapter;
  const white = known(h.White);
  const black = known(h.Black);
  const year = /^\d{4}/.exec(h.Date ?? "")?.[0] ?? "";
  if (white && black) return `${white} against ${black}${year ? `, ${year}` : ""}`;
  return known(h.Event) || `Game ${n}`;
}

/** Text with the place and position of each move in it. */
class Run {
  text = "";
  moves: LinkedMove[] = [];
  add(words: string) {
    this.text += words;
  }
  move(label: string, fen: string, uci: string) {
    const s = this.text.length;
    this.text += label;
    this.moves.push({ s, e: this.text.length, fen, uci });
  }
  block(italic = false): BookBlock | null {
    const text = this.text.trim();
    if (!text) return null;
    // Leading spaces were trimmed, so the moves shift left by as many.
    const shift = this.text.length - this.text.trimStart().length;
    return { t: "p", text, ...(italic ? { italic: true } : {}), ...(this.moves.length ? { moves: this.moves.map((m) => ({ ...m, s: m.s - shift, e: m.e - shift })) } : {}) };
  }
}

const numberOf = (ply: number, first: boolean) => (ply % 2 === 0 ? `${ply / 2 + 1}.` : first ? `${(ply - 1) / 2 + 1}...` : "");

/** One game as blocks: runs of moves, the comments between them, and the side lines in brackets. */
function blocksOf(tree: GameTree): BookBlock[] {
  const out: BookBlock[] = [];
  const push = (b: BookBlock | null) => {
    if (b) out.push(b);
  };
  const rootNote = tree.nodes[ROOT].comment?.trim();
  if (rootNote) out.push({ t: "p", text: rootNote });

  /** A side line written out in full, in brackets, with its own side lines nested after the move they replace. */
  const sideLine = (run: Run, id: number) => {
    run.add("(");
    let at: number | undefined = id;
    // Alternatives to the move being written. The first move's are the caller's business.
    let alternatives: number[] = [];
    let first = true;
    while (at !== undefined) {
      const n: TreeNode = tree.nodes[at];
      if (n.pre) run.add(`${n.pre.trim()} `);
      run.add(numberOf(n.ply, first));
      run.move(`${n.san}${n.nag ?? ""}`, n.fen, n.uci);
      first = false;
      if (n.comment?.trim()) {
        run.add(` ${n.comment.trim()}`);
        first = true;
      }
      for (const o of alternatives) {
        run.add(" ");
        sideLine(run, o);
        first = true;
      }
      alternatives = n.children.slice(1);
      const next: number | undefined = n.children[0];
      if (next !== undefined) run.add(" ");
      at = next;
    }
    run.add(")");
  };

  let run = new Run();
  let first = true;
  let at: number | undefined = tree.nodes[ROOT].children[0];
  let siblings: number[] = tree.nodes[ROOT].children.slice(1);
  while (at !== undefined) {
    const n: TreeNode = tree.nodes[at];
    if (n.pre?.trim()) {
      push(run.block());
      run = new Run();
      out.push({ t: "p", text: n.pre.trim() });
      first = true;
    }
    run.add(numberOf(n.ply, first));
    run.move(`${n.san}${n.nag ?? ""}`, n.fen, n.uci);
    run.add(" ");
    first = false;
    const note = n.comment?.trim();
    if (note || siblings.length) {
      push(run.block());
      run = new Run();
      first = true;
      if (note) out.push({ t: "p", text: note });
      for (const s of siblings) {
        const side = new Run();
        sideLine(side, s);
        push(side.block(true));
      }
    }
    siblings = n.children.slice(1);
    at = n.children[0];
  }
  push(run.block());
  return out;
}

export interface PgnCourse {
  course: CourseFile;
  games: number;
  /** Games that couldn't be read, with the reason. */
  skipped: { game: number; why: string }[];
}

/** Builds the course. `id` is its file name; the title is what My courses shows. */
export function courseFromPgn(id: string, title: string, pgn: string): PgnCourse | { error: string } {
  const texts = splitGames(pgn);
  if (texts.length === 0) return { error: "There is no game in that text." };
  const sections: BookSection[] = [];
  const skipped: { game: number; why: string }[] = [];
  const used = new Set<string>();
  const authors = new Set<string>();
  texts.forEach((text, i) => {
    const tree = treeFromPgn(text);
    if ("error" in tree) {
      skipped.push({ game: i + 1, why: tree.error });
      return;
    }
    const name = titleOf(tree.headers, i + 1);
    if (known(tree.headers.Annotator)) authors.add(tree.headers.Annotator);
    let sid = slug(name) || `game-${i + 1}`;
    while (used.has(sid)) sid = `${sid}-${i + 1}`;
    used.add(sid);
    const blocks = blocksOf(tree);
    // The whole game, to open on the analysis board.
    const line: string[] = [];
    for (let at: number | undefined = tree.nodes[ROOT].children[0]; at !== undefined; at = tree.nodes[at].children[0]) line.push(tree.nodes[at].uci);
    if (line.length) blocks.push({ t: "game", moves: line.slice(0, 300), ...(tree.startFen === START ? {} : { start: tree.startFen }) });
    if (blocks.length === 0) {
      skipped.push({ game: i + 1, why: "It has no moves." });
      return;
    }
    const event = known(tree.headers.Event);
    sections.push({ id: sid, title: name, ...(event && event !== name && !event.includes(name) ? { part: event.split(":")[0].trim() } : {}), blocks });
  });
  if (sections.length === 0) return { error: skipped[0]?.why ?? "None of the games could be read." };
  return {
    course: {
      id,
      title,
      authors: [...authors].join(", "),
      publisher: "From a PGN file",
      kind: "exercises",
      book: { sections },
      chapters: [],
      checked: { depth: 0, passed: 0, leftOut: [] },
      exercises: [],
    },
    games: sections.length,
    skipped,
  };
}

/** A file name for a course made from a PGN: "pgn-" and the title. */
export const pgnCourseId = (title: string) => `pgn-${slug(title) || "course"}`;

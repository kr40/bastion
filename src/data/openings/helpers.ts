import type { Color } from "@/lib/chess/types";
import type { Chapter, ChapterKind, LineStep } from "@/lib/openings/types";

type StepInput = [san: string, why: string, extra?: Omit<LineStep, "san" | "why">];

/** Compact way to write a line: [san, why, extras?] for each move. */
export function line(...steps: StepInput[]): LineStep[] {
  return steps.map(([san, why, extra]) => ({ san, why, ...extra }));
}

/**
 * A book of reasons for the moves many chapters share (PLAN-10). The key is the moves so far, in SAN
 * with single spaces ("e4 e5 f4"); the value says why the last of them is played, in the third
 * person so that it reads the same whichever side the learner has.
 */
export type Book = Record<string, string>;

type Note = string | [why: string, extra: Omit<LineStep, "san" | "why">];

/**
 * A line written as plain moves. The reason for each move comes from the book if the book knows the
 * moves so far, and otherwise from `notes`, keyed by the move ("Nxe4", or "Nxe4@2" for the second
 * move of that name among those the book does not know). A note keyed "#11" is for the eleventh
 * move of the line whatever the book says: for a mark such as `dubious` on a move the book explains.
 * A move with no reason anywhere throws, so no chapter can be built with a silent move.
 */
export function fromBook(book: Book, moves: string, notes: Record<string, Note> = {}): LineStep[] {
  const sans = moves.trim().split(/\s+/);
  const seen = new Map<string, number>();
  const used = new Set<string>();
  const out = sans.map((san, i) => {
    const path = sans.slice(0, i + 1).join(" ");
    const byNumber = notes[`#${i + 1}`];
    if (byNumber) {
      used.add(`#${i + 1}`);
      return typeof byNumber === "string" ? { san, why: byNumber } : { san, why: byNumber[0], ...byNumber[1] };
    }
    const fromTheBook = book[path];
    if (fromTheBook) return { san, why: fromTheBook };
    const n = (seen.get(san) ?? 0) + 1;
    seen.set(san, n);
    const key = n === 1 ? san : `${san}@${n}`;
    const note = notes[key];
    if (!note) throw new Error(`No reason for ${key} in "${path}"`);
    used.add(key);
    return typeof note === "string" ? { san, why: note } : { san, why: note[0], ...note[1] };
  });
  // A note for a move the book already explains is harmless; a note for a move that is not in the line at all is a slip.
  const unused = Object.keys(notes).filter((k) => !used.has(k) && !(k.includes("@") ? false : sans.includes(k)));
  if (unused.length) throw new Error(`Notes that match no move in "${moves}": ${unused.join(", ")}`);
  return out;
}

/** A short chapter written from a book of shared reasons: the moves as plain text, and notes for the moves the book does not know. */
export const chapterFrom =
  (book: Book) =>
  (c: { id: string; title: string; side: Color; known: number; moves: string; intro: string; outro: string; notes?: Record<string, Note>; kind?: ChapterKind; claim?: Chapter["claim"] }): Chapter => ({
    id: c.id,
    title: c.title,
    kind: c.kind ?? "face",
    side: c.side,
    intro: c.intro,
    known: c.known,
    ...(c.claim ? { claim: c.claim } : {}),
    line: fromBook(book, c.moves, c.notes),
    outro: c.outro,
  });

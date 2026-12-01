/** The coach's plain-text answer, cut into paragraphs and lists for the page to draw. */

export type CoachBlock = { kind: "p" | "ul" | "ol"; lines: string[] };

const BULLET = /^\s*[-•*]\s+/;
const NUMBER = /^\s*\d{1,2}[.)]\s+/;

/**
 * Lines are read one at a time, so a list that follows its introduction with no empty line between
 * them ("Three reasons:" then "- ...") is still a list; before, a list only counted when a whole
 * paragraph was one, and otherwise it was printed as a paragraph with the hyphens in it. A bullet
 * written in the middle of a line, after the end of a sentence, starts a line of its own.
 */
export function coachBlocks(text: string): CoachBlock[] {
  const blocks: CoachBlock[] = [];
  let gap = true;
  for (const raw of text.trim().split("\n")) {
    for (const line of raw.split(/(?<=[.:;!?])\s+(?=[-•]\s+\S)/)) {
      if (!line.trim()) {
        gap = true;
        continue;
      }
      const kind = BULLET.test(line) ? "ul" : NUMBER.test(line) ? "ol" : "p";
      const clean = kind === "ul" ? line.replace(BULLET, "") : kind === "ol" ? line.replace(NUMBER, "") : line.replace(/^#+\s*/, "");
      const last = blocks.at(-1);
      // An empty line ends a paragraph; a list goes on across one.
      if (last && last.kind === kind && !(kind === "p" && gap)) last.lines.push(clean);
      else blocks.push({ kind, lines: [clean] });
      gap = false;
    }
  }
  return blocks;
}

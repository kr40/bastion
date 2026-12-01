import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/** Every .tsx under a folder, with forward slashes. */
function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? files(p) : p.endsWith(".tsx") ? [p.split("\\").join("/")] : [];
  });
}

/**
 * PLAN-9, "easy to scan": the card that says what to do now is the one thing read first on a trainer,
 * a lesson or a test, and it is one piece (TaskCard, and PromptCard built on it, in DrillFrame.tsx).
 * Before this there were seventeen hand-made copies of it, each a little different, which is how a
 * heading under the card came to be larger than the task in it. A screen that draws its own card with
 * the coloured edge fails here.
 *
 * Two notes with a brass edge are not this card and stay as they are: the coach's explanation and the
 * advice line on Your habits (a different surface, and not a task).
 */
describe("the task card is one piece", () => {
  const NOTES = ["src/components/coach/CoachExplain.tsx", "src/app/games/habits/page.tsx"];
  const all = files("src");

  it("no screen draws its own card with the coloured edge", () => {
    const own = all.filter((f) => f !== "src/components/train/DrillFrame.tsx" && !NOTES.includes(f) && readFileSync(f, "utf8").includes("border-l-[3px]"));
    expect(own).toEqual([]);
  });

  it("the trainers the owner marked draw the shared card", () => {
    for (const f of ["src/components/train/DrillSession.tsx", "src/components/train/PuzzleTrainer.tsx", "src/components/courses/CourseSolver.tsx", "src/components/lesson/ChapterPlayer.tsx"]) {
      expect(/<(PromptCard|TaskCard)\b/.test(readFileSync(f, "utf8")), f).toBe(true);
    }
  });

  it("a title in the card is the Fact, not text styled by hand", () => {
    // The old copies wrote the title as a paragraph in the display face; the Fact decides that look now.
    const byHand = all.filter((f) => /<(PromptCard|TaskCard)\b/.test(readFileSync(f, "utf8")) && /<p className="[^"]*font-display text-(lead|h3)/.test(readFileSync(f, "utf8")));
    expect(byHand).toEqual([]);
  });
});

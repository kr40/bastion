import { describe, expect, it } from "vitest";
import { isKnownLesson } from "@/lib/lessons/known";
import { GAMES_TO_COME, SYLLABUS_LEVELS, SYLLABUS_SUBJECTS, TO_COME, syllabus } from "./syllabus";

describe("everything to learn", () => {
  const items = syllabus();

  it("lists every lesson once, with a level and a subject", () => {
    const hrefs = items.map((i) => i.href);
    expect(new Set(hrefs).size).toBe(hrefs.length);
    for (const i of items) {
      expect(SYLLABUS_LEVELS, i.name).toContain(i.level);
      expect(SYLLABUS_SUBJECTS, i.name).toContain(i.subject);
      expect(i.ids.length, i.name).toBeGreaterThan(0);
      expect(i.name.length, i.href).toBeGreaterThan(2);
    }
    // Every subject has lessons, and every level has some.
    for (const s of SYLLABUS_SUBJECTS) expect(items.some((i) => i.subject === s), s).toBe(true);
    for (const l of SYLLABUS_LEVELS) expect(items.some((i) => i.level === l), l).toBe(true);
  });

  it("keeps what is still to come apart from what is there", () => {
    const names = new Set(items.map((i) => i.name.toLowerCase()));
    const coming = TO_COME.flatMap((t) => t.names);
    expect(new Set(coming).size).toBe(coming.length);
    expect(coming).toEqual([]);
    for (const n of coming) expect(names.has(n.toLowerCase()), n).toBe(false);
  });

  it("can save every lesson on the map as finished, under the name its screen saves it by", () => {
    // The endings of the basics track are saved as "basics", the famous games as "famous-games".
    for (const i of items)
      for (const id of i.ids) {
        const ok = i.slug === "games" ? isKnownLesson("famous-games", id) : isKnownLesson(i.slug, id) || (i.slug === "endgames" && isKnownLesson("basics", id));
        expect(ok, `${i.slug} ${id}`).toBe(true);
      }
    expect(isKnownLesson("famous-games", "no-such-game")).toBe(false);
  });

  it("has no unadded famous games remaining", () => {
    expect(GAMES_TO_COME).toBe(0);
  });
});

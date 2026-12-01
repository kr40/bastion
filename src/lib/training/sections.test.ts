import { describe, expect, it } from "vitest";
import { PUZZLE_SECTIONS } from "./sections";
import THEMES from "./themes.json";

describe("the sections of the Puzzles page", () => {
  it("hold every theme exactly once", () => {
    const keys = PUZZLE_SECTIONS.flatMap((s) => s.keys);
    expect(new Set(keys).size).toBe(keys.length);
    expect([...keys].sort()).toEqual(THEMES.map((t) => t.key).sort());
  });
});

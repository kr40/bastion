import { describe, expect, it } from "vitest";
import { FROM_YOUR_GAMES, OPENINGS } from "./index";

describe("chapters built from the owner's games (PLAN-7 section 7)", () => {
  it("are marked in the lessons of the list, and nowhere else", () => {
    for (const o of OPENINGS) {
      const marked = o.chapters.filter((c) => c.from === "your-games");
      if (FROM_YOUR_GAMES.has(o.slug)) expect(marked.length, o.slug).toBeGreaterThan(0);
      else expect(marked.length, o.slug).toBe(0);
    }
  });

  it("leave out the chapters added for everyone", () => {
    const chapter = (slug: string, id: string) => OPENINGS.find((o) => o.slug === slug)!.chapters.find((c) => c.id === id)!;
    // His own lesson on the Vienna keeps its mark; the Frankenstein-Dracula line was added for everyone.
    expect(chapter("vienna-game", "main-line").from).toBe("your-games");
    expect(chapter("vienna-game", "frankenstein").from).toBeUndefined();
    // The same in a lesson for Black.
    expect(chapter("two-knights-defense", "quiet").from).toBe("your-games");
    expect(chapter("two-knights-defense", "fritz").from).toBeUndefined();
    expect(chapter("queens-gambit-declined", "why-not-nf6").from).toBe("your-games");
  });
});

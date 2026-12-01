import { describe, expect, it } from "vitest";
import { playUci, sanToUci } from "@/lib/chess/position";
import { tuesdayGame } from "./games";
import { todaySession } from "./today";

/**
 * Sample content must be legal chess. This is the first piece of the content
 * validator described in PLAN.md 6.2.
 */
describe("sample game", () => {
  it("is a consistent chain of legal moves", () => {
    const plies = tuesdayGame.plies;
    plies.forEach((p, i) => {
      const next = playUci(p.fenBefore, p.uci);
      expect(next, `ply ${i} ${p.san}`).not.toBeNull();
      const expected = plies[i + 1]?.fenBefore ?? tuesdayGame.finalFen;
      expect(next).toBe(expected);
      expect(sanToUci(p.fenBefore, p.best)).toBe(p.bestUci);
    });
  });

  it("points key moments at moves the engine flagged", () => {
    for (const m of tuesdayGame.moments) {
      expect(tuesdayGame.plies[m.ply].cls).toBe(m.kind);
    }
  });
});

describe("today", () => {
  it("previews a legal position", () => {
    expect(() => playUci(todaySession.previewFen, "c2c3")).not.toThrow();
  });
});

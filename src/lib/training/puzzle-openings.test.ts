import { describe, expect, it } from "vitest";
import { openingFamilyOf, openingLabel } from "./puzzle-openings";
import THEMES from "./themes.json";

const FAMILIES = ["Vienna_Game", "Vienna_Gambit_with_Max_Lange_Defense", "Italian_Game", "Kings_Pawn_Game", "Kings_Pawn_Opening", "Queens_Pawn_Game", "Kings_Gambit", "Kings_Gambit_Declined", "Caro-Kann_Defense", "Vant_Kruijs_Opening"];

describe("openingFamilyOf", () => {
  it("files a variation under its opening", () => {
    expect(openingFamilyOf("Vienna Game Max Lange Defense", FAMILIES)).toBe("Vienna_Game");
    expect(openingFamilyOf("Italian Game: Two Knights Defense", FAMILIES)).toBe("Italian_Game");
    expect(openingFamilyOf("Caro-Kann Defense", FAMILIES)).toBe("Caro-Kann_Defense");
  });
  it("takes the longest family that fits", () => {
    expect(openingFamilyOf("King's Gambit Declined Queen's Knight Defense", FAMILIES)).toBe("Kings_Gambit_Declined");
    expect(openingFamilyOf("King's Gambit", FAMILIES)).toBe("Kings_Gambit");
  });
  it("knows the names Chess.com uses for the same opening", () => {
    expect(openingFamilyOf("King's Pawn Opening Leonardis Variation", FAMILIES)).toBe("Kings_Pawn_Game");
    expect(openingFamilyOf("Queen's Pawn Opening", FAMILIES)).toBe("Queens_Pawn_Game");
    expect(openingFamilyOf("Giuoco Piano Game Giuoco Pianissimo Variation", FAMILIES)).toBe("Italian_Game");
    expect(openingFamilyOf("Van t Kruijs Opening", FAMILIES)).toBe("Vant_Kruijs_Opening");
  });
  it("returns nothing for an opening with no puzzles", () => {
    expect(openingFamilyOf("Three Knights Opening", FAMILIES)).toBeNull();
    expect(openingFamilyOf("Vienna", FAMILIES)).toBeNull();
  });
});

describe("openingLabel", () => {
  it("reads as a name", () => {
    expect(openingLabel("Queens_Pawn_Game")).toBe("Queen's Pawn Game");
    expect(openingLabel("Bishops_Opening")).toBe("Bishop's Opening");
    expect(openingLabel("Caro-Kann_Defense")).toBe("Caro-Kann Defense");
  });
});

describe("the puzzle themes", () => {
  it("each have one key, a group, a label and a line of explanation", () => {
    expect(new Set(THEMES.map((t) => t.key)).size).toBe(THEMES.length);
    for (const t of THEMES) {
      // "other": a way of sorting puzzles (a phase, a goal, a length, where it was played), not a thing to learn.
      expect(["mate", "tactic", "endgame", "other"]).toContain(t.group);
      expect(t.label.length).toBeGreaterThan(2);
      expect(t.blurb.length).toBeGreaterThan(10);
      expect(t.pattern.length).toBeGreaterThan(2);
    }
  });
  it("keep the named mates out of the everyday mix", () => {
    const named = THEMES.filter((t) => "mix" in t && t.mix === false);
    expect(named.length).toBe(17);
    expect(named.every((t) => t.group === "mate")).toBe(true);
  });
});

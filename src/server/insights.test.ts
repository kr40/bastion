import { describe, expect, it } from "vitest";
import { OPENINGS } from "@/data/openings";
import { rankOpenings } from "./insights";

describe("rankOpenings", () => {
  const ranked = rankOpenings("attacking", 1200, [], new Set());

  it("files each Black opening strictly under 1.e4 or 1.d4", () => {
    for (const r of ranked.filter((x) => x.opening.side === "black")) {
      const opening = Object.values(OPENINGS).find((o) => o.slug === r.opening.slug)!;
      const first = opening.tabiya[0];
      expect(["e4", "d4"].includes(first) || opening.category === "vs-e4" || opening.category === "vs-d4").toBe(true);
      expect([r.opening.slug, r.for]).toEqual([r.opening.slug, opening.category === "vs-d4" || first === "d4" ? "vs-d4" : "vs-e4"]);
    }
  });

  it("never puts From's Gambit (1.f4 e5) under Against 1.e4", () => {
    expect(ranked.find((r) => r.opening.slug === "froms-gambit")).toBeUndefined();
  });

  it("does not tag French Exchange or quiet third moves as attacking", () => {
    for (const r of ranked) {
      if (/French.*Exchange|quiet third moves/i.test(r.opening.name)) {
        expect(r.reasons).not.toContain("Fits your attacking style.");
      }
    }
  });

  it("puts the Budapest Gambit against 1.d4", () => {
    expect(ranked.find((r) => r.opening.slug === "budapest-gambit")?.for).toBe("vs-d4");
  });
});

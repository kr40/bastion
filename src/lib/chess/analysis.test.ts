import { describe, expect, it } from "vitest";
import { tuesdayGamePlies } from "@/data/sample/tuesday-game";
import { describeAdvantage, describeEval, gameAccuracy, moveAccuracy, moveNumberLabel, winPercent } from "./analysis";

describe("winPercent", () => {
  it("is 50 at equality and symmetric", () => {
    expect(winPercent(0)).toBe(50);
    expect(winPercent(300) + winPercent(-300)).toBeCloseTo(100);
    expect(winPercent(100)).toBeGreaterThan(winPercent(50));
  });
});

describe("accuracy", () => {
  it("is near 100 for a perfect move and falls with loss", () => {
    expect(moveAccuracy(0)).toBeGreaterThan(99);
    expect(moveAccuracy(10)).toBeLessThan(moveAccuracy(5));
    expect(moveAccuracy(100)).toBe(0);
  });

  it("scores the sample game sensibly", () => {
    const black = gameAccuracy(tuesdayGamePlies, "black");
    const white = gameAccuracy(tuesdayGamePlies, "white");
    expect(white).toBeGreaterThan(black); // White won and blundered less
    expect(black).toBeGreaterThan(40);
    expect(black).toBeLessThan(95);
  });
});

describe("plain-language evaluation", () => {
  it("speaks from the player's side", () => {
    expect(describeAdvantage(50, "white")).toBe("About equal");
    expect(describeAdvantage(60, "white")).toBe("You're a little better");
    expect(describeAdvantage(60, "black")).toBe("Your opponent is a little better");
    expect(describeAdvantage(95, "black")).toBe("Your opponent is winning");
  });

  it("names forced mates", () => {
    expect(describeEval({ whiteWin: 100, mate: 1 })).toBe("White has checkmate in one");
    expect(describeEval({ whiteWin: 0, mate: -3 })).toBe("Black can force checkmate in 3");
    expect(describeEval({ whiteWin: 70, mate: null })).toBe("White is clearly better");
  });

  it("numbers moves", () => {
    expect(moveNumberLabel(0)).toBe("1.");
    expect(moveNumberLabel(25)).toBe("13…");
  });
});

import { describe, expect, it } from "vitest";
import { accuracySoFar, gameAccuracy } from "./analysis";

describe("accuracySoFar", () => {
  it("has nothing to say before a move is scored", () => {
    expect(accuracySoFar([])).toEqual({ white: null, black: null });
    expect(accuracySoFar([52])).toEqual({ white: 100, black: null });
  });

  it("gives a perfect score when nothing is lost", () => {
    expect(accuracySoFar([52, 52, 53, 53, 55, 55])).toEqual({ white: 100, black: 100 });
  });

  it("charges a loss to the side that moved", () => {
    // White's third move drops 30 points; Black gives nothing away.
    const a = accuracySoFar([50, 50, 50, 50, 20, 20]);
    expect(a.black).toBe(100);
    expect(a.white).toBeLessThan(80);
    // Black's second move hands 40 points back.
    const b = accuracySoFar([50, 50, 50, 90]);
    expect(b.white).toBe(100);
    expect(b.black).toBeLessThan(70);
  });

  it("agrees with a full review's accuracy to within the rounding", () => {
    const wins = [50, 48, 55, 40, 41, 60, 58, 58, 70, 30];
    const plies = wins.map((after, i) => {
      const before = i === 0 ? 50 : wins[i - 1];
      return { loss: Math.max(0, i % 2 === 0 ? before - after : after - before) };
    });
    const a = accuracySoFar(wins);
    expect(Math.abs(a.white! - gameAccuracy(plies, "white"))).toBeLessThanOrEqual(0.5);
    expect(Math.abs(a.black! - gameAccuracy(plies, "black"))).toBeLessThanOrEqual(0.5);
  });
});

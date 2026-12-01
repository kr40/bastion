import { describe, expect, it } from "vitest";
import { clockSummary, clocksOf, timeControlOf } from "./clock";

const PGN = `[TimeControl "180+2"]

1. e4 {[%clk 0:02:58.6]} 1... e5 {[%clk 0:02:59.7]} 2. Nf3 {[%clk 0:02:50]} 2... Nc6 {[%clk 0:02:40]} 3. Bc4 {[%clk 0:00:25.5]} *`;

describe("clock summaries", () => {
  it("reads the clock after every move, or nothing when one is missing", () => {
    expect(clocksOf(PGN, 5)).toEqual([178.6, 179.7, 170, 160, 25.5]);
    expect(clocksOf(PGN, 6)).toBeNull();
    expect(timeControlOf(PGN)).toEqual({ base: 180, inc: 2 });
    expect(timeControlOf("[Event \"x\"]")).toBeNull();
  });

  it("works out your time per move, with the increment, and marks the mistakes once the game is analysed", () => {
    // White: 180 → 178.6 (1.4 s), → 170 with 2 s added back (10.6 s), → 25.5 (146.5 s).
    const white = clockSummary(PGN, 5, true, (ply) => ply === 4);
    expect(white).toEqual({ spent: [1.4, 10.6, 146.5], mistakes: [2], at20: null, at30: null, lowest: 25.5 });
    // Black, not analysed yet: times but no mistakes.
    const black = clockSummary(PGN, 5, false, null);
    expect(black).toEqual({ spent: [0.3, 21.7], mistakes: null, at20: null, at30: null, lowest: 160 });
    expect(clockSummary("1. e4 e5 *", 2, true, null)).toBeNull();
  });
});

import { describe, expect, it } from "vitest";
import { materialOf } from "./material";

describe("material beside the board", () => {
  it("is level at the start", () => {
    const m = materialOf("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1");
    expect(m.captured).toEqual({ white: [], black: [] });
    expect(m.ahead).toEqual({ white: 0, black: 0 });
  });

  it("lists captures most valuable first and the difference in points", () => {
    // White has taken a knight and two pawns; Black has taken a pawn.
    const m = materialOf("r1bqkbnr/ppp2ppp/8/8/8/8/PPPP1PPP/RNBQKBNR w KQkq - 0 5");
    expect(m.captured.white).toEqual(["n", "p", "p"]);
    expect(m.captured.black).toEqual(["p"]);
    expect(m.ahead).toEqual({ white: 4, black: 0 });
  });

  it("counts a promoted piece as material ahead, not as a capture", () => {
    // White promoted a pawn to a second queen: seven pawns were captured, the eighth became the queen.
    const m = materialOf("4k3/8/8/8/8/8/8/QQ2K3 w - - 0 1");
    expect(m.captured.black).toEqual(["r", "r", "b", "b", "n", "n", "p", "p", "p", "p", "p", "p", "p"]);
    expect(m.ahead.white).toBe(18);
  });
});

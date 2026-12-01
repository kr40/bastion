import { describe, expect, it } from "vitest";
import { legalDests, playUci, uciToSan } from "./position";

// Italian Game, White ready to castle short.
const FEN = "r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 6 5";

describe("castling", () => {
  it("offers both the two-square king move and king-onto-rook", () => {
    expect(legalDests(FEN).get("e1")).toEqual(expect.arrayContaining(["g1", "h1"]));
  });

  it("accepts the king's two-square move, which is how players drag it", () => {
    expect(uciToSan(FEN, "e1g1")).toBe("O-O");
    expect(playUci(FEN, "e1g1")).toContain("RNBQ1RK1");
  });

  it("accepts the king-onto-rook form too", () => {
    expect(uciToSan(FEN, "e1h1")).toBe("O-O");
  });
});

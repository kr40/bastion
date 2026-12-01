import { describe, expect, it } from "vitest";
import { classifyMoveSound } from "./sound";

describe("classifyMoveSound", () => {
  it("recognises quiet moves", () => {
    const start = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
    const afterE4 = "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1";
    expect(classifyMoveSound(start, afterE4, ["e2", "e4"], false)).toBe("move");
  });

  it("recognises forward captures, and uses a quiet move when stepping backward", () => {
    const before = "rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2";
    const after = "rnbqkbnr/ppp1pppp/8/3P4/8/8/PPPP1PPP/RNBQKBNR b KQkq - 0 2";
    expect(classifyMoveSound(before, after, ["e4", "d5"], false)).toBe("capture");
    expect(classifyMoveSound(after, before, ["d7", "d5"], false)).toBe("move");
  });

  it("recognises kingside and queenside castling", () => {
    const beforeW = "r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4";
    const afterW = "r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQ1RK1 b kq - 5 4";
    expect(classifyMoveSound(beforeW, afterW, ["e1", "g1"], false)).toBe("castle");

    const beforeB = "r3kbnr/ppp1pppp/2nq4/3p4/3P4/2N2N2/PPP1PPPP/R1BQKB1R b KQkq - 4 4";
    const afterB = "2kr1bnr/ppp1pppp/2nq4/3p4/3P4/2N2N2/PPP1PPPP/R1BQKB1R w KQ - 5 5";
    expect(classifyMoveSound(beforeB, afterB, ["e8", "c8"], false)).toBe("castle");
  });

  it("recognises pawn promotion (quiet and capture-promotion)", () => {
    const before = "8/4P3/8/8/8/8/4k3/4K3 w - - 0 40";
    const after = "4Q3/8/8/8/8/8/4k3/4K3 b - - 0 40";
    expect(classifyMoveSound(before, after, ["e7", "e8"], false)).toBe("promote");

    const beforeCap = "3r4/4P3/8/8/8/8/4k3/4K3 w - - 0 40";
    const afterCap = "3Q4/8/8/8/8/8/4k3/4K3 b - - 0 40";
    expect(classifyMoveSound(beforeCap, afterCap, ["e7", "d8"], false)).toBe("promote");
  });

  it("prioritises check over move, capture, and castle", () => {
    const before = "rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2";
    const after = "rnbqkbnr/pppp1ppp/8/4p2Q/4P3/8/PPPP1PPP/RNB1KBNR b KQkq - 1 2";
    expect(classifyMoveSound(before, after, ["d1", "h5"], true)).toBe("check");
  });
});

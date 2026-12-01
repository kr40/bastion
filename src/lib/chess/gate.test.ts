import { describe, expect, it } from "vitest";
import { forcingMoves, hungAfter } from "./gate";

const AFTER_E4_E5 = "rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2";

describe("the safety gate", () => {
  it("catches a piece put where it can be taken for nothing", () => {
    // 2.Ba6?? bxa6 (or Nxa6): a bishop for nothing.
    expect(hungAfter(AFTER_E4_E5, "f1a6")).toEqual({ square: "a6", role: "bishop", capture: "b7a6", net: 3 });
  });

  it("leaves trades and safe moves alone", () => {
    // 3.Bxf6: a bishop for a knight is a trade, not a hung piece.
    expect(hungAfter("rnbqkb1r/pppp1ppp/4pn2/6B1/3P4/8/PPP1PPPP/RN1QKBNR w KQkq - 0 3", "g5f6")).toBeNull();
    expect(hungAfter(AFTER_E4_E5, "g1f3")).toBeNull();
    // A pawn is under the threshold: 2.d4 exd4 loses a pawn (a gambit, maybe), not a piece.
    expect(hungAfter(AFTER_E4_E5, "d2d4")).toBeNull();
  });

  it("counts a piece left behind, not only the piece that moved", () => {
    // Scotch after 4.Nxd4: the queen on d1 guards the knight; 5.Qh5 walks away and leaves it to ...Nxd4.
    const fen = "r1bqkbnr/pppp1ppp/2n5/8/3NP3/8/PPP2PPP/RNBQKB1R w KQkq - 1 4";
    expect(hungAfter(fen, "d1h5")).toEqual(expect.objectContaining({ square: "d4", role: "knight", net: 3 }));
    expect(hungAfter(fen, "d4c6")).toBeNull();
  });

  it("doesn't blame a move for a loss that every move suffers", () => {
    // A knight check forks king and rook: whatever White plays, the rook goes.
    expect(hungAfter("4k3/8/8/8/8/8/2n5/R3K3 w - - 0 1", "e1d2")).toBeNull();
  });

  it("ignores illegal moves and bad positions", () => {
    expect(hungAfter(AFTER_E4_E5, "e1e3")).toBeNull();
    expect(hungAfter("not a fen", "e2e4")).toBeNull();
  });
});

describe("checks and captures", () => {
  it("lists every capture and every check", () => {
    expect(forcingMoves("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1")).toEqual({ captures: [], checks: [] });
    // Two knights, 4.Ng5 Bc5: White can take on f7 twice and on h7; only Bxf7 is check. Castling isn't a capture.
    const f = forcingMoves("r1bqk2r/pppp1ppp/2n2n2/2b1p1N1/2B1P3/8/PPPP1PPP/RNBQK2R w KQkq - 6 5");
    expect(f.captures.sort()).toEqual(["c4f7", "g5f7", "g5h7"]);
    expect(f.checks.sort()).toEqual(["c4f7"]);
  });
});

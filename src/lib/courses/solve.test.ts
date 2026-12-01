import { describe, expect, it } from "vitest";
import { judgeMove, solutionFens, solutionLinked, solutionText } from "./solve";

// White mates in two: 1.Qh7+ is not it; 1.Re8+ Rxe8 2.Rxe8#.
const backRank = { fen: "3r2k1/5ppp/8/8/8/8/4RPPP/4R1K1 w - - 0 1", line: ["e2e8", "d8e8", "e1e8"], also: [] as string[] };
// Black to move wins a piece and the book gives White's reply.
const withReply = { fen: "4k3/8/8/8/3b4/8/8/R3K3 b - - 0 1", line: ["d4a1", "e1d2"], also: ["d4b2"] };

describe("solving a course exercise", () => {
  it("accepts the book's move and asks for the next", () => {
    expect(judgeMove(backRank, 0, "e2e8")).toEqual({ kind: "right" });
    expect(judgeMove(backRank, 2, "e1e8")).toEqual({ kind: "solved", other: false });
  });

  it("rejects anything else, and an illegal move", () => {
    expect(judgeMove(backRank, 0, "g1h1")).toEqual({ kind: "wrong" });
    expect(judgeMove(backRank, 0, "e1e9")).toEqual({ kind: "wrong" });
  });

  it("always accepts a checkmate", () => {
    // The book gives one rook's mate; the other rook mates as well.
    const mateInOne = { fen: "6k1/5ppp/8/8/8/8/5PPP/3RR1K1 w - - 0 1", line: ["e1e8"], also: [] as string[] };
    expect(judgeMove(mateInOne, 0, "d1d8")).toEqual({ kind: "solved", other: true });
  });

  it("ends the exercise when your move was the last one you had to find", () => {
    expect(judgeMove(withReply, 0, "d4a1")).toEqual({ kind: "solved", other: false });
  });

  it("accepts a first move the engine found just as good, and stops there", () => {
    expect(judgeMove(withReply, 0, "d4b2")).toEqual({ kind: "solved", other: true });
    expect(judgeMove({ ...withReply, also: [] }, 0, "d4b2")).toEqual({ kind: "wrong" });
  });

  it("treats both ways of writing castling as the same move", () => {
    const castle = { fen: "4k3/8/8/8/8/8/8/4K2R w K - 0 1", line: ["e1h1"], also: [] as string[] };
    expect(judgeMove(castle, 0, "e1g1")).toEqual({ kind: "solved", other: false });
  });

  it("writes the solution with move numbers from either side", () => {
    expect(solutionText(backRank)).toBe("1.Re8+ Rxe8 2.Rxe8#");
    expect(solutionText(withReply)).toBe("1…Bxa1 2.Kd2");
    expect(solutionFens(backRank)).toHaveLength(4);
  });

  it("gives each move of the solution its place in the text and its position", () => {
    for (const ex of [backRank, withReply]) {
      const linked = solutionLinked(ex);
      expect(linked.text).toBe(solutionText(ex));
      expect(linked.moves.map((m) => m.fen)).toEqual(solutionFens(ex).slice(1));
      expect(linked.moves.map((m) => m.uci)).toEqual(ex.line);
    }
    const { text, moves } = solutionLinked(withReply);
    expect(moves.map((m) => text.slice(m.s, m.e))).toEqual(["Bxa1", "Kd2"]);
  });
});

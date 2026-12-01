import { describe, expect, it } from "vitest";
import { splitMoves } from "./moves";

const moves = (t: string) => splitMoves(t).filter((p) => typeof p !== "string");

describe("splitMoves: the moves in a sentence of plain words", () => {
  it("finds a move and keeps the words around it", () => {
    expect(splitMoves("Your opponent just played Ng4. Punish it.")).toEqual(["Your opponent just played ", { san: "Ng4" }, ". Punish it."]);
  });

  it("keeps a move number with its move", () => {
    expect(moves("Punish 8.Ng4")).toEqual([{ san: "Ng4", number: "8." }]);
    expect(moves("After 8…f5 the bishop is loose")).toEqual([{ san: "f5", number: "8…" }]);
    expect(moves("After 8...f5 the bishop is loose")).toEqual([{ san: "f5", number: "8…" }]);
  });

  it("knows captures, checks, mates, promotions and castling", () => {
    expect(moves("Then Bxf7+ and Qh5#, or exd5, or e8=Q+, or O-O-O and O-O").map((m) => (m as { san: string }).san)).toEqual(["Bxf7+", "Qh5#", "exd5", "e8=Q+", "O-O-O", "O-O"]);
    expect(moves("Nbd7 and R1a2 and Qh4xe1").map((m) => (m as { san: string }).san)).toEqual(["Nbd7", "R1a2", "Qh4xe1"]);
  });

  it("leaves a square that is only a square alone", () => {
    expect(moves("The pawn on e4 is weak, and the knight goes to d5 from f6")).toEqual([]);
    expect(moves("Fight for the squares e4 and d5")).toEqual([]);
    // With no such word in front, a lone square is read as a pawn move.
    expect(moves("Play e4 first")).toEqual([{ san: "e4" }]);
  });

  it("does not take a move out of a word, a name or a time control", () => {
    expect(moves("Rapid 10+0 against Be3lover, in the B12 Caro-Kann")).toEqual([]);
    expect(moves("3 of 10, 50%")).toEqual([]);
  });
});

import { describe, expect, it } from "vitest";
import { gameEnd } from "@/lib/chess/position";
import { checkingSquares, isTaken, judgePlace, placePiece, rowOfAnswer } from "./place";
import type { CourseExercise } from "./types";

// A smothered corner of the app's own making: the king on h8 behind its pawns, a rook on g8, White's rook on the h-file.
const mate: Pick<CourseExercise, "fen" | "place"> = {
  fen: "6rk/6pp/8/8/8/8/8/K6R w - - 0 1",
  place: { piece: "N", squares: ["g6"] },
};

describe("placePiece", () => {
  it("puts the piece on the square and hands the move over", () => {
    expect(placePiece(mate.fen, "N", "g6")).toBe("6rk/6pp/6N1/8/8/8/8/K6R b - - 0 1");
  });
  it("adds a black piece when the diagram is Black's", () => {
    expect(placePiece("7k/8/8/8/8/8/8/K7 b - - 0 1", "R", "a8")).toBe("r6k/8/8/8/8/8/8/K7 w - - 0 1");
  });
  it("refuses a taken square, a pawn on the last rank, and a position that can't be", () => {
    expect(placePiece(mate.fen, "N", "g7")).toBeNull();
    expect(placePiece(mate.fen, "P", "a8")).toBeNull();
    expect(isTaken(mate.fen, "g7")).toBe(true);
    expect(isTaken(mate.fen, "g6")).toBe(false);
  });
});

describe("judgePlace", () => {
  it("accepts the book's square, and it is mate", () => {
    const v = judgePlace(mate, "g6");
    expect(v).toMatchObject({ kind: "solved", other: false });
    if (v.kind === "solved") expect(gameEnd(v.fen)?.kind).toBe("checkmate");
  });
  it("accepts another square that does the job, as the other answer", () => {
    expect(judgePlace({ ...mate, place: { piece: "N", squares: ["f7", "g6"] } }, "g6")).toMatchObject({ kind: "solved", other: true });
  });
  it("says a quiet square gives no check", () => {
    expect(judgePlace(mate, "c3")).toEqual({ kind: "wrong", why: "quiet" });
  });
  it("names the answer to a check that isn't mate", () => {
    const v = judgePlace({ fen: "7k/7p/8/8/8/8/8/K7 w - - 0 1", place: { piece: "N", squares: [] } }, "f7");
    expect(v).toEqual({ kind: "wrong", why: "escape", reply: "Kg7" });
  });
  it("prefers taking the new piece as the answer", () => {
    const v = judgePlace({ fen: "6k1/8/8/8/8/8/8/K7 w - - 0 1", place: { piece: "Q", squares: [] } }, "g7");
    expect(v).toEqual({ kind: "wrong", why: "escape", reply: "Kxg7" });
  });
  it("reports a taken square and a wrong square in a win exercise", () => {
    expect(judgePlace(mate, "h7")).toEqual({ kind: "taken" });
    expect(judgePlace({ ...mate, place: { piece: "R", squares: ["c8"], win: true } }, "d4")).toEqual({ kind: "wrong", why: "loses" });
  });
});

describe("hints", () => {
  it("lists the squares a knight checks from", () => {
    expect(checkingSquares(mate).sort()).toEqual(["f7", "g6"]);
  });
  it("lists the empty squares of the answer's row", () => {
    expect(rowOfAnswer({ fen: "4q1k1/8/8/8/8/8/8/7K w - - 0 1", place: { piece: "R", squares: ["c8"], win: true } })).toEqual(["a8", "b8", "c8", "d8", "f8", "h8"]);
  });
});

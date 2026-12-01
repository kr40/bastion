import { describe, expect, it } from "vitest";
import { START_FEN } from "@/lib/chess/position";
import { checkMoves, extractMoves } from "./legality";

describe("extracting moves from the coach's prose", () => {
  it("finds piece moves, captures, castling and numbered pawn moves", () => {
    expect(extractMoves("After 1.e4 e5 2.Nf3 Nc6 3.Bb5, White castles with O-O and later plays dxe5 or e8=Q+.")).toEqual([
      "e4",
      "e5",
      "Nf3",
      "Nc6",
      "Bb5",
      "O-O",
      "dxe5",
      "e8=Q",
    ]);
  });

  it("reads black moves written with an ellipsis", () => {
    expect(extractMoves("13…Rf4 was the mistake; 13...Qd7 was better, and …h6 too.")).toEqual(["Rf4", "Qd7", "h6"]);
  });

  it("doesn't read squares in plain sentences as moves", () => {
    expect(extractMoves("The knight on f3 guards e5 and the pawn on h7 is weak.")).toEqual([]);
  });
});

describe("checking moves against what's known", () => {
  it("accepts legal moves in the position and moves the tools produced", () => {
    const r = checkMoves("Play 1.e4, then Nf3. The engine's line went Bb5 a6.", { sans: ["Bb5", "a6"], positions: [START_FEN] });
    expect(r).toEqual({ ok: true, unverified: [] });
  });

  it("flags a move that isn't legal and wasn't verified", () => {
    const r = checkMoves("The best move is Qxf7#.", { sans: [], positions: [START_FEN] });
    expect(r.ok).toBe(false);
    expect(r.unverified).toEqual(["Qxf7"]);
  });
});

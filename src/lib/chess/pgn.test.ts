import { describe, expect, it } from "vitest";
import { readPgn, toMovetext } from "./pgn";
import { START_FEN } from "./position";

describe("readPgn", () => {
  it("reads headers and the main line, ignoring variations", () => {
    const g = readPgn('[White "Ann"]\n[Black "Bo"]\n\n1. e4 e5 (1... c5 2. Nf3) 2. Nf3 {a comment} Nc6 *');
    if ("error" in g) throw new Error(g.error);
    expect(g.headers.White).toBe("Ann");
    expect(g.moves.map((m) => m.san)).toEqual(["e4", "e5", "Nf3", "Nc6"]);
    expect(g.startFen).toBe(START_FEN);
  });

  it("starts from a FEN header", () => {
    const g = readPgn('[SetUp "1"]\n[FEN "4k3/8/8/8/8/8/4P3/4K3 w - - 0 1"]\n\n1. e4 Kd7');
    if ("error" in g) throw new Error(g.error);
    expect(g.moves).toHaveLength(2);
  });

  it("says which move is illegal", () => {
    // After 2.Ke2 the king blocks the queen's diagonal, so 3.Qh5 is illegal.
    const g = readPgn("1. e4 e5 2. Ke2 Nc6 3. Qh5");
    expect(g).toEqual({ error: expect.stringContaining("Move 3 (Qh5)") });
  });
});

describe("toMovetext", () => {
  it("numbers moves, including a game that starts with Black", () => {
    expect(toMovetext(START_FEN, ["e4", "e5", "Nf3"])).toBe("1. e4 e5 2. Nf3");
    expect(toMovetext("rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1", ["e5", "Nf3"])).toBe("1... e5 2. Nf3");
  });
});

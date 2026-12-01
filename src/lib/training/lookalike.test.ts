import { describe, expect, it } from "vitest";
import { matchesShape, shapeOf, themeForMotif } from "./lookalike";

describe("look-alike puzzles (PLAN-3 phase 23)", () => {
  it("maps each kind of mistake to the puzzle theme that trains it", () => {
    expect(themeForMotif({ kind: "fork", bySquare: "c7", byRole: "knight", replySan: "Nc7+", targets: [], lost: 5 })).toBe("fork");
    expect(themeForMotif({ kind: "allowsMate", inMoves: 2, firstSan: "Qh7+", backRank: true })).toBe("backRankMate");
    expect(themeForMotif({ kind: "missedMate", inMoves: 1, bestSan: "Qg7#" })).toBe("mateIn1");
    expect(themeForMotif({ kind: "missedMaterial", gain: 5, bestSan: "Nc7+", role: null, tactic: { kind: "fork", targets: [] } })).toBe("fork");
    expect(themeForMotif({ kind: "materialLoss", lost: 3, replySan: "Qc5+" })).toBeNull();
    expect(themeForMotif(undefined)).toBeNull();
  });

  it("keeps the piece doing it, or the piece won", () => {
    expect(shapeOf({ kind: "fork", bySquare: "c7", byRole: "knight", replySan: "Nc7+", targets: [], lost: 5 })).toEqual({ mover: "knight" });
    expect(shapeOf({ kind: "hangs", square: "e5", role: "bishop", byRole: "pawn", bySquare: "d6", movedPiece: true, undefended: true, lost: 3 })).toEqual({ takes: "bishop" });
  });

  it("checks a puzzle's first solving move against the shape and the material", () => {
    // Black's queen steps next to White's king, which takes it.
    const queen = { fen: "4k3/8/8/8/8/1q6/8/4K3 b - - 0 1", moves: "b3d1 e1d1" };
    expect(matchesShape(queen, { takes: "queen" }, 9)).toBe(true);
    expect(matchesShape(queen, { takes: "knight" }, 9)).toBe(false);
    expect(matchesShape(queen, { mover: "king" }, 9)).toBe(true);
    expect(matchesShape(queen, { mover: "knight" }, 9)).toBe(false);
    // Far more material in the game than in the puzzle: not alike.
    expect(matchesShape(queen, { takes: "queen" }, 70)).toBe(false);
  });
});

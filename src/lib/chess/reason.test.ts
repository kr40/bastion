import { describe, expect, it } from "vitest";
import { START_FEN, playUci } from "./position";
import { moveReason } from "./reason";

const after = (...ucis: string[]) => ucis.reduce((f, u) => playUci(f, u)!, START_FEN);

describe("why this move (PLAN-3 phase 27)", () => {
  it("names development, space and castling from the board", () => {
    expect(moveReason(START_FEN, "e2e4")).toBe("Takes space in the center.");
    // Nf3 also hits the pawn on e5, but a pawn is only named when it's worth more than the attacker: it isn't.
    expect(moveReason(after("e2e4", "e7e5"), "g1f3")).toBe("Develops the knight.");
    expect(moveReason(after("e2e4", "e7e5", "g1f3", "b8c6"), "f1c4")).toBe("Develops the bishop, clears the way to castle.");
    expect(moveReason(after("e2e4", "e7e5", "g1f3", "b8c6", "f1c4", "g8f6"), "e1g1")).toMatch(/^Castles/);
  });

  it("says what a move attacks only when it's worth more or loose", () => {
    // 1.e4 e5 2.Nc3 Qh4?? 3.Nf3 attacks the queen.
    expect(moveReason(after("e2e4", "e7e5", "b1c3", "d8h4"), "g1f3")).toBe("Develops the knight, attacks the queen on h4.");
  });

  it("names lines opened, squares controlled, and pieces moved out of attack", () => {
    // 1.e4 c6 2.d4 d5 3.Nc3 dxe4 4.Nxe4 Bf5 5.Ng3 Bg6 6.h4 h6 7.Nf3 Nd7 8.h5: the bishop on g6 is attacked by a pawn.
    const caro = after("e2e4", "c7c6", "d2d4", "d7d5", "b1c3", "d5e4", "c3e4", "c8f5", "e4g3", "f5g6", "h2h4", "h7h6", "g1f3", "b8d7", "h4h5");
    expect(moveReason(caro, "g6h7")).toBe("Moves the bishop out of attack.");
    // 1...e6 frees the bishop on f8.
    expect(moveReason(after("e2e4"), "e7e6")).toBe("Opens a line for your pieces.");
    expect(moveReason(START_FEN, "a2a3")).toBe("Controls b4.");
  });

  it("gives no reason rather than a made-up one", () => {
    expect(moveReason(START_FEN, "e2e5")).toBeNull();
    expect(moveReason(START_FEN, "g1h3")).toBe("Develops the knight.");
  });
});

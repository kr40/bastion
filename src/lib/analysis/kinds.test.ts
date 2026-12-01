import { describe, expect, it } from "vitest";
import { playUci } from "@/lib/chess/position";
import { type KindInput, moveKinds, offered, quietKind } from "./kinds";

const after = (fen: string, uci: string) => playUci(fen, uci)!;
const ply = (fen: string, uci: string, more: Partial<KindInput> = {}): KindInput => ({ uci, bestUci: uci, fenBefore: fen, fenAfter: after(fen, uci), loss: 0, cls: null, book: false, winAfter: 60, ...more });

describe("material put up for the taking", () => {
  it("sees a bishop given for a pawn on h7", () => {
    const fen = "r1bq1rk1/pppn1ppp/4pn2/3p4/3P4/2NBPN2/PPP2PPP/R2QK2R w KQ - 0 1";
    // Bxh7+ takes a pawn (1) and the king takes the bishop (3).
    expect(offered(fen, after(fen, "d3h7"), "d3h7")).toBe(2);
  });

  it("does not count an even trade", () => {
    const fen = "r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 0 1";
    // ...Nf6 leaves nothing hanging.
    expect(offered(fen, after(fen, "g8f6"), "g8f6")).toBe(0);
    // A knight for a knight, taken back by a pawn.
    const trade = "r1bqkb1r/pppp1ppp/2n2n2/4p3/4P3/2N2N2/PPPP1PPP/R1BQKB1R w KQkq - 0 1";
    expect(offered(trade, after(trade, "c3d5"), "c3d5")).toBe(0);
  });

  it("does not count a piece that was lost where it stood", () => {
    // The knight on a5 is attacked by the b4 pawn and has nowhere safe: taking on c4 is not a sacrifice.
    const fen = "4k3/8/8/n7/1PP5/8/8/2R1K3 b - - 0 1";
    expect(offered(fen, after(fen, "a5c4"), "a5c4")).toBe(0);
  });

  it("counts only the piece that moved", () => {
    // The king steps out of check while the rook on a1 hangs to the bishop: nothing was offered.
    const fen = "4k3/8/8/8/8/2b5/4r3/R3K3 w - - 0 1";
    expect(offered(fen, after(fen, "e1e2"), "e1e2")).toBe(0);
  });

  it("counts a queen left where a pawn can take it", () => {
    const fen = "6k1/8/8/3p4/8/8/4Q3/4K3 w - - 0 1";
    expect(offered(fen, after(fen, "e2e4"), "e2e4")).toBe(9);
  });
});

describe("the ten kinds of move", () => {
  const start = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

  it("grades a quiet move by what it cost", () => {
    expect(quietKind({ uci: "e2e4", bestUci: "e2e4", loss: 0 })).toBe("best");
    expect(quietKind({ uci: "e2e4", bestUci: "d2d4", loss: 1.2 })).toBe("excellent");
    expect(quietKind({ uci: "e2e4", bestUci: "d2d4", loss: 3 })).toBe("good");
    expect(quietKind({ uci: "e2e4", bestUci: "d2d4", loss: 12, cls: "mistake" })).toBe("mistake");
    expect(quietKind({ uci: "e2e4", bestUci: "e2e4", loss: 0, book: true })).toBe("book");
    // A named opening move is book unless it was a slip.
    expect(moveKinds([ply(start, "e2e4", { theory: true }), ply(after(start, "e2e4"), "e7e5", { theory: true, cls: "inaccuracy", loss: 6, bestUci: "c7c5" })])).toEqual(["book", "inaccuracy"]);
  });

  it("calls the move that punishes a blunder great, and failing to punish it a miss", () => {
    // 1.e4 e5 2.Qh5 Ke7?? 3.Qxe5#: the queen takes with mate.
    const a = ply(start, "e2e4", { book: true });
    const b = ply(a.fenAfter, "e7e5", { book: true });
    const c = ply(b.fenAfter, "d1h5");
    const d = ply(c.fenAfter, "e8e7", { bestUci: "b8c6", loss: 45, cls: "blunder", winAfter: 2 });
    const punish = ply(d.fenAfter, "h5e5", { winAfter: 100 });
    expect(moveKinds([a, b, c, d, punish])).toEqual(["book", "book", "best", "blunder", "great"]);
    const let_off = ply(d.fenAfter, "g1f3", { bestUci: "h5e5", loss: 30, cls: "blunder", winAfter: 70 });
    expect(moveKinds([a, b, c, d, let_off]).at(-1)).toBe("miss");
    // The same slip when it leaves you losing is a blunder, not a miss.
    expect(moveKinds([a, b, c, d, { ...let_off, winAfter: 20 }]).at(-1)).toBe("blunder");
  });

  it("does not call taking back great", () => {
    // 1.e4 d5 2.exd5 Qxd5: White's capture is graded a mistake here, and the recapture is still only best.
    const a = ply(start, "e2e4");
    const b = ply(a.fenAfter, "d7d5");
    const c = ply(b.fenAfter, "e4d5", { bestUci: "b1c3", loss: 12, cls: "mistake", winAfter: 40 });
    const d = ply(c.fenAfter, "d8d5");
    expect(moveKinds([a, b, c, d]).at(-1)).toBe("best");
  });

  it("calls a sound sacrifice brilliant", () => {
    const fen = "r1bq1rk1/pppn1ppp/4pn2/3p4/3P4/2NBPN2/PPP2PPP/R2QK2R w KQ - 0 1";
    const reply = ["g8h7", "f3g5"];
    expect(moveKinds([ply(fen, "d3h7", { winAfter: 80, reply })])).toEqual(["brilliant"]);
    // Not when the engine preferred something else, and not when it leaves you worse.
    expect(moveKinds([ply(fen, "d3h7", { bestUci: "e1g1", loss: 1, reply })])).toEqual(["excellent"]);
    expect(moveKinds([ply(fen, "d3h7", { winAfter: 30, reply })])).toEqual(["best"]);
    // Not when the engine's line leaves the piece alone: it only looked loose.
    expect(moveKinds([ply(fen, "d3h7", { winAfter: 80, reply: ["g8h8", "h7d3"] })])).toEqual(["best"]);
  });
});

import { describe, expect, it } from "vitest";
import { thirdPerson } from "./explain";
import { playUci } from "@/lib/chess/position";
import { motifExplanation } from "./explain";
import { detectMotifs, forkTargets } from "./motifs";
import type { PositionEval } from "./types";

/** A hand-made engine verdict, so these tests check the motif logic, not the engine. */
const ev = (whiteWin: number, pv: string[], mate: number | null = null): PositionEval => ({
  cp: mate === null ? 0 : null,
  mate,
  whiteWin,
  depth: 16,
  pv,
});

function ctx(fenBefore: string, playedUci: string, before: PositionEval, after: PositionEval) {
  const fenAfter = playUci(fenBefore, playedUci)!;
  const mover = fenBefore.split(" ")[1] === "w" ? ("white" as const) : ("black" as const);
  return { fenBefore, fenAfter, playedUci, mover, before, after };
}

describe("hanging pieces", () => {
  it("spots a piece moved onto a square a pawn guards", () => {
    // White plays Nc4-e5?? and the d6 pawn takes it.
    const motifs = detectMotifs(ctx("4k3/8/3p4/8/2N5/8/8/4K3 w - - 0 1", "c4e5", ev(80, ["c4b6"]), ev(10, ["d6e5", "e1d2"])));
    expect(motifs[0]).toMatchObject({ kind: "hangs", role: "knight", square: "e5", byRole: "pawn", movedPiece: true, undefended: true });
  });

  it("spots a piece left behind undefended", () => {
    // The white queen on d2 attacks Black's bishop on b4. Black ignores it with ...Kf7.
    const motifs = detectMotifs(ctx("4k3/8/8/8/1b6/8/3Q4/4K3 b - - 0 1", "e8f7", ev(5, ["b4d2"]), ev(99, ["d2b4", "f7e6"])));
    expect(motifs[0]).toMatchObject({ kind: "hangs", role: "bishop", square: "b4", byRole: "queen", movedPiece: false, undefended: true, lost: 3 });
    expect(motifExplanation(motifs, { mover: "black", opponent: "your opponent", winBefore: 50, winAfter: 5, moveLabel: "1…" })).toBe(
      "This left your bishop on b4 undefended, and the queen on d2 can simply take it.",
    );
  });

  it("doesn't call a quiet reply a hanging piece", () => {
    const motifs = detectMotifs(ctx("4k3/8/8/8/1b6/8/3Q4/4K3 b - - 0 1", "e8f7", ev(50, ["e8d7"]), ev(50, ["e1e2", "f7e6"])));
    expect(motifs).toEqual([]);
  });
});

describe("forks", () => {
  it("finds a knight attacking king and rook", () => {
    // White knight on c7 attacks the king on e8 and the rook on a8.
    const targets = forkTargets("r3k3/2N5/8/8/8/8/8/4K3 b - - 0 1", "c7");
    expect(targets.map((t) => t.role).sort()).toEqual(["king", "rook"]);
  });

  it("reports a move that allows a winning fork", () => {
    // Black plays ...c6?? which clears c7: Nc7+ forks the king on e8 and the rook on a8.
    const motifs = detectMotifs(
      ctx("r3k3/2p5/8/1N6/8/8/8/4K3 b - - 0 1", "c7c6", ev(40, ["a8a5"]), ev(97, ["b5c7", "e8d7", "c7a8", "d7c8"])),
    );
    expect(motifs[0]).toMatchObject({ kind: "fork", byRole: "knight", bySquare: "c7", replySan: "Nc7+", lost: 5 });
    expect((motifs[0] as { targets: { role: string }[] }).targets.map((t) => t.role).sort()).toEqual(["king", "rook"]);
  });

  it("explains a fork in plain words with the glossary term", () => {
    const text = motifExplanation(
      [{ kind: "fork", bySquare: "c7", byRole: "knight", replySan: "Nc7+", targets: [{ square: "e8", role: "king" }, { square: "a8", role: "rook" }], lost: 5 }],
      { mover: "black", opponent: "your opponent", winBefore: 50, winAfter: 10, moveLabel: "12…" },
    );
    expect(text).toBe(
      "This lets your opponent play Nc7+: the knight attacks your king and your rook at the same time, a [[fork]]. You can only save one.",
    );
  });
});

describe("mates", () => {
  const backRank = "6k1/5ppp/8/8/8/8/8/R5K1";

  it("flags a move that allows a back-rank mate", () => {
    const motifs = detectMotifs(ctx(`${backRank} b - - 0 1`, "g8h8", ev(80, ["h7h6"]), ev(100, ["a1a8"], 1)));
    expect(motifs[0]).toEqual({ kind: "allowsMate", inMoves: 1, firstSan: "Ra8#", backRank: true });
    expect(motifExplanation(motifs, { mover: "black", opponent: "your opponent", winBefore: 20, winAfter: 0, moveLabel: "30…" })).toContain(
      "checkmate in one: Ra8#",
    );
  });

  it("flags a missed mate in one", () => {
    const motifs = detectMotifs(ctx(`${backRank} w - - 0 1`, "a1a2", ev(100, ["a1a8"], 1), ev(90, ["h7h6"])));
    expect(motifs[0]).toEqual({ kind: "missedMate", inMoves: 1, bestSan: "Ra8#" });
  });
});

describe("plain fallback explanation", () => {
  it("describes the position from Black's side when Black made the move", () => {
    // White's chances go from 10% (Black winning) to 60% (White a little better) after Black's move.
    const text = motifExplanation([], { mover: "black", opponent: "your opponent", winBefore: 10, winAfter: 60, moveLabel: "20…" });
    expect(text).toBe("Before this move, you were winning. After it, your opponent was a little better.");
  });

  it("describes it from White's side when White made the move", () => {
    const text = motifExplanation([], { mover: "white", opponent: "your opponent", winBefore: 70, winAfter: 50, moveLabel: "20." });
    expect(text).toBe("Before this move, you were clearly better. After it, it was about equal.");
  });
});

describe("missed material wording", () => {
  it("calls a rook-for-bishop win the exchange, not a free rook", () => {
    const m = { kind: "missedMaterial" as const, gain: 2, bestSan: "Bxf8", role: "rook" as const };
    expect(motifExplanation([m], { mover: "white", opponent: "x", winBefore: 50, winAfter: 40, moveLabel: "17." })).toBe(
      "You could have won the exchange here with Bxf8: a rook for one of your bishops or knights.",
    );
  });
});

describe("positional habits", () => {
  it("counts the squares a knight gives up on the rim", () => {
    // After 1.e4 e5 2.Nc3 Nf6, White plays 3.Na4.
    const fen = "rnbqkb1r/pppp1ppp/5n2/4p3/4P3/2N5/PPPP1PPP/R1BQKBNR w KQkq - 2 3";
    const motifs = detectMotifs(ctx(fen, "c3a4", ev(55, ["g1f3"]), ev(45, ["f6e4"])));
    expect(motifs.find((m) => m.kind === "knightOnRim")).toEqual({ kind: "knightOnRim", square: "a4", controls: 4, couldControl: 8 });
  });
});

describe("missed material", () => {
  it("notices a free piece the player didn't take", () => {
    // White can take an undefended black rook on d5 with the queen.
    const fen = "4k3/8/8/3r4/8/8/3Q4/4K3 w - - 0 1";
    const motifs = detectMotifs(ctx(fen, "e1f1", ev(99, ["d2d5", "e8f8"]), ev(5, ["d5d2", "f1e1"])));
    expect(motifs.find((m) => m.kind === "missedMaterial")).toMatchObject({ bestSan: "Qxd5", role: "rook" });
  });
});

describe("captures and trades", () => {
  const you = { mover: "white" as const, opponent: "your opponent", winBefore: 60, winAfter: 40, moveLabel: "1." };

  it("doesn't call an even trade a piece left hanging", () => {
    // Bishop takes bishop on g4, and the queen on d7 takes back.
    const motifs = detectMotifs(ctx("6k1/3q4/8/8/6b1/8/4B3/4K3 w - - 0 1", "e2g4", ev(60, ["e1f2"]), ev(40, ["d7g4", "e1f2"])));
    expect(motifs.filter((m) => ["hangs", "materialLoss", "fork"].includes(m.kind))).toEqual([]);
  });

  it("says what you took before what it cost, when the capture leaves another piece loose", () => {
    // The queen guards the bishop on h5. Qxd4 wins a bishop, and the queen on f5 takes the one on h5.
    const motifs = detectMotifs(ctx("6k1/8/8/5q1B/3b4/8/8/3QK3 w - - 0 1", "d1d4", ev(90, ["h5f3"]), ev(50, ["f5h5", "e1d2"])));
    expect(motifs[0]).toMatchObject({ kind: "hangs", role: "bishop", square: "h5", afterTaking: "bishop", undefended: true, movedPiece: false });
    expect(motifExplanation(motifs, you)).toBe(
      "You took the bishop, but that left your bishop on h5 undefended, and the queen on f5 can simply take it.",
    );
  });

  it("still reports a piece given away while taking a pawn", () => {
    // Knight takes the pawn on e5, which the d6 pawn guards: a knight for a pawn.
    const motifs = detectMotifs(ctx("4k3/8/3p4/4p3/2N5/8/8/4K3 w - - 0 1", "c4e5", ev(60, ["c4b6"]), ev(20, ["d6e5", "e1d2"])));
    expect(motifs[0]).toMatchObject({ kind: "hangs", role: "knight", square: "e5", byRole: "pawn", movedPiece: true, lost: 2 });
    expect((motifs[0] as { afterTaking?: string }).afterTaking).toBeUndefined();
  });

  it("doesn't promise material that is won straight back", () => {
    // Qxd5 takes a rook, but the bishop on e6 takes the queen: nothing to have "won".
    const motifs = detectMotifs(ctx("4k3/8/4b3/3r4/8/8/3Q4/4K3 w - - 0 1", "e1f1", ev(50, ["d2d5", "e6d5"]), ev(45, ["d5d2", "f1e1"])));
    expect(motifs.find((m) => m.kind === "missedMaterial")).toBeUndefined();
  });

  it("claims no amount when material is lost further down the line", () => {
    expect(motifExplanation([{ kind: "materialLoss", lost: 3, replySan: "Qc5+" }], you)).toBe("After Qc5+, your opponent can win material.");
    expect(motifExplanation([{ kind: "missedMaterial", gain: 3, bestSan: "Bc4+", role: null }], you)).toBe(
      "There was a chance to win material here, starting with Bc4+.",
    );
  });
});

describe("pawns (PLAN-3 phase 21)", () => {
  const you = { mover: "white" as const, opponent: "your opponent", winBefore: 55, winAfter: 40, moveLabel: "1." };

  it("counts a pawn left to be taken", () => {
    const motifs = detectMotifs(ctx("4k3/8/5n2/8/4P3/8/8/4K3 w - - 0 1", "e1d1", ev(55, ["e1d2"]), ev(40, ["f6e4", "d1e2"])));
    expect(motifs[0]).toMatchObject({ kind: "hangs", role: "pawn", square: "e4", byRole: "knight", undefended: true, lost: 1 });
    expect(motifExplanation(motifs, you)).toBe("This left your pawn on e4 undefended, and the knight on f6 can simply take it.");
  });

  it("notices a free pawn the player didn't take", () => {
    const motifs = detectMotifs(ctx("4k3/8/8/3p4/8/2N5/8/4K3 w - - 0 1", "e1e2", ev(60, ["c3d5", "e8d7"]), ev(45, ["e8d7", "e2e3"])));
    expect(motifs[0]).toMatchObject({ kind: "missedMaterial", gain: 1, role: "pawn", bestSan: "Nxd5" });
    expect(motifExplanation(motifs, you)).toBe("You could have won a pawn here with Nxd5.");
  });

  it("claims nothing from a line that stops in the middle of a capture", () => {
    // The engine's line ends on Nxe4: the exchange might go on, so no pawn is said to be lost.
    const motifs = detectMotifs(ctx("4k3/8/5n2/8/4P3/8/8/4K3 w - - 0 1", "e1d1", ev(55, ["e1d2"]), ev(40, ["f6e4"])));
    expect(motifs.filter((m) => m.kind === "hangs" || m.kind === "materialLoss")).toEqual([]);
  });
});

describe("lines and discovered attacks (PLAN-3 phase 21)", () => {
  const black = { mover: "black" as const, opponent: "your opponent", winBefore: 50, winAfter: 10, moveLabel: "1…" };

  it("finds a pin against the king", () => {
    // ...Ke8?? walks onto the diagonal: Bb5 pins the knight on c6, and the bishop takes it.
    const motifs = detectMotifs(
      ctx("3k4/8/2n5/8/3P4/8/8/4KB2 b - - 0 1", "d8e8", ev(50, ["d8d7"]), ev(90, ["f1b5", "e8e7", "b5c6", "e7d6"])),
    );
    expect(motifs[0]).toMatchObject({ kind: "pin", byRole: "bishop", front: { square: "c6", role: "knight" }, back: { square: "e8", role: "king" }, lost: 3 });
    expect(motifExplanation(motifs, black)).toBe(
      "After Bb5, your knight on c6 is caught in a [[pin]]: moving it would expose your king. Your opponent wins material.",
    );
  });

  it("finds a skewer of king and queen", () => {
    const motifs = detectMotifs(
      ctx("8/6q1/4k3/8/8/8/8/2B4K b - - 0 1", "e6e5", ev(50, ["e6f5"]), ev(99, ["c1b2", "e5e6", "b2g7", "e6f5"])),
    );
    expect(motifs[0]).toMatchObject({ kind: "skewer", front: { square: "e5", role: "king" }, back: { square: "g7", role: "queen" }, lost: 9 });
    expect(motifExplanation(motifs, black)).toBe("After Bb2+, your king is attacked with your queen on g7 behind it, a [[skewer]]. Your opponent wins material.");
  });

  it("finds a discovered check that wins the queen", () => {
    // ...Kg7?? stands on the bishop's diagonal: Nc6+ uncovers check and attacks the queen.
    const motifs = detectMotifs(
      ctx("3q2k1/8/8/8/3N4/8/1B6/7K b - - 0 1", "g8g7", ev(50, ["g8f7"]), ev(99, ["d4c6", "g7g8", "c6d8", "g8f8"])),
    );
    expect(motifs[0]).toMatchObject({ kind: "discovered", byRole: "knight", front: { square: "g7", role: "king" }, lost: 9 });
    expect(motifExplanation(motifs, black)).toBe(
      "After Nc6+, moving the knight uncovers an attack on your king, a [[discovered]] attack. Your opponent wins material.",
    );
  });

  it("says what shape a missed win had", () => {
    const motifs = detectMotifs(
      ctx("r3k3/8/8/1N6/8/8/8/4K3 w - - 0 1", "e1e2", ev(95, ["b5c7", "e8d7", "c7a8", "d7c8"]), ev(50, ["a8a5", "e2e3"])),
    );
    expect(motifs[0]).toMatchObject({ kind: "missedMaterial", bestSan: "Nc7+", tactic: { kind: "fork" } });
    expect(motifExplanation(motifs, { ...black, mover: "white" })).toBe(
      "There was a chance to win material here, starting with Nc7+. It attacks their king and their rook on a8 at once, a [[fork]].",
    );
  });
});

describe("promotions, trades and the king's shelter (PLAN-3 phase 21)", () => {
  const you = { mover: "white" as const, opponent: "your opponent", winBefore: 60, winAfter: 30, moveLabel: "1." };

  it("notices a promotion the better move had", () => {
    const motifs = detectMotifs(ctx("4k3/1P6/8/8/8/8/8/4K3 w - - 0 1", "e1e2", ev(99, ["b7b8q", "e8d7"]), ev(60, ["e8d7", "e2e3"])));
    expect(motifs.find((m) => m.kind === "missedPromotion")).toMatchObject({ bestSan: "b8=Q+", square: "b8" });
  });

  it("notices a pawn let through to promote", () => {
    const motifs = detectMotifs(
      ctx("4k3/8/8/8/8/8/1p2K3/1R6 w - - 0 1", "b1h1", ev(50, ["e2d2"]), ev(1, ["b2b1q", "h1h8", "e8d7", "h8h7"])),
    );
    expect(motifs.find((m) => m.kind === "allowsPromotion")).toMatchObject({ square: "b1", firstSan: "b1=Q" });
  });

  it("flags a trade made while behind", () => {
    const motifs = detectMotifs(ctx("3rk3/8/8/8/8/8/8/R2RK3 b - - 0 1", "d8d1", ev(10, ["e8e7", "a1a7"]), ev(3, ["e1d1", "e8e7"])));
    expect(motifs[0]).toEqual({ kind: "tradeWhenBehind", behind: 5, role: "rook" });
  });

  it("flags a trade passed up while ahead", () => {
    const motifs = detectMotifs(ctx("3rk3/8/8/8/8/8/8/R2RK3 w - - 0 1", "a1a7", ev(99, ["d1d8", "e8d8"]), ev(90, ["e8e7", "a7a1"])));
    expect(motifs[0]).toEqual({ kind: "avoidedTrade", ahead: 5, bestSan: "Rxd8+" });
    expect(motifExplanation(motifs, you)).toMatch(/^You were 5 points of material ahead\. Rxd8\+ would have swapped off a piece/);
  });

  it("flags a pawn moved from in front of the castled king when the attack comes", () => {
    const motifs = detectMotifs(ctx("3qk3/8/8/8/8/8/5PPP/6K1 w - - 0 1", "g2g4", ev(50, ["g1h1"]), ev(20, ["d8d1", "g1g2"])));
    expect(motifs[0]).toEqual({ kind: "kingOpened", pawnFrom: "g2", firstSan: "Qd1+", check: true });
  });

  it("leaves a quiet pawn move alone when nothing comes at the king", () => {
    const motifs = detectMotifs(ctx("3qk3/8/8/8/8/8/5PPP/6K1 w - - 0 1", "h2h3", ev(50, ["g1h1"]), ev(40, ["e8e7", "g1h2"])));
    expect(motifs.find((m) => m.kind === "kingOpened")).toBeUndefined();
  });
});

describe("an explanation for a game that isn't yours", () => {
  it("names the sides instead of you and your opponent", () => {
    expect(thirdPerson("Before this move, you were winning. After it, your opponent was a little better.", "black")).toBe("Before this move, Black was winning. After it, White was a little better.");
    expect(thirdPerson("You could have won a pawn here with Bxd5.", "white")).toBe("White could have won a pawn here with Bxd5.");
    expect(thirdPerson("On a5 your knight controls only 4 squares; where it was, it controlled 8.", "white")).toBe("On a5 White's knight controls only 4 squares; where it was, it controlled 8.");
    expect(thirdPerson("when you're ahead, every trade brings a won endgame closer", "black")).toBe("when Black is ahead, every trade brings a won endgame closer");
  });
});

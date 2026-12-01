import { describe, expect, it } from "vitest";
import {
  START_FEN,
  attackersOf,
  gameEnd,
  isCheck,
  isPromotion,
  legalDests,
  passFen,
  playUci,
  positionKey,
  pvToSan,
  replaySan,
  sideToMove,
  validateFen,
} from "./position";

describe("positionKey", () => {
  it("ignores move counters so transpositions match", () => {
    // 1.Nf3 Nf6 2.Nc3 Nc6 and 1.Nc3 Nc6 2.Nf3 Nf6 reach the same position.
    const a = replaySan(START_FEN, ["Nf3", "Nf6", "Nc3", "Nc6"]).at(-1)!.fen;
    const b = replaySan(START_FEN, ["Nc3", "Nc6", "Nf3", "Nf6"]).at(-1)!.fen;
    expect(positionKey(a)).toBe(positionKey(b));
    expect(positionKey(START_FEN)).toBe("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -");
  });
});

describe("legal moves", () => {
  it("lists the 20 opening moves", () => {
    const dests = legalDests(START_FEN);
    const count = [...dests.values()].reduce((n, d) => n + d.length, 0);
    expect(count).toBe(20);
  });

  it("draws a diagram that is not a legal position, without moves, instead of throwing", () => {
    // A book diagram of a check, read as the checking side's move: White to move with Black in check.
    const diagram = "1k4R1/p7/1pp3B1/8/3b4/6P1/2r2PKP/8 w - - 0 1";
    expect("error" in validateFen(diagram)).toBe(true);
    expect(legalDests(diagram).size).toBe(0);
    expect(sideToMove(diagram)).toBe("white");
    expect(isCheck(diagram)).toBe(false);
    expect(playUci(diagram, "g8b8")).toBeNull();
    // The same diagram with the move given to the side in check is an ordinary position.
    const fixed = diagram.replace(" w ", " b ");
    expect(isCheck(fixed)).toBe(true);
    expect(legalDests(fixed).size).toBeGreaterThan(0);
  });

  it("rejects illegal moves", () => {
    expect(playUci(START_FEN, "e2e5")).toBeNull();
    expect(() => replaySan(START_FEN, ["e4", "e5", "Ke2", "Ke7", "Kd5"])).toThrow(/Illegal move Kd5/);
  });

  it("detects promotions", () => {
    const fen = "8/4P3/8/8/8/8/k7/4K3 w - - 0 1";
    expect(isPromotion(fen, "e7", "e8")).toBe(true);
    expect(isPromotion(fen, "e1", "e2")).toBe(false);
    expect(playUci(fen, "e7e8n")).toContain("4N3");
  });
});

describe("gameEnd", () => {
  it("recognises checkmate, stalemate and ongoing games", () => {
    const mate = replaySan(START_FEN, ["e4", "e5", "Bc4", "Nc6", "Qh5", "Nf6", "Qxf7#"]).at(-1)!.fen;
    expect(gameEnd(mate)).toEqual({ kind: "checkmate", winner: "white" });
    expect(gameEnd("7k/5Q2/6K1/8/8/8/8/8 b - - 0 1")).toEqual({ kind: "stalemate" });
    expect(gameEnd("8/8/4k3/8/8/4K3/8/8 w - - 0 1")).toEqual({ kind: "insufficient" });
    expect(gameEnd(START_FEN)).toBeNull();
  });
});

describe("validateFen", () => {
  it("accepts good FENs and explains bad ones", () => {
    expect(validateFen(START_FEN)).toEqual({ fen: START_FEN });
    expect(validateFen("not a fen")).toHaveProperty("error");
    expect(validateFen("8/8/8/8/8/8/8/8 w - - 0 1")).toHaveProperty("error"); // no kings
  });
});

describe("pvToSan", () => {
  it("converts engine moves and stops at the first illegal one", () => {
    expect(pvToSan(START_FEN, ["e2e4", "e7e5", "g1f3"])).toEqual(["e4", "e5", "Nf3"]);
    expect(pvToSan(START_FEN, ["e2e4", "e2e4"])).toEqual(["e4"]);
  });

  it("passes the move to the other side, to ask what is threatened", () => {
    // After 1.e4 the en passant square is dropped and it is White's move again.
    expect(passFen("rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1")).toBe("rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 1");
    // In check there is no passing: the other side could take the king.
    expect(passFen("rnbqkbnr/ppp1pppp/8/1B1p4/4P3/8/PPPP1PPP/RNBQK1NR b KQkq - 1 2")).toBeNull();
    // Nor when the game is over.
    expect(passFen("rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3")).toBeNull();
  });

  it("lists the pieces attacking a square", () => {
    const fen = "r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3";
    expect(attackersOf(fen, "e5", "white")).toEqual(["f3"]);
    expect(attackersOf(fen, "e5", "black")).toEqual(["c6"]);
    expect(attackersOf(fen, "a4", "white")).toEqual([]);
  });
});

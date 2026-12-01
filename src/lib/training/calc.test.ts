import { describe, expect, it } from "vitest";
import { attackChanges, questionFor, trackPieces } from "./calc";

const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

describe("following a line in your head", () => {
  it("tracks where each piece ends up, and which were taken", () => {
    const fate = trackPieces(START, ["e2e4", "d7d5", "e4d5", "d8d5", "b1c3"]);
    expect(fate.get("e2")).toBeNull(); // the pawn took on d5 and was taken
    expect(fate.get("d7")).toBeNull();
    expect(fate.get("d8")).toBe("d5");
    expect(fate.get("b1")).toBe("c3");
    expect(fate.get("a1")).toBe("a1");
  });

  it("moves the rook when the king castles", () => {
    const fen = "r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1";
    const fate = trackPieces(fen, ["e1g1", "e8c8"]);
    expect(fate.get("h1")).toBe("f1");
    expect(fate.get("e1")).toBe("g1");
    expect(fate.get("a8")).toBe("d8");
  });

  it("asks where a piece that moved earlier stands, or about check and mate at the end", () => {
    const line = { fen: START, ucis: ["e2e4", "e7e5", "g1f3", "b8c6"], sans: ["e4", "e5", "Nf3", "Nc6"], endFen: "r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3" };
    const q = questionFor(line, () => 0);
    expect(q.kind).toBe("where");
    if (q.kind === "where") {
      // Not the piece that made the last move (c6), which the text gives away.
      expect(q.to).not.toBe("c6");
      expect(trackPieces(START, line.ucis).get(q.from)).toBe(q.to);
    }
    // The fool's mate ends in mate: asked as check, checkmate or neither.
    const mate = { fen: START, ucis: ["f2f3", "e7e5", "g2g4", "d8h4"], sans: ["f3", "e5", "g4", "Qh4#"], endFen: "rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3" };
    expect(questionFor(mate, () => 0)).toEqual({ kind: "status", answer: "mate" });
  });

  it("asks whether a piece is attacked at the end, for pieces whose answer changed", () => {
    const line = { fen: START, ucis: ["e2e4", "e7e5", "g1f3", "b8c6"], sans: ["e4", "e5", "Nf3", "Nc6"], endFen: "r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3" };
    const changes = attackChanges(line);
    // Only the pawn from e7 changed: the knight on f3 attacks it on e5.
    expect(changes).toEqual([{ kind: "attacked", from: "e7", now: "e5", piece: "black pawn", answer: true, by: ["f3"] }]);
    expect(questionFor(line, () => 0.9).kind).toBe("attacked");
    // A piece that steps away from an attack: the knight on e5 is attacked by the pawn on d6, and retreats.
    const away = { fen: "4k3/8/3p4/4N3/8/8/8/4K3 w - - 0 1", ucis: ["e5f3", "e8e7"], sans: ["Nf3", "Ke7"], endFen: "8/4k3/3p4/8/8/5N2/8/4K3 w - - 2 2" };
    expect(attackChanges(away)).toEqual([{ kind: "attacked", from: "e5", now: "f3", piece: "white knight", answer: false, by: [] }]);
  });
});

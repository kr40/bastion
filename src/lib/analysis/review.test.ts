import { describe, expect, it } from "vitest";
import { tuesdayGame } from "@/data/sample/games";
import { START_FEN, gamePositions } from "@/lib/chess/position";
import { buildReview } from "./review";
import type { PositionEval } from "./types";

/**
 * The sample game was analysed by real Stockfish; rebuild per-position evals
 * from it to check the review pipeline end to end without running an engine.
 */
function sampleEvals(): PositionEval[] {
  const plies = tuesdayGame.plies;
  const fens = gamePositions(START_FEN, plies.map((p) => p.uci));
  return fens.map((_, i) => {
    const before = plies[i];
    const whiteWin = i === 0 ? 50 : plies[i - 1].whiteWin;
    return { cp: null, mate: i === fens.length - 1 ? 0 : null, whiteWin, depth: 18, pv: before ? [before.bestUci] : [] };
  });
}

describe("buildReview", () => {
  const review = buildReview({
    startFen: START_FEN,
    moves: tuesdayGame.plies.map((p) => p.uci),
    positions: sampleEvals(),
    playerColor: "black",
    bookPlies: 8,
    white: "rookpusher_88",
    black: "you",
    result: "1-0",
    termination: "Checkmate",
  });

  it("classifies the same moves the engine flagged", () => {
    const flagged = review.plies.filter((p) => p.cls).map((p) => `${p.index}:${p.cls}`);
    expect(flagged).toContain("25:blunder");
    expect(flagged).toContain("9:inaccuracy");
  });

  it("treats book moves as book", () => {
    expect(review.plies.slice(0, 8).every((p) => p.book && p.cls === null)).toBe(true);
  });

  it("picks the player's biggest moments, in game order", () => {
    expect(review.moments.map((m) => m.ply)).toEqual([...review.moments.map((m) => m.ply)].sort((a, b) => a - b));
    expect(review.moments.every((m) => review.plies[m.ply].mover === "black")).toBe(true);
    expect(review.moments.some((m) => m.ply === 25 && m.title === "The turning point")).toBe(true);
  });

  it("writes a story and a better line", () => {
    expect(review.story).toMatch(/^You lost to rookpusher_88 with Black in 16 moves \(checkmate\)\./);
    const m = review.moments.find((x) => x.ply === 25)!;
    expect(m.better).toMatch(/^Better was 13…Bg5\+/);
  });

  it("doesn't invent a winner for a game with no result", () => {
    const unfinished = buildReview({
      startFen: START_FEN,
      moves: tuesdayGame.plies.map((p) => p.uci),
      positions: sampleEvals(),
      playerColor: "black",
      bookPlies: 8,
      white: "rookpusher_88",
      black: "you",
      result: "*",
      termination: null,
    });
    expect(unfinished.story).toMatch(/^You played Black against rookpusher_88\. The game has no result; it stopped after 16 moves\./);
    expect(unfinished.story).not.toMatch(/lost to|beat|drew/);
  });
});

describe("grading in positions that are already bad", () => {
  // White is a rook down already (about -6). Qd4?? leaves the queen where the knight takes it; Qe2 kept it.
  const start = "r3k2r/ppp2ppp/2n5/8/8/8/PPP2PPP/3QK3 w kq - 0 1";
  const ev = (cp: number, whiteWin: number, pv: string[]): PositionEval => ({ cp, mate: null, whiteWin, depth: 18, pv });
  const review = (played: string, after: PositionEval) =>
    buildReview({
      startFen: start,
      moves: [played],
      positions: [ev(-600, 9, ["d1e2", "e8g8", "e2e4", "f8e8", "e4c4"]), after],
      playerColor: "white",
      bookPlies: 0,
      white: "you",
      black: "them",
      result: "0-1",
      termination: null,
    });

  it("calls a queen lost for nothing a blunder even though winning chances barely moved", () => {
    const r = review("d1d4", ev(-1500, 3, ["c6d4", "e1d2", "e8c8", "d2c1", "d4e2"]));
    expect(r.plies[0].loss).toBeLessThan(10); // by winning chances alone: a small slip
    expect(r.plies[0].cls).toBe("blunder");
    expect(r.moments[0]).toMatchObject({ ply: 0, kind: "blunder" });
  });

  it("leaves a quiet second-best move alone", () => {
    const r = review("d1d2", ev(-640, 8, ["e8g8", "d2e3", "f8e8", "e3d2", "a8d8"]));
    expect(r.plies[0].cls).toBeNull();
  });

  it("counts the piece lost beside the accuracy, and not a quiet move", () => {
    expect(review("d1d4", ev(-1500, 3, ["c6d4", "e1d2", "e8c8", "d2c1", "d4e2"])).piecesLost).toEqual({ white: 1, black: 0 });
    expect(review("d1d2", ev(-640, 8, ["e8g8", "d2e3", "f8e8", "e3d2", "a8d8"])).piecesLost).toEqual({ white: 0, black: 0 });
  });
});

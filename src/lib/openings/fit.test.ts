import { describe, expect, it } from "vitest";
import { OPENINGS, openingBySlug } from "@/data/openings";
import { START_FEN, gamePositions, positionKey, replaySan } from "@/lib/chess/position";
import type { Color } from "@/lib/chess/types";
import { type FitGame, indexGames, lessonSides, lessonStartKeys, openingFit } from "./fit";

function game(sans: string[], you: Color, points: number): FitGame {
  const ucis = replaySan(START_FEN, sans).map((m) => m.uci);
  return { keys: gamePositions(START_FEN, ucis).map(positionKey), ucis, you, points };
}

const times = <T,>(n: number, make: () => T): T[] => Array.from({ length: n }, make);

describe("how a lesson fits your games", () => {
  const twoKnights = openingBySlug("two-knights-defense")!;

  it("finds the move where you usually leave the lesson", () => {
    const games = [
      ...times(6, () => game(["e4", "e5", "Nf3", "Nc6", "Bc4", "h6", "d4"], "black", 0)),
      ...times(4, () => game(["e4", "e5", "Nf3", "Nc6", "Bc4", "Nf6", "d3", "Bc5"], "black", 1)),
      // As White the same position is not your lesson.
      ...times(5, () => game(["e4", "e5", "Nf3", "Nc6", "Bc4", "h6"], "white", 1)),
    ];
    const fit = openingFit(twoKnights, indexGames(games));
    expect(fit.games).toBe(4); // only the games that reach the Two Knights itself
    expect(fit.score).toBe(100);
    expect(fit.leaves).toHaveLength(1);
    expect(fit.leaves[0]).toMatchObject({ moveNo: "3…", played: "h6", playedGames: 6, playedScore: 0, lesson: "Nf6", lessonGames: 4, lessonScore: 100, reached: 10 });
  });

  it("says nothing about an opening you never play", () => {
    const games = times(20, () => game(["e4", "e5", "Nf3", "Nc6", "Bc4", "Bc5"], "black", 0.5));
    const caro = openingFit(openingBySlug("caro-kann")!, indexGames(games));
    expect(caro.games).toBe(0);
    expect(caro.leaves).toEqual([]);
  });

  it("counts each chapter by the first position that is its own", () => {
    const games = [
      ...times(3, () => game(["e4", "e5", "Nf3", "Nc6", "Bc4", "Nf6", "Nc3", "Nxe4"], "black", 1)),
      ...times(2, () => game(["e4", "e5", "Nf3", "Nc6", "Bc4", "Nf6", "d4", "exd4"], "black", 0)),
    ];
    const fit = openingFit(twoKnights, indexGames(games));
    expect(fit.chapters["nc3-fork-trick"]).toEqual({ reached: 3, score: 100 });
    expect(fit.chapters["d4"]).toEqual({ reached: 2, score: 0 });
    expect(fit.chapters["ng5"].reached).toBe(0);
  });

  it("counts a system through every move order it covers", () => {
    const london = openingBySlug("london-black")!;
    const games = [
      ...times(2, () => game(["d4", "d5", "Bf4", "Nf6"], "black", 1)),
      ...times(3, () => game(["d4", "d5", "Nf3", "Nf6", "Bf4", "e6"], "black", 0)),
    ];
    expect(openingFit(london, indexGames(games)).games).toBe(5);
  });

  it("treats the two ways of writing castling as the same move", () => {
    const ruy = openingBySlug("ruy-lopez-black")!;
    const line = ["e4", "e5", "Nf3", "Nc6", "Bb5", "a6", "Ba4", "Nf6", "O-O", "Be7", "Re1", "b5", "Bb3", "d6", "c3", "O-O"];
    const g = game(line, "black", 1);
    const asEngine = { ...g, ucis: g.ucis.map((u) => (u === "e8h8" ? "e8g8" : u === "e1h1" ? "e1g1" : u)) };
    const fit = openingFit(ruy, indexGames(times(6, () => asEngine)));
    expect(fit.leaves).toEqual([]);
  });

  it("gives every lesson a starting position and a side", () => {
    for (const o of OPENINGS) {
      expect(lessonStartKeys(o).length, o.slug).toBe(1 + (o.covers?.length ?? 0));
      expect(lessonSides(o).length, o.slug).toBeGreaterThan(0);
    }
  });
});

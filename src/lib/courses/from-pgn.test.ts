import { describe, expect, it } from "vitest";
import { playUci } from "@/lib/chess/position";
import { courseFromPgn, pgnCourseId, splitGames } from "./from-pgn";

const PGN = `[Event "Opening notes: The Italian"]
[White "?"]
[Black "?"]

{ The quiet Italian. } 1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 { Both bishops aim at f7 and f2. } (3... Nf6 4. Ng5 { The Fried Liver try. } d5) 4. c3 Nf6 *

[Event "Casual game"]
[White "Morphy, Paul"]
[Black "Duke Karl"]
[Date "1858.??.??"]

1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 1-0
`;

describe("a course from a PGN", () => {
  it("splits a file into its games", () => {
    expect(splitGames(PGN)).toHaveLength(2);
    expect(splitGames("")).toEqual([]);
  });

  it("makes a section for each game, named from its headers", () => {
    const built = courseFromPgn("pgn-test", "Test", PGN);
    if ("error" in built) throw new Error(built.error);
    expect(built.games).toBe(2);
    expect(built.course.book!.sections.map((s) => s.title)).toEqual(["The Italian", "Morphy, Paul against Duke Karl, 1858"]);
    expect(built.course.exercises).toEqual([]);
  });

  it("keeps the comments, and links every move to its position, side lines included", () => {
    const built = courseFromPgn("pgn-test", "Test", PGN);
    if ("error" in built) throw new Error(built.error);
    const blocks = built.course.book!.sections[0].blocks;
    const text = blocks.flatMap((b) => (b.t === "p" ? [b.text] : []));
    expect(text).toContain("The quiet Italian.");
    expect(text).toContain("Both bishops aim at f7 and f2.");
    expect(text.some((t) => t.startsWith("(3...Nf6 4.Ng5 The Fried Liver try. 4...d5)"))).toBe(true);
    // Each linked move's text is the move, and its position follows from the one before.
    for (const b of blocks) {
      if (b.t !== "p" || !b.moves) continue;
      for (const m of b.moves) expect(b.text.slice(m.s, m.e)).toMatch(/^[KQRBNa-hO]/);
    }
    const first = blocks.find((b) => b.t === "p" && b.moves)!;
    if (first.t !== "p") throw new Error("no moves");
    expect(first.text.startsWith("1.e4 e5 2.Nf3 Nc6 3.Bc4 Bc5")).toBe(true);
    let fen = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
    for (const m of first.moves!) {
      fen = playUci(fen, m.uci)!;
      expect(m.fen.split(" ")[0]).toBe(fen.split(" ")[0]);
    }
    // The whole game can be opened on the analysis board.
    const game = blocks.find((b) => b.t === "game");
    expect(game?.t === "game" && game.moves.slice(0, 3)).toEqual(["e2e4", "e7e5", "g1f3"]);
  });

  it("says so when there is nothing to read", () => {
    expect(courseFromPgn("pgn-x", "X", "not a game at all")).toHaveProperty("error");
    expect(pgnCourseId("My Študy: Italian!")).toBe("pgn-my-study-italian");
  });
});

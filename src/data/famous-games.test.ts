import { describe, expect, it } from "vitest";
import { START_FEN, gameEnd, replaySan } from "@/lib/chess/position";
import { FAMOUS_GAMES, GAME_ERAS } from "./famous-games";

describe("games you must know", () => {
  it("have unique ids, and each falls in one period", () => {
    const ids = FAMOUS_GAMES.map((g) => g.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const g of FAMOUS_GAMES) expect(GAME_ERAS.filter((e) => g.year >= e.from && g.year <= e.to).length, g.id).toBe(1);
  });

  for (const g of FAMOUS_GAMES) {
    it(`${g.id}: every move is legal and has its note`, () => {
      // Throws on an illegal move, so a slip in copying a game shows here.
      const played = replaySan(START_FEN, g.moves.map(([san]) => san));
      expect(played.length).toBe(g.moves.length);
      for (const [san, note] of g.moves) expect(note.length, `${g.id} ${san}`).toBeGreaterThan(5);
      const end = gameEnd(played.at(-1)!.fen);
      if (g.mate) {
        expect(end?.kind).toBe("checkmate");
        expect(end && "winner" in end ? end.winner : null).toBe(g.result === "1-0" ? "white" : "black");
      }
      expect(g.story.length).toBeGreaterThanOrEqual(2);
      expect(g.look.length).toBeGreaterThanOrEqual(2);
      expect(g.blurb.length).toBeGreaterThan(20);
      expect(g.after.length).toBeGreaterThan(40);
    });
  }
});

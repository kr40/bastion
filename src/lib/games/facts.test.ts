import { describe, expect, it } from "vitest";
import { gameFacts } from "./facts";

const base = { white: "player1", black: "opponent1", whiteRating: 650, blackRating: 613, day: "Friday", site: "Chess.com", timeControl: "Blitz 3+0" };

describe("the facts of a game", () => {
  it("names the opponent with their rating, and says the result once", () => {
    expect(gameFacts({ ...base, result: "1/2-1/2", termination: "Draw by repetition", you: "white" })).toEqual([
      { pill: "Draw", tone: "draw", text: "by repetition" },
      { text: "Friday on Chess.com" },
      { text: "Blitz 3+0" },
      { text: "You, White", strong: "650" },
      { text: "opponent1", strong: "613" },
    ]);
  });

  it("tells a win from a loss by your colour", () => {
    expect(gameFacts({ ...base, result: "0-1", termination: "Checkmate", you: "white" })[0]).toEqual({ pill: "Lost", tone: "bad", text: "by checkmate" });
    expect(gameFacts({ ...base, result: "0-1", termination: "Resignation", you: "black" })[0]).toEqual({ pill: "Won", tone: "good", text: "by resignation" });
    expect(gameFacts({ ...base, result: "1/2-1/2", termination: "Draw, not enough material", you: "black" })[0]).toEqual({ pill: "Draw", tone: "draw", text: "not enough material" });
    expect(gameFacts({ ...base, result: "1/2-1/2", termination: "Stalemate", you: "black" })[0]).toEqual({ pill: "Draw", tone: "draw", text: "by stalemate" });
    expect(gameFacts({ ...base, result: "0-1", termination: null, you: "black" })[0]).toEqual({ pill: "Won", tone: "good", text: undefined });
  });

  it("says who won, the event and both ratings for a game that is not yours", () => {
    expect(gameFacts({ white: "Cvitan, Ognjen", black: "Kovacevic, Blazimir", whiteRating: 2388, blackRating: 2363, result: "1-0", termination: null, you: null, event: "Round 3", day: null, site: null, timeControl: null })).toEqual([
      { pill: "1\u20130", tone: "draw", text: "Cvitan won" },
      { text: "Round 3" },
      { text: "Cvitan, Ognjen", strong: "2388" },
      { text: "Kovacevic, Blazimir", strong: "2363" },
    ]);
  });

  it("leaves out what is not known: no result for a game still being played, no player without a rating", () => {
    expect(gameFacts({ white: "A", black: "B", whiteRating: null, blackRating: null, result: "*", termination: null, you: null, event: "Tata Steel, 2025", day: null, site: null, timeControl: null })).toEqual([{ text: "Tata Steel, 2025" }]);
  });
});

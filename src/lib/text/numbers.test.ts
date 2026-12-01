import { describe, expect, it } from "vitest";
import { splitNumbers } from "./numbers";

const nums = (t: string) => splitNumbers(t).flatMap((p) => (typeof p === "string" ? [] : [p.n]));

describe("splitNumbers: the figures in a sentence of plain words", () => {
  it("finds counts and percentages, and keeps the words", () => {
    expect(splitNumbers("After two losses in a row you score 37% (8 games); overall 72%.")).toEqual([
      "After two losses in a row you score ",
      { n: "37%" },
      " (",
      { n: "8" },
      " games); overall ",
      { n: "72%" },
      ".",
    ]);
    expect(nums("Any puzzle of the 6,193,530 in the app")).toEqual(["6,193,530"]);
    expect(nums("Last 8 weeks: 15 opening answers, 87% right first time.")).toEqual(["8", "15", "87%"]);
    expect(nums("3.6 mistakes a game, +171 this week, −3 since then")).toEqual(["3.6", "+171", "−3"]);
  });

  it("leaves moves and squares alone", () => {
    expect(nums("Punish 8.Ng4 with 8…Qxf2+ on f2, and e4 after 1.e4 e5")).toEqual([]);
    expect(nums("After 8...f5 the bishop on c4 is loose")).toEqual([]);
    expect(nums("You castle early, usually by move 11.")).toEqual(["11"]);
  });

  it("leaves a year named as one alone, but counts a rating", () => {
    expect(nums("now, best in November 2026")).toEqual([]);
    expect(nums("games from 2017 to 2026")).toEqual([]);
    expect(nums("Your recent games are around 907.")).toEqual(["907"]);
    expect(nums("an opponent rated about 2000")).toEqual(["2000"]);
  });

  it("does not take a figure out of a word", () => {
    expect(nums("Maia-3 picks the moves, in the B12 Caro-Kann, in 3D")).toEqual([]);
    // A time control is two figures; the plus between them is not a sign.
    expect(nums("Rapid 10+0")).toEqual(["10", "0"]);
  });
});

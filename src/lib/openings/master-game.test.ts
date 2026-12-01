import { describe, expect, it } from "vitest";
import { masterGameHref } from "./master-game";

describe("links to master games", () => {
  it("opens a game from your reference databases by its place there", () => {
    expect(masterGameHref("5-6006633")).toBe("/analysis?ref=5-6006633");
  });
  it("opens a game from the Lichess masters database by its id", () => {
    expect(masterGameHref("aRWPtH7a")).toBe("/analysis?game=aRWPtH7a");
    // Eight digits are still a Lichess id: a reference always has a dash.
    expect(masterGameHref("12345678")).toBe("/analysis?game=12345678");
  });
});

import { describe, expect, it } from "vitest";
import { parsePosition } from "./parse-position";
import { START_FEN } from "./position";

describe("finding a position from typed moves", () => {
  it("reads moves with or without numbers, and FENs", () => {
    const a = parsePosition("e4 c5 Nf3 d6");
    const b = parsePosition("1. e4 c5 2. Nf3 d6 *");
    const c = parsePosition("1.e4 c5 2.Nf3 d6");
    expect("fen" in a && a.line).toEqual(["e4", "c5", "Nf3", "d6"]);
    expect(b).toEqual(a);
    expect(c).toEqual(a);
    expect(parsePosition("1. e4 e5 2. Nf3 2... Nc6")).toMatchObject({ line: ["e4", "e5", "Nf3", "Nc6"] });
    expect(parsePosition("")).toEqual({ fen: START_FEN, line: [] });
    expect(parsePosition("8/8/4k3/8/2PK4/8/1P6/8 w - - 0 1")).toMatchObject({ line: [] });
  });
  it("says which move is wrong", () => {
    expect(parsePosition("e4 e5 Ke2 Nf6 Nf4")).toEqual({ error: "Nf4 isn't a legal move there." });
  });
});

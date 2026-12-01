import { describe, expect, it } from "vitest";
import { START_FEN, positionKey, replaySan, uciToSan } from "@/lib/chess/position";
import { findLeftBook, type RepMove } from "./repertoire";

/** A White repertoire from a SAN line: your move in every position where it's White's turn. */
function whiteRep(sans: string[]) {
  const rep = new Map<string, RepMove>();
  let fen = START_FEN;
  replaySan(START_FEN, sans).forEach((m, i) => {
    if (i % 2 === 0) rep.set(positionKey(fen), { fen, uci: m.uci, san: uciToSan(fen, m.uci)!, source: "test" });
    fen = m.fen;
  });
  return rep;
}
const ucis = (sans: string[]) => replaySan(START_FEN, sans).map((m) => m.uci);

describe("findLeftBook", () => {
  const rep = whiteRep(["e4", "e5", "Nf3", "Nc6", "Bc4", "Bc5", "c3"]);

  it("spots when you deviate from your own move", () => {
    const lb = findLeftBook(START_FEN, ucis(["e4", "e5", "Nf3", "Nc6", "Bb5"]), "white", rep);
    expect(lb).toMatchObject({ who: "you", ply: 4, played: "Bb5", expected: "Bc4" });
  });

  it("spots when the opponent plays something you haven't prepared", () => {
    const lb = findLeftBook(START_FEN, ucis(["e4", "e5", "Nf3", "d6", "d4"]), "white", rep);
    expect(lb).toMatchObject({ who: "them", ply: 3, played: "d6" });
    // The position to prepare is after their move, with you to move.
    expect(lb!.fen.split(" ")[1]).toBe("w");
  });

  it("returns null when the game stays in book or never enters it", () => {
    expect(findLeftBook(START_FEN, ucis(["e4", "e5", "Nf3", "Nc6", "Bc4", "Bc5", "c3"]), "white", rep)).toBeNull();
    expect(findLeftBook(START_FEN, ucis(["e4", "e5"]), "black", new Map())).toBeNull();
  });
});

describe("repertoirePaths", () => {
  it("finds the line to every prepared position, through any reply", async () => {
    const { repertoirePaths } = await import("./training");
    const rep = whiteRep(["e4", "e5", "Nf3", "Nc6", "Bc4"]);
    // A second reply to 1.e4 that you've also prepared.
    const afterE4c5 = replaySan(START_FEN, ["e4", "c5"]).at(-1)!.fen;
    rep.set(positionKey(afterE4c5), { fen: afterE4c5, uci: "g1f3", san: "Nf3", source: "test" });
    const paths = repertoirePaths(rep, "white");
    expect(paths.size).toBe(4);
    expect(paths.get(positionKey(START_FEN))).toEqual([]);
    expect(paths.get(positionKey(afterE4c5))).toEqual(ucis(["e4", "c5"]));
  });
});

import { describe, expect, it } from "vitest";
import { decodeMove, polyglotKey } from "./polyglot";
import { START_FEN, replaySan } from "./position";

const after = (sans: string[]) => replaySan(START_FEN, sans).at(-1)!.fen;

describe("Polyglot keys", () => {
  // The test positions from the Polyglot book format specification.
  it.each([
    [[], "463b96181691fc9c"],
    [["e4"], "823c9b50fd114196"],
    [["e4", "d5"], "0756b94461c50fb0"],
    [["e4", "d5", "e5"], "662fafb965db29d4"],
    [["e4", "d5", "e5", "f5"], "22a48b5a8e47ff78"],
    [["e4", "d5", "e5", "f5", "Ke2"], "652a607ca3f242c1"],
    [["e4", "d5", "e5", "f5", "Ke2", "Kf7"], "00fdd303c946bdd9"],
    [["a4", "b5", "h4", "b4", "c4"], "3c8123ea7b067637"],
    [["a4", "b5", "h4", "b4", "c4", "bxc3", "Ra3"], "5c3f9b829b279560"],
  ])("after %j", (sans, key) => {
    const fen = sans.length ? after(sans) : START_FEN;
    expect(polyglotKey(fen).toString(16).padStart(16, "0")).toBe(key);
  });
});

describe("Polyglot moves", () => {
  it("decodes moves, promotions and castling", () => {
    const enc = (from: string, to: string, promo = 0) => {
      const sq = (s: string) => (Number(s[1]) - 1) * 8 + (s.charCodeAt(0) - 97);
      return (promo << 12) | (sq(from) << 6) | sq(to);
    };
    expect(decodeMove(enc("e2", "e4"), START_FEN)).toBe("e2e4");
    expect(decodeMove(enc("a7", "a8", 4), "8/P7/8/8/8/8/8/k6K w - - 0 1")).toBe("a7a8q");
    const castleFen = "r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1";
    expect(decodeMove(enc("e1", "h1"), castleFen)).toBe("e1g1");
    expect(decodeMove(enc("e1", "a1"), castleFen)).toBe("e1c1");
    expect(decodeMove(enc("e8", "h8"), castleFen.replace(" w ", " b "))).toBe("e8g8");
    // A rook on e1 moving to h1 is just a rook move.
    expect(decodeMove(enc("e1", "h1"), "4k3/8/8/8/8/8/8/K3R3 w - - 0 1")).toBe("e1h1");
  });
});

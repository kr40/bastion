import { describe, expect, it } from "vitest";
import { formatScore, parseInfo, toWhiteView } from "./uci";

describe("parseInfo", () => {
  it("reads a centipawn line with multipv", () => {
    const info = parseInfo(
      "info depth 18 seldepth 24 multipv 2 score cp -35 nodes 123456 nps 900000 time 140 pv e7e5 g1f3 b8c6",
    );
    expect(info).toEqual({
      depth: 18,
      multipv: 2,
      cp: -35,
      mate: null,
      bound: false,
      nodes: 123456,
      pv: ["e7e5", "g1f3", "b8c6"],
    });
  });

  it("reads a mate score", () => {
    const info = parseInfo("info depth 5 score mate -2 pv e8d8 d1d8");
    expect(info?.mate).toBe(-2);
    expect(info?.cp).toBeNull();
    expect(info?.multipv).toBe(1);
  });

  it("flags bound lines as partial", () => {
    expect(parseInfo("info depth 12 score cp 40 lowerbound pv e2e4")?.bound).toBe(true);
  });

  it("ignores lines without a score or pv", () => {
    expect(parseInfo("info depth 1 currmove e2e4 currmovenumber 1")).toBeNull();
    expect(parseInfo("info string NNUE evaluation using nn-xyz.nnue")).toBeNull();
    expect(parseInfo("bestmove e2e4 ponder e7e5")).toBeNull();
  });
});

describe("toWhiteView", () => {
  const raw = { depth: 10, multipv: 1, cp: 120, mate: null, bound: false, nodes: null, pv: ["a"] };

  it("keeps White's scores as they are", () => {
    const l = toWhiteView(raw, "white");
    expect(l.cp).toBe(120);
    expect(l.whiteWin).toBeGreaterThan(55);
  });

  it("flips scores when Black is to move", () => {
    const l = toWhiteView(raw, "black");
    expect(l.cp).toBe(-120);
    expect(l.whiteWin).toBeLessThan(45);
  });

  it("turns mates into certain wins for the right side", () => {
    expect(toWhiteView({ ...raw, cp: null, mate: 3 }, "black").whiteWin).toBe(0);
    expect(toWhiteView({ ...raw, cp: null, mate: -3 }, "black").whiteWin).toBe(100);
  });
});

describe("formatScore", () => {
  it("formats pawns and mates", () => {
    expect(formatScore({ cp: 43, mate: null })).toBe("+0.4");
    expect(formatScore({ cp: -150, mate: null })).toBe("−1.5");
    expect(formatScore({ cp: 2, mate: null })).toBe("0.0");
    expect(formatScore({ cp: null, mate: 2 })).toBe("M2");
    expect(formatScore({ cp: null, mate: -4 })).toBe("−M4");
  });
});

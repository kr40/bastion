import { describe, expect, it } from "vitest";
import { forcingMates, hangingPieces, toughestReply } from "@/lib/chess/safety";
import { playUci, sideToMove } from "@/lib/chess/position";
import { createNodeEngine } from "@/lib/engine/node";
import THEMES from "@/lib/training/themes.json";
import { BASICS, BASICS_ITEMS } from "./basics";

describe("basics track", () => {
  it("has unique ids", () => {
    const ids = BASICS_ITEMS.map((i) => i.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(BASICS.length).toBe(4);
  });

  /** A position that is mate in exactly this many moves, with a defence to play against when it is two. */
  const isMateIn = (fen: string, mateIn: 1 | 2) => {
    expect(forcingMates(fen, mateIn).length).toBeGreaterThan(0);
    if (mateIn === 2) {
      expect(forcingMates(fen, 1)).toEqual([]);
      const first = forcingMates(fen, 2)[0];
      const after = playUci(fen, first)!;
      expect(toughestReply(after)).not.toBeNull();
    }
  };

  for (const item of BASICS_ITEMS) {
    if (item.kind === "mate") {
      it(`${item.id}: mates in exactly ${item.mateIn}`, () => isMateIn(item.fen, item.mateIn));
      if (item.again) it(`${item.id}, second example: mates in exactly ${item.again.mateIn}`, () => isMateIn(item.again!.fen, item.again!.mateIn));
      if (item.theme) it(`${item.id}: its puzzle theme is one the app trains`, () => expect(THEMES.some((t) => t.key === item.theme)).toBe(true));
    }
    if (item.kind === "safety") {
      it(`${item.id}: exactly one piece is in danger, and it's the answer`, () => {
        const mover = sideToMove(item.fen);
        const color = item.ask === "yours" ? mover : mover === "white" ? "black" : "white";
        expect(hangingPieces(item.fen, color).map((h) => h.square)).toEqual([item.answer]);
      });
    }
  }
});

// Engine validation of the endgames: npm run validate:lessons.
describe.skipIf(!process.env.VALIDATE)("basics endgames, engine-checked", () => {
  it("are won for the side to move, within the move limit", async () => {
    const engine = createNodeEngine("lite-single");
    await engine.whenReady();
    try {
      for (const item of BASICS_ITEMS) {
        if (item.kind !== "endgame") continue;
        const r = await engine.analyse(item.fen, { depth: 24, multiPv: 1 });
        const line = r!.lines[0];
        const white = sideToMove(item.fen) === "white";
        if (item.goal === "mate") {
          // Forced mate found, and the limit leaves room for a beginner's slower route.
          expect(line.mate, item.id).not.toBeNull();
          expect(Math.abs(line.mate!), item.id).toBeLessThanOrEqual(item.moves / 2);
        } else {
          expect(white ? line.whiteWin : 100 - line.whiteWin, item.id).toBeGreaterThan(90);
        }
      }
    } finally {
      engine.destroy();
    }
  }, 240_000);
});

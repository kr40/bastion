import { describe, expect, it } from "vitest";
import { sideToMove, validateFen } from "@/lib/chess/position";
import { createNodeEngine } from "@/lib/engine/node";
import { BASICS_ITEMS } from "./basics";
import { ENDGAME_ITEMS, ENDGAME_SECTIONS, courseItems } from "./endgames";

describe("endgame course (PLAN-3 phase 24)", () => {
  it("has unique ids, also against the basics track", () => {
    const ids = [...ENDGAME_ITEMS, ...BASICS_ITEMS].map((i) => i.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("lists only exercises that exist, each once", () => {
    const listed = ENDGAME_SECTIONS.flatMap((s) => s.items);
    expect(new Set(listed).size).toBe(listed.length);
    expect(courseItems().every((x) => x.item)).toBe(true);
    // Every new exercise is in the course.
    for (const i of ENDGAME_ITEMS) expect(listed, i.id).toContain(i.id);
  });

  for (const { item } of courseItems()) {
    it(`${item.id}: a legal position with a stated result`, () => {
      expect("error" in validateFen(item.fen), item.id).toBe(false);
      if (ENDGAME_ITEMS.includes(item)) expect(item.result, item.id).toBeDefined();
      // "Make a queen" is checked from White's side.
      if (item.goal === "promote") expect(sideToMove(item.fen)).toBe("white");
      // A draw to hold is a draw; anything else is a win.
      if (item.result) expect(item.result === "draw", item.id).toBe(item.goal === "draw");
    });
  }
});

const pieces = (fen: string) => fen.split(" ")[0].replace(/[^a-zA-Z]/g, "").length;

// By hand only (npm run validate:lessons): the engine for every position, and the online tablebase for seven pieces or fewer.
describe.skipIf(!process.env.VALIDATE)("endgame course, engine- and tablebase-checked", () => {
  it("every result matches", async () => {
    const engine = createNodeEngine("lite-single");
    await engine.whenReady();
    try {
      for (const { item } of courseItems()) {
        const expected = item.result ?? "win";
        if (pieces(item.fen) <= 7) {
          const r = await fetch(`https://tablebase.lichess.ovh/standard?fen=${encodeURIComponent(item.fen)}`, { headers: { "User-Agent": "Bastion/1.0 (+https://github.com/kr40/bastion)" } });
          const j = (await r.json()) as { category: string; dtm: number | null };
          expect(j.category === "draw" || j.category === "blessed-loss" || j.category === "cursed-win" ? "draw" : j.category, item.id).toBe(expected);
          // Mates fit in the moves allowed.
          if (item.goal === "mate" && j.dtm !== null) expect(Math.ceil(Math.abs(j.dtm) / 2), item.id).toBeLessThanOrEqual(item.moves);
          await new Promise((x) => setTimeout(x, 600));
        } else {
          const a = await engine.analyse(item.fen, { depth: 22, multiPv: 1, movetime: 20_000 });
          const l = a!.lines[0];
          const mine = sideToMove(item.fen) === "white" ? l.whiteWin : 100 - l.whiteWin;
          if (expected === "win") expect(mine, item.id).toBeGreaterThanOrEqual(75);
          else expect(Math.abs(mine - 50), item.id).toBeLessThanOrEqual(20);
        }
      }
    } finally {
      engine.destroy();
    }
  }, 600_000);
});

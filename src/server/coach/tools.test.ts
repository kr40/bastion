import { describe, expect, it } from "vitest";
import { START_FEN, replaySan } from "@/lib/chess/position";
import { checkMoves } from "@/lib/coach/legality";
import { runTool } from "./tools";

// The coach's tools against the real engine and data. No API key needed.
describe("coach tools", () => {
  const afterNc6 = replaySan(START_FEN, ["e4", "e5", "Nf3", "Nc6", "Bc4", "Nf6", "Ng5", "d5", "exd5"]).at(-1)!.fen;

  it("analyses a position and records the moves it verified", async () => {
    const r = await runTool("analyze_position", { fen: START_FEN });
    expect(r.isError).toBe(false);
    const j = JSON.parse(r.text);
    expect(j.bestLines.length).toBeGreaterThan(0);
    expect(j.bestLines[0].line).toMatch(/^1\./);
    expect(r.effects.sans.length).toBeGreaterThan(0);
  }, 60_000);

  it("judges a known blunder in the Two Knights", async () => {
    // 5…Nxd5? lets White play the Fried Liver; 5…Na5 is the main move.
    const r = await runTool("evaluate_move", { fen: afterNc6, move: "Nxd5" });
    const j = JSON.parse(r.text);
    expect(j.move).toBe("Nxd5");
    expect(typeof j.pointsLost).toBe("number");
    expect(j.bestLine).toBeTruthy();
  }, 60_000);

  it("rejects an illegal move instead of guessing", async () => {
    const r = await runTool("evaluate_move", { fen: START_FEN, move: "Qxf7" });
    expect(r.isError).toBe(true);
    expect(JSON.parse(r.text).error).toMatch(/not a legal move/);
  });

  it("finds an opening in the library and its main line passes the move check", async () => {
    const r = await runTool("lookup_opening", { query: "Caro-Kann" });
    const j = JSON.parse(r.text);
    expect(j.found).toBe(true);
    expect(j.openings[0].lesson).toBe("/learn/caro-kann");
    const check = checkMoves(`The main line goes ${j.openings[0].mainLine}.`, { sans: r.effects.sans, positions: r.effects.positions });
    expect(check.ok).toBe(true);
  });

  it("turns board and training requests into UI directives", async () => {
    const b = await runTool("show_on_board", { fen: START_FEN, arrows: [{ from: "e2", to: "e4" }, { from: "z9", to: "e4" }], caption: "The centre" });
    expect(b.effects.board).toEqual({ fen: START_FEN, arrows: [{ from: "e2", to: "e4" }], caption: "The centre" });
    const t = await runTool("add_to_training", { fen: START_FEN, move: "e4", why: "Take the centre." });
    expect(t.effects.proposal?.uci).toBe("e2e4");
  });
});

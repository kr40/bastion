import { describe, expect, it } from "vitest";
import { ROOT, endOfLine, pathTo, treeFromPgn, treeToPgn } from "@/lib/chess/tree";
import type { ScoredLine } from "@/lib/engine/uci";
import { THRESHOLDS, annotateLine } from "./annotate";

const line = (whiteWin: number, cp: number, pv: string[]): ScoredLine => ({ multipv: 1, depth: 24, cp, mate: null, whiteWin, pv });

describe("annotating a game with the engine", () => {
  it("marks moves by how much they lose, adds the better line, and keeps your own marks", () => {
    const t0 = treeFromPgn("1. e4 e5 2. Nf3 f6?! 3. Nxe5 *");
    if ("error" in t0) throw new Error(t0.error);
    const main = pathTo(t0, endOfLine(t0, ROOT));
    const evals = [
      line(55, 30, ["e2e4"]), // before 1. e4: best
      line(55, 30, ["e7e5"]), // before 1...e5: best
      line(55, 30, ["g1f3"]), // before 2. Nf3: best
      line(56, 35, ["b8c6", "f1b5"]), // before 2...f6: Nc6 was better
      line(80, 250, ["f3e5"]), // before 3. Nxe5: best (f6 lost 24 points for Black)
      line(82, 260, ["d8e7"]), // final position
    ];
    const { tree, marked } = annotateLine(t0, main, evals, THRESHOLDS.standard);
    expect(marked).toEqual({ inaccuracy: 0, mistake: 0, blunder: 1 });
    const f6 = tree.nodes[main[3]];
    expect(f6.nag).toBe("?!"); // your own mark is kept
    expect(f6.comment).toBe("+2.5");
    const parent = tree.nodes[f6.parent!];
    const alt = tree.nodes[parent.children[1]];
    expect(alt.san).toBe("Nc6");
    expect(alt.comment).toBe("+0.3");
    expect(treeToPgn(tree)).toContain("2. Nf3 f6?! {+2.5} (2... Nc6 {+0.3} 3. Bb5) 3. Nxe5");
  });

  it("leaves good moves alone and doesn't add a line that's already there", () => {
    const t0 = treeFromPgn("1. e4 (1. d4) 1... e5 *");
    if ("error" in t0) throw new Error(t0.error);
    const main = pathTo(t0, endOfLine(t0, ROOT));
    // 1. e4 loses 12 points by these numbers, but the better 1. d4 is already a side line.
    const { tree, marked } = annotateLine(t0, main, [line(60, 50, ["d2d4"]), line(48, -10, ["e7e5"]), line(48, -10, [])], THRESHOLDS.standard);
    expect(marked.mistake).toBe(1);
    expect(tree.nodes[main[0]].nag).toBe("?");
    expect(tree.nodes[ROOT].children.length).toBe(2);
    expect(tree.nodes[main[1]].nag).toBeUndefined();
  });
});

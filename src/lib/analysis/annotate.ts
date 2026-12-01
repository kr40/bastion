import { sideToMove } from "@/lib/chess/position";
import { type GameTree, addLine, annotate } from "@/lib/chess/tree";
import { formatScore, type ScoredLine } from "@/lib/engine/uci";

export interface Thresholds {
  /** Win-% points the mover loses for each mark. */
  inaccuracy: number;
  mistake: number;
  blunder: number;
}

export const THRESHOLDS: Record<"strict" | "standard" | "relaxed", Thresholds> = {
  strict: { inaccuracy: 4, mistake: 8, blunder: 15 },
  standard: { inaccuracy: 5, mistake: 10, blunder: 20 },
  relaxed: { inaccuracy: 8, mistake: 15, blunder: 25 },
};

export interface AnnotateResult {
  tree: GameTree;
  marked: { inaccuracy: number; mistake: number; blunder: number };
}

/**
 * Writes an engine's verdicts into a game: for each move in `line` (node ids
 * along the line, first move first), `evals[i]` is the engine's best line in
 * the position before move i and `evals[line.length]` the final position.
 * A move that loses at least a threshold of the mover's winning chances gets
 * ?!, ? or ??, unless you've already marked it, and the engine's better line
 * is added as a side line with its score. Moves already in the tree are kept.
 */
export function annotateLine(tree: GameTree, line: number[], evals: (ScoredLine | null)[], t: Thresholds, maxVariation = 8): AnnotateResult {
  let out = tree;
  const marked = { inaccuracy: 0, mistake: 0, blunder: 0 };
  line.forEach((id, i) => {
    const before = evals[i];
    const after = evals[i + 1];
    const node = out.nodes[id];
    if (!before || !after || node.parent === null) return;
    const parent = out.nodes[node.parent];
    const mover = sideToMove(parent.fen);
    const winBefore = mover === "white" ? before.whiteWin : 100 - before.whiteWin;
    const winAfter = mover === "white" ? after.whiteWin : 100 - after.whiteWin;
    const loss = winBefore - winAfter;
    const kind = loss >= t.blunder ? "blunder" : loss >= t.mistake ? "mistake" : loss >= t.inaccuracy ? "inaccuracy" : null;
    if (!kind || before.pv[0] === node.uci || !before.pv.length) return;
    marked[kind]++;
    if (!node.nag) out = annotate(out, id, { nag: kind === "blunder" ? "??" : kind === "mistake" ? "?" : "?!" });
    if (!out.nodes[id].comment) out = annotate(out, id, { comment: formatScore(after) });
    const hadBest = out.nodes[parent.id].children.some((c) => out.nodes[c].uci === before.pv[0]);
    if (hadBest) return;
    const r = addLine(out, parent.id, before.pv.slice(0, maxVariation));
    out = r.tree;
    const first = out.nodes[parent.id].children.find((c) => out.nodes[c].uci === before.pv[0]);
    if (first !== undefined && !out.nodes[first].comment) out = annotate(out, first, { comment: formatScore(before) });
  });
  return { tree: out, marked };
}

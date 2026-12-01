import { describe, expect, it } from "vitest";
import { ROOT, addLine, addMove, annotate, endOfLine, movetext, newTree, pathTo, promote, removeFrom, treeFromPgn, treeToPgn } from "./tree";

const sans = (t: ReturnType<typeof newTree>, ids: number[]) => ids.map((i) => t.nodes[i].san).join(" ");

describe("game tree", () => {
  const main = addLine(newTree(), ROOT, ["e2e4", "e7e5", "g1f3", "b8c6", "f1c4"]);

  it("plays a main line", () => {
    expect(sans(main.tree, pathTo(main.tree, main.id))).toBe("e4 e5 Nf3 Nc6 Bc4");
    expect(movetext(main.tree)).toBe("1. e4 e5 2. Nf3 Nc6 3. Bc4");
  });

  it("reuses a move that is already there instead of duplicating it", () => {
    const again = addMove(main.tree, ROOT, "e2e4")!;
    expect(again.tree).toBe(main.tree);
    expect(main.tree.nodes[ROOT].children).toHaveLength(1);
  });

  it("refuses an illegal move", () => {
    expect(addMove(main.tree, ROOT, "e2e5")).toBeNull();
  });

  it("adds a side line and writes it in brackets", () => {
    const e5 = pathTo(main.tree, main.id)[1];
    const side = addLine(main.tree, e5, ["f1c4", "g8f6"]);
    expect(movetext(side.tree)).toBe("1. e4 e5 2. Nf3 (2. Bc4 Nf6) 2... Nc6 3. Bc4");
    expect(sans(side.tree, pathTo(side.tree, side.id))).toBe("e4 e5 Bc4 Nf6");
    expect(side.tree.nodes[endOfLine(side.tree, ROOT)].san).toBe("Bc4");
  });

  it("promotes a side line to the main line, and removes one", () => {
    const e5 = pathTo(main.tree, main.id)[1];
    const side = addLine(main.tree, e5, ["f1c4", "g8f6"]);
    const promoted = promote(side.tree, side.id);
    expect(movetext(promoted)).toBe("1. e4 e5 2. Bc4 (2. Nf3 Nc6 3. Bc4) 2... Nf6");
    const bc4 = pathTo(side.tree, side.id)[2];
    const removed = removeFrom(side.tree, bc4);
    expect(movetext(removed.tree)).toBe("1. e4 e5 2. Nf3 Nc6 3. Bc4");
    expect(removed.id).toBe(e5);
  });

  it("keeps comments and annotation marks through a PGN round trip", () => {
    const nf3 = pathTo(main.tree, main.id)[2];
    const noted = annotate(annotate(main.tree, nf3, { nag: "!", comment: "Attacks e5" }), main.id, { nag: "?!" });
    const pgn = treeToPgn(noted);
    expect(pgn).toContain("2. Nf3! {Attacks e5} 2... Nc6 3. Bc4?!");
    const back = treeFromPgn(pgn);
    if ("error" in back) throw new Error(back.error);
    expect(movetext(back)).toBe(movetext(noted));
  });

  it("reads variations and a custom start position from PGN", () => {
    const t = treeFromPgn('[SetUp "1"]\n[FEN "6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1"]\n\n1. Rd8# (1. h3 h6 2. Rd8+) *');
    if ("error" in t) throw new Error(t.error);
    expect(movetext(t)).toBe("1. Rd8# (1. h3 h6 2. Rd8+)");
    expect(treeToPgn(t)).toContain('[FEN "6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1"]');
  });

  it("numbers a game that starts with Black to move", () => {
    const t = addLine(newTree("rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1"), ROOT, ["e7e5", "g1f3"]);
    expect(movetext(t.tree)).toBe("1... e5 2. Nf3");
  });

  it("reports an illegal move in a PGN", () => {
    expect(treeFromPgn("1. e4 e5 2. Ke3 *")).toEqual({ error: "Move 2 (Ke3) isn't legal in that position." });
  });
});

describe("annotations that travel in PGN", () => {
  it("keeps arrows, circles, comments before moves, critical flags and questions through PGN", async () => {
    const { treeFromPgn, treeToPgn, annotate, ROOT } = await import("./tree");
    const start = treeFromPgn("1. e4 e5 2. Nf3");
    if ("error" in start) throw new Error(start.error);
    const e4 = start.nodes[ROOT].children[0];
    const e5 = start.nodes[e4].children[0];
    let t = annotate(start, e4, { shapes: [{ from: "g1", to: "f3", color: "green" }, { from: "e5", to: "e5", color: "red" }], comment: "The centre", critical: true });
    t = annotate(t, e5, { pre: "Black answers in kind", question: "What does White play now?" });
    t = annotate(t, ROOT, { shapes: [{ from: "e2", to: "e4", color: "blue" }] });
    const pgn = treeToPgn(t);
    expect(pgn).toContain("[%cal Gg1f3]");
    expect(pgn).toContain("[%csl Re5]");
    expect(pgn).toContain("[%critical]");
    const back = treeFromPgn(pgn);
    if ("error" in back) throw new Error(back.error);
    const b4 = back.nodes[ROOT].children[0];
    const b5 = back.nodes[b4].children[0];
    expect(back.nodes[b4]).toMatchObject({ comment: "The centre", critical: true });
    expect(back.nodes[b4].shapes).toEqual(expect.arrayContaining([{ from: "g1", to: "f3", color: "green" }, { from: "e5", to: "e5", color: "red" }]));
    expect(back.nodes[b5]).toMatchObject({ pre: "Black answers in kind", question: "What does White play now?" });
    expect(back.nodes[ROOT].shapes).toEqual([{ from: "e2", to: "e4", color: "blue" }]);
  });

  it("merges another game in as side lines, and strips annotations for export", async () => {
    const { treeFromPgn, mergeTrees, stripAnnotations, movetext } = await import("./tree");
    const a = treeFromPgn("1. e4 e5 2. Nf3 {main}");
    const b = treeFromPgn("1. e4 c5 {Sicilian} 2. Nf3");
    if ("error" in a || "error" in b) throw new Error("parse");
    const m = mergeTrees(a, b);
    if ("error" in m) throw new Error(m.error);
    expect(movetext(m)).toBe("1. e4 e5 (1... c5 {Sicilian} 2. Nf3) 2. Nf3 {main}");
    expect(movetext(stripAnnotations(m))).toBe("1. e4 e5 (1... c5 2. Nf3) 2. Nf3");
  });
});

describe("a comment before the first move", () => {
  it("comes back on the first move", async () => {
    const { treeFromPgn, treeToPgn, annotate, ROOT } = await import("./tree");
    const t = treeFromPgn("1. d4 d5");
    if ("error" in t) throw new Error(t.error);
    const d4 = t.nodes[ROOT].children[0];
    const back = treeFromPgn(treeToPgn(annotate(t, d4, { pre: "A quiet start" })));
    if ("error" in back) throw new Error(back.error);
    expect(back.nodes[back.nodes[ROOT].children[0]].pre).toBe("A quiet start");
    expect(back.nodes[ROOT].comment).toBeUndefined();
  });
});

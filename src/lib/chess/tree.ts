import { Chess } from "chessops/chess";
import { makeFen, parseFen } from "chessops/fen";
import { type Node as PgnNode, type PgnNodeData, makeComment, parseComment, parsePgn, startingPosition } from "chessops/pgn";
import { makeSquare, parseSquare } from "chessops/util";
import { parseSan } from "chessops/san";
import { makeUci } from "chessops/util";
import { START_FEN, playUci, uciToSan } from "./position";

/**
 * A game as a tree: the main line plus any number of side lines, each move
 * with an optional comment and annotation mark. This is what the analysis
 * board edits and what PGN with variations is read from and written to.
 * Every function returns a new tree; nothing is changed in place.
 */
export interface TreeNode {
  id: number;
  parent: number | null;
  san: string;
  uci: string;
  /** Position after this move (the start position for the root). */
  fen: string;
  /** 0-based index of this move counted from move 1 of the game; the root is one less than its first move. */
  ply: number;
  /** First child is the main continuation; the rest are side lines. */
  children: number[];
  comment?: string;
  /** "!", "?", "!!", "??", "!?" or "?!". */
  nag?: string;
  /** A comment shown before the move ("starting comment" in PGN). */
  pre?: string;
  /** Arrows and circled squares drawn on the position after this move (on the root: the start position). */
  shapes?: Shape[];
  /** Marked as a critical position, for diagrams and training. */
  critical?: boolean;
  /** A question to answer at this position when training ("What's the threat?"). */
  question?: string;
}

/** An arrow (from one square to another) or a circled square (from equals to), in one of four colours. */
export interface Shape {
  from: string;
  to: string;
  color: "green" | "red" | "blue" | "yellow";
}

export interface GameTree {
  startFen: string;
  nodes: Record<number, TreeNode>;
  nextId: number;
  headers: Record<string, string>;
}

export const ROOT = 0;
export const NAGS = ["!", "?", "!!", "??", "!?", "?!"] as const;
const NAG_BY_NUMBER: Record<number, string> = { 1: "!", 2: "?", 3: "!!", 4: "??", 5: "!?", 6: "?!" };

function startPly(fen: string): number {
  const parts = fen.split(" ");
  return (Number(parts[5] ?? 1) - 1) * 2 + (parts[1] === "b" ? 1 : 0);
}

export function newTree(startFen: string = START_FEN, headers: Record<string, string> = {}): GameTree {
  return {
    startFen,
    headers,
    nextId: 1,
    nodes: { [ROOT]: { id: ROOT, parent: null, san: "", uci: "", fen: startFen, ply: startPly(startFen) - 1, children: [] } },
  };
}

/** Plays a move from a node. An existing continuation with the same move is reused rather than duplicated. */
export function addMove(tree: GameTree, parentId: number, uci: string): { tree: GameTree; id: number } | null {
  const parent = tree.nodes[parentId];
  if (!parent) return null;
  const san = uciToSan(parent.fen, uci);
  const fen = playUci(parent.fen, uci);
  if (!san || !fen) return null;
  const existing = parent.children.find((c) => tree.nodes[c].san === san);
  if (existing !== undefined) return { tree, id: existing };
  const id = tree.nextId;
  const node: TreeNode = { id, parent: parentId, san, uci, fen, ply: parent.ply + 1, children: [] };
  return {
    id,
    tree: { ...tree, nextId: id + 1, nodes: { ...tree.nodes, [id]: node, [parentId]: { ...parent, children: [...parent.children, id] } } },
  };
}

/** Plays a whole line from a node, returning the last node reached. */
export function addLine(tree: GameTree, parentId: number, ucis: string[]): { tree: GameTree; id: number } {
  let t = tree;
  let at = parentId;
  for (const u of ucis) {
    const r = addMove(t, at, u);
    if (!r) break;
    t = r.tree;
    at = r.id;
  }
  return { tree: t, id: at };
}

/** Node ids from the first move down to `id` (the root is not included). */
export function pathTo(tree: GameTree, id: number): number[] {
  const path: number[] = [];
  for (let n: TreeNode | undefined = tree.nodes[id]; n && n.parent !== null; n = tree.nodes[n.parent]) path.unshift(n.id);
  return path;
}

/** The last node reached by always following the first continuation from `id`. */
export function endOfLine(tree: GameTree, id: number): number {
  let at = id;
  while (tree.nodes[at].children.length) at = tree.nodes[at].children[0];
  return at;
}

/** Removes a move and everything after it. Returns the tree and the move before it. */
export function removeFrom(tree: GameTree, id: number): { tree: GameTree; id: number } {
  const node = tree.nodes[id];
  if (!node || node.parent === null) return { tree, id: ROOT };
  const nodes = { ...tree.nodes };
  const drop = (n: number) => {
    nodes[n].children.forEach(drop);
    delete nodes[n];
  };
  drop(id);
  const parent = nodes[node.parent];
  nodes[node.parent] = { ...parent, children: parent.children.filter((c) => c !== id) };
  return { tree: { ...tree, nodes }, id: node.parent };
}

/** Makes the line through `id` the main continuation at every branch above it. */
export function promote(tree: GameTree, id: number): GameTree {
  const nodes = { ...tree.nodes };
  for (const n of pathTo(tree, id)) {
    const parent = nodes[nodes[n].parent!];
    if (parent.children[0] !== n) nodes[parent.id] = { ...parent, children: [n, ...parent.children.filter((c) => c !== n)] };
  }
  return { ...tree, nodes };
}

export interface Annotation {
  comment?: string;
  nag?: string | null;
  pre?: string;
  shapes?: Shape[];
  critical?: boolean;
  question?: string;
}

export function annotate(tree: GameTree, id: number, change: Annotation): GameTree {
  const node = tree.nodes[id];
  if (!node) return tree;
  const next = { ...node };
  // Drawings and a comment can go on the start position too; marks and the rest only on moves.
  if (change.shapes !== undefined) {
    if (change.shapes.length) next.shapes = change.shapes;
    else delete next.shapes;
  }
  if (node.parent === null) {
    if (change.comment !== undefined) {
      if (change.comment.trim()) next.comment = change.comment;
      else delete next.comment;
    }
    return { ...tree, nodes: { ...tree.nodes, [id]: next } };
  }
  for (const k of ["pre", "question"] as const) {
    if (change[k] !== undefined) {
      if (change[k]!.trim()) next[k] = change[k];
      else delete next[k];
    }
  }
  if (change.critical !== undefined) {
    if (change.critical) next.critical = true;
    else delete next.critical;
  }
  if (change.comment !== undefined) {
    if (change.comment.trim()) next.comment = change.comment;
    else delete next.comment;
  }
  if (change.nag !== undefined) {
    if (change.nag) next.nag = change.nag;
    else delete next.nag;
  }
  return { ...tree, nodes: { ...tree.nodes, [id]: next } };
}

/** Reads the first game of a PGN, keeping its variations, comments and annotation marks. */
export function treeFromPgn(text: string): GameTree | { error: string } {
  const game = parsePgn(text)[0];
  if (!game) return { error: "No game found in that text." };
  const start = startingPosition(game.headers);
  if (start.isErr) return { error: "The game's starting position isn't valid." };
  const startFen = makeFen((start.value as Chess).toSetup());
  let tree = newTree(startFen, Object.fromEntries(game.headers));
  let error: string | null = null;

  // A comment marked [%before] after a move is the next move's comment before it.
  const walk = (from: PgnNode<PgnNodeData>, parentId: number, carried?: string) => {
    for (const [index, child] of from.children.entries()) {
      if (error) return;
      const pos = Chess.fromSetup(parseFen(tree.nodes[parentId].fen).unwrap()).unwrap();
      const move = parseSan(pos, child.data.san);
      if (!move) {
        const n = Math.floor((tree.nodes[parentId].ply + 1) / 2) + 1;
        error = `Move ${n} (${child.data.san}) isn't legal in that position.`;
        return;
      }
      const added = addMove(tree, parentId, makeUci(move));
      if (!added) continue;
      tree = added.tree;
      const own = child.data.comments ?? [];
      const before = own.filter((c) => c.includes("[%before]")).map((c) => readComments([c.replace("[%before]", "")]).text);
      const read = readComments(own.filter((c) => !c.includes("[%before]")));
      const pre = [index === 0 ? carried : undefined, ...(child.data.startingComments ?? []).map((c) => readComments([c.replace("[%before]", "")]).text)].filter(Boolean).join(" ").trim();
      const nag = child.data.nags?.map((n) => NAG_BY_NUMBER[n]).find(Boolean);
      tree = annotate(tree, added.id, { comment: read.text, nag, shapes: read.shapes, critical: read.critical, question: read.question, pre: pre || undefined });
      walk(child, added.id, before.join(" ").trim() || undefined);
    }
  };
  // A comment before the first move belongs to the start position.
  const opening = game.comments ?? [];
  const first = readComments(opening.filter((c) => !c.includes("[%before]")));
  const firstPre = opening.filter((c) => c.includes("[%before]")).map((c) => readComments([c.replace("[%before]", "")]).text).join(" ").trim();
  if (first.text || first.shapes.length) tree = annotate(tree, ROOT, { comment: first.text, shapes: first.shapes });
  walk(game.moves, ROOT, firstPre || undefined);
  if (error) return { error };
  if (tree.nodes[ROOT].children.length === 0 && !/\d\./.test(text) && !game.headers.get("FEN")) {
    return { error: "No moves found. Paste a PGN, or a FEN for a single position." };
  }
  return tree;
}

/** Writes the tree as PGN movetext with variations in brackets and comments in braces. */
export function movetext(tree: GameTree): string {
  const token = (id: number, numbered: boolean): string => {
    const n = tree.nodes[id];
    const move = Math.floor(n.ply / 2) + 1;
    const prefix = n.ply % 2 === 0 ? `${move}. ` : numbered ? `${move}... ` : "";
    const pre = n.pre ? `{[%before] ${n.pre.replace(/[{}]/g, "")}} ` : "";
    const after = writeComment(n);
    return `${pre}${prefix}${n.san}${n.nag ?? ""}${after ? ` {${after}}` : ""}`;
  };
  const line = (parentId: number, numbered: boolean): string => {
    const out: string[] = [];
    let at = parentId;
    let force = numbered;
    while (tree.nodes[at].children.length) {
      const [main, ...alts] = tree.nodes[at].children;
      out.push(token(main, force));
      force = !!writeComment(tree.nodes[main]);
      for (const alt of alts) {
        out.push(`(${[token(alt, true), line(alt, !!writeComment(tree.nodes[alt]))].filter(Boolean).join(" ")})`);
        force = true;
      }
      at = main;
    }
    return out.join(" ");
  };
  const start = writeComment(tree.nodes[ROOT]);
  return [start ? `{${start}}` : "", line(ROOT, true)].filter(Boolean).join(" ");
}

/** A tree without annotations: moves and side lines only. */
export function stripAnnotations(tree: GameTree): GameTree {
  const nodes: Record<number, TreeNode> = {};
  for (const [id, n] of Object.entries(tree.nodes)) {
    nodes[Number(id)] = { id: n.id, parent: n.parent, san: n.san, uci: n.uci, fen: n.fen, ply: n.ply, children: n.children };
  }
  return { ...tree, nodes };
}

/**
 * Adds every move of another game (from the same start position) to this tree:
 * shared moves are reused, new ones become side lines, and annotations are
 * copied where this tree has none.
 */
export function mergeTrees(into: GameTree, from: GameTree): GameTree | { error: string } {
  if (from.startFen.split(" ").slice(0, 4).join(" ") !== into.startFen.split(" ").slice(0, 4).join(" ")) return { error: "That game starts from a different position." };
  let tree = into;
  const walk = (fromId: number, intoId: number) => {
    for (const child of from.nodes[fromId].children) {
      const n = from.nodes[child];
      const added = addMove(tree, intoId, n.uci);
      if (!added) continue;
      tree = added.tree;
      const existing = tree.nodes[added.id];
      tree = annotate(tree, added.id, {
        comment: existing.comment ? undefined : n.comment,
        nag: existing.nag ? undefined : n.nag,
        pre: existing.pre ? undefined : n.pre,
        shapes: existing.shapes ? undefined : n.shapes,
        question: existing.question ? undefined : n.question,
        critical: existing.critical ? undefined : n.critical,
      });
      walk(child, added.id);
    }
  };
  walk(ROOT, ROOT);
  return tree;
}

const OUR_COMMANDS = /\[%(critical|question)(?:\s+([^\]]*))?\]/g;

/** A PGN comment's text, drawings, and our own [%critical] and [%question ...] commands. */
function readComments(comments: string[]): { text: string; shapes: Shape[]; critical?: boolean; question?: string } {
  let critical: boolean | undefined;
  let question: string | undefined;
  const shapes: Shape[] = [];
  const texts: string[] = [];
  for (const raw of comments) {
    const own = raw.replace(OUR_COMMANDS, (_m, cmd: string, arg?: string) => {
      if (cmd === "critical") critical = true;
      else if (arg?.trim()) question = arg.trim();
      return "";
    });
    const c = parseComment(own);
    for (const sh of c.shapes) shapes.push({ from: makeSquare(sh.from), to: makeSquare(sh.to), color: sh.color });
    if (c.text.trim()) texts.push(c.text.trim());
  }
  return { text: texts.join(" "), shapes, critical, question };
}

/** The comment written after a move: its text, its drawings as [%cal]/[%csl], and our commands. */
function writeComment(n: TreeNode): string {
  const shapes = (n.shapes ?? []).flatMap((s) => {
    const from = parseSquare(s.from);
    const to = parseSquare(s.to);
    return from === undefined || to === undefined ? [] : [{ from, to, color: s.color }];
  });
  const base = makeComment({ text: (n.comment ?? "").replace(/[{}]/g, ""), shapes });
  const own = [n.critical ? "[%critical]" : "", n.question ? `[%question ${n.question.replace(/[\]{}]/g, "")}]` : ""].filter(Boolean).join(" ");
  return [base, own].filter(Boolean).join(" ").trim();
}

/** A complete PGN: headers, then the moves and the result. */
export function treeToPgn(tree: GameTree): string {
  const headers = { ...tree.headers };
  if (tree.startFen !== START_FEN) {
    headers.SetUp = "1";
    headers.FEN = tree.startFen;
  }
  const result = headers.Result ?? "*";
  const head = Object.entries(headers)
    .map(([k, v]) => `[${k} "${String(v).replace(/"/g, "'")}"]`)
    .join("\n");
  const body = [movetext(tree), result].filter(Boolean).join(" ");
  return head ? `${head}\n\n${body}\n` : `${body}\n`;
}

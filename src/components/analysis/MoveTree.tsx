"use client";

import type { ReactNode } from "react";
import { MoveText } from "@/components/board/MoveText";
import { moveNumberLabel } from "@/lib/chess/analysis";
import { KIND } from "@/lib/chess/move-kinds";
import type { GameTree } from "@/lib/chess/tree";
import type { MoveKind } from "@/lib/chess/types";

/** The color of a move written across, by what kind of move it was: no icons here, the color says it. */
const KIND_TEXT: Partial<Record<MoveKind, string>> = {
  brilliant: "text-good",
  great: "text-good",
  best: "text-good",
  excellent: "text-good",
  inaccuracy: "text-inaccuracy",
  mistake: "text-mistake",
  miss: "text-blunder",
  blunder: "text-blunder",
};

/** One line of the tree: its moves in a row, with each side line indented beneath the move it replaces. */
export function TreeLine({ tree, from, current, onSelect, numbered, kinds }: { tree: GameTree; from: number; current: number; onSelect: (id: number) => void; numbered: boolean; kinds?: Map<number, MoveKind> }) {
  const out: ReactNode[] = [];
  let at = from;
  let force = numbered;
  while (tree.nodes[at].children.length) {
    const [main, ...alts] = tree.nodes[at].children;
    out.push(<TreeMove key={main} tree={tree} id={main} current={current} onSelect={onSelect} numbered={force} kind={kinds?.get(main)} />);
    force = !!tree.nodes[main].comment;
    for (const alt of alts) {
      const pre = tree.nodes[alt].pre ?? "";
      const rail = pre.startsWith("Better than")
        ? "border-good/60 bg-good-wash/20"
        : pre.startsWith("What ")
          ? "border-blunder/60 bg-blunder-wash/20"
          : "border-line-strong bg-surface-sunk/40";
      out.push(
        <div key={`v${alt}`} className={`my-1 ml-2 rounded-r-[4px] border-l-2 py-0.5 pl-2 text-caption text-ink-soft ${rail}`}>
          <TreeMove tree={tree} id={alt} current={current} onSelect={onSelect} numbered />
          <TreeLine tree={tree} from={alt} current={current} onSelect={onSelect} numbered={!!tree.nodes[alt].comment} />
        </div>,
      );
      force = true;
    }
    at = main;
  }
  return <>{out}</>;
}

function TreeMove({ tree, id, current, onSelect, numbered, kind }: { tree: GameTree; id: number; current: number; onSelect: (id: number) => void; numbered: boolean; kind?: MoveKind }) {
  const n = tree.nodes[id];
  const label = moveNumberLabel(n.ply);
  const selected = id === current;
  return (
    <>
      {/* Words before the move: what a side line is ("What 7…f6 allowed:"), or a note of your own. */}
      {n.pre && <span className="mr-1 font-semibold text-ink">{n.pre} </span>}
      <button
        type="button"
        onClick={() => onSelect(id)}
        aria-current={selected ? "true" : undefined}
        title={kind ? KIND[kind].label : undefined}
        className={`mr-0.5 rounded-[4px] px-1 py-0.5 ${selected ? "bg-brass-wash font-semibold" : "hover:bg-surface-sunk"} ${kind && KIND_TEXT[kind] ? `font-semibold ${KIND_TEXT[kind]}` : selected ? "text-ink" : ""}`}
      >
        {(numbered || label.endsWith(".")) && <span className="text-ink-faint">{label}</span>}
        <MoveText san={n.san} />
        {kind && <span className="sr-only"> ({KIND[kind].label})</span>}
        {n.nag && <span className="font-semibold">{n.nag}</span>}
      </button>
      {n.comment && <span className="mr-1 italic text-ink-soft">{n.comment} </span>}
    </>
  );
}

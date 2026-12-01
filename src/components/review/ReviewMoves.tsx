"use client";

import { memo, useEffect, useRef } from "react";
import { MoveText } from "@/components/board/MoveText";
import { MoveIcon } from "@/components/ui/MoveIcon";
import { NOTABLE } from "@/lib/chess/move-kinds";
import type { MoveKind } from "@/lib/chess/types";

export interface MoveRow {
  san: string;
  /** What the move was: its sign is shown beside it. Left out for a game that has not been analysed. */
  kind?: MoveKind;
  /** Evaluation after the move, in pawns from White's side ("+1.3", "−M4"), or the clock for a game being watched. */
  score?: string;
  /** The time the move took ("9s", "1:05"), in a game with clocks. */
  took?: string;
  /** The clock after the move ("1:30:58"), in a game with clocks. */
  clock?: string;
}

/**
 * Every move of the game with its grade and the engine's evaluation after it.
 * Scrolls inside its own box and keeps the selected move in view.
 */
export const ReviewMoves = memo(function ReviewMoves({
  plies,
  selectedPly,
  onSelect,
  startsWithBlack = false,
  firstMove = 1,
  scoreHint = "Scores in pawns; plus means White is ahead",
  short = false,
}: {
  plies: MoveRow[];
  selectedPly: number | null;
  onSelect: (ply: number) => void;
  startsWithBlack?: boolean;
  firstMove?: number;
  scoreHint?: string;
  /** A short box that scrolls by itself at every width (beside a stream), not a list as long as the game. */
  short?: boolean;
}) {
  const box = useRef<HTMLDivElement>(null);
  const current = useRef<HTMLButtonElement>(null);
  // Scroll the list itself, never the page: the board must stay where it is.
  useEffect(() => {
    const list = box.current;
    const el = current.current;
    if (!list || !el) return;
    // The box scrolls on a phone; on a wide screen the workspace panel around it does.
    const scroller = list.scrollHeight > list.clientHeight + 1 ? list : (list.closest(".workspace-body") as HTMLElement | null);
    if (!scroller || scroller.scrollHeight <= scroller.clientHeight + 1) return;
    const top = el.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop;
    if (top < scroller.scrollTop) scroller.scrollTop = top - 36;
    else if (top + el.offsetHeight > scroller.scrollTop + scroller.clientHeight) scroller.scrollTop = top + el.offsetHeight - scroller.clientHeight + 36;
  }, [selectedPly]);

  // Pad the first row when Black moves first so moves line up under the right colour.
  const cells: (number | null)[] = [...(startsWithBlack ? [null] : []), ...plies.map((_, i) => i)];
  const rows = Math.ceil(cells.length / 2);
  const cell = (i: number | null | undefined) => {
    if (i === null) return <span className="flex h-9 items-center px-2 text-ink-faint">…</span>;
    if (i === undefined) return <span />;
    const p = plies[i];
    const selected = selectedPly === i;
    const tint =
      selected
        ? "bg-brass-wash font-semibold text-ink ring-1 ring-inset ring-brass/45"
        : p.kind === "blunder" || p.kind === "miss"
          ? "bg-blunder-wash/35 hover:bg-blunder-wash/55"
          : p.kind === "mistake"
            ? "bg-mistake-wash/35 hover:bg-mistake-wash/55"
            : "hover:bg-surface-sunk";
    return (
      <button
        type="button"
        ref={selected ? current : undefined}
        onClick={() => onSelect(i)}
        aria-current={selected ? "true" : undefined}
        className={`flex h-9 w-full min-w-0 items-center gap-1 overflow-hidden rounded-[4px] px-1.5 text-left text-small transition-colors ${tint}`}
      >
        <span className={`whitespace-nowrap ${p.kind && NOTABLE.has(p.kind) ? "font-semibold" : "font-medium"}`}>
          <MoveText san={p.san} />
        </span>
        {/* Every move carries its sign, the same one the board shows for it; the ordinary kinds are drawn a little fainter. */}
        {p.kind && <MoveIcon kind={p.kind} size={16} className={NOTABLE.has(p.kind) ? "" : "opacity-70"} />}
        {/* A narrow list keeps what fits, in this order: the move and its sign, the time it took, the evaluation,
            the clock after it. The clock goes first (under 27 rem), then the evaluation (under 21): the list never scrolls sideways. */}
        {p.took && (
          <span className="chess-mono ml-auto pl-1 text-[0.75rem] font-normal text-ink-soft" title="The time this move took">
            {p.took}
          </span>
        )}
        {p.clock && (
          <span className={`chess-mono pl-1.5 text-[0.75rem] font-normal text-ink-faint @max-[27rem]:hidden ${p.took ? "" : "ml-auto"}`} title="The clock after this move">
            {p.clock}
          </span>
        )}
        {p.score && <span className={`chess-mono min-w-9 pl-1.5 text-right text-[0.75rem] font-normal text-ink-soft @max-[21rem]:hidden ${p.took || p.clock ? "" : "ml-auto"}`}>{p.score}</span>}
      </button>
    );
  };
  return (
    <div ref={box} className={`@container relative overflow-y-auto rounded-panel border border-line bg-surface ${short ? "max-h-[13.5rem]" : "max-h-[21rem] lg:max-h-none lg:overflow-visible"}`} title={scoreHint}>
      <ol className="grid grid-cols-[2rem_minmax(0,1fr)_minmax(0,1fr)] gap-x-1 px-1">
        {Array.from({ length: rows }, (_, r) => (
          <li key={r} className="contents">
            <span className="chess-mono flex items-center justify-end self-stretch border-b border-line/70 pr-2 text-caption text-ink-faint">{firstMove + r}</span>
            <span className="border-b border-line/70 py-px">{cell(cells[r * 2])}</span>
            <span className="border-b border-line/70 py-px">{cell(cells[r * 2 + 1])}</span>
          </li>
        ))}
      </ol>
    </div>
  );
});

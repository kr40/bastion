"use client";

import { useEffect, useRef } from "react";
import type { MoveKind } from "@/lib/chess/types";
import { haptic } from "@/lib/haptics";

export interface RibbonMove {
  ply: number;
  san: string;
  kind?: MoveKind;
}

const KIND_DOT: Partial<Record<MoveKind, string>> = {
  brilliant: "bg-brass",
  great: "bg-good",
  inaccuracy: "bg-inaccuracy",
  mistake: "bg-mistake",
  blunder: "bg-blunder",
  miss: "bg-mistake",
};

/**
 * Mobile-only (< lg) Material Design 3 horizontal scrollable SAN move ribbon.
 * Auto-centers the active ply so players can skim and tap any move right under the board.
 */
export function MobileMoveRibbon({
  moves,
  selectedPly,
  onSelect,
}: {
  moves: RibbonMove[];
  /** 0-based index into `moves`, or null when at the starting position / side line. */
  selectedPly: number | null;
  onSelect: (index: number) => void;
}) {
  const activeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    activeRef.current?.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
  }, [selectedPly]);

  if (moves.length === 0) return null;

  return (
    <div
      role="region"
      aria-label="Moves"
      className="no-scrollbar -mx-4 flex items-center gap-1 overflow-x-auto border-y border-line/70 bg-surface/75 px-3 py-1.5 sm:-mx-0 sm:rounded-xl sm:border lg:hidden"
    >
      {moves.map((m, i) => {
        const active = selectedPly === i;
        const white = m.ply % 2 === 1;
        const moveNo = Math.ceil(m.ply / 2);
        const dot = m.kind ? KIND_DOT[m.kind] : undefined;
        return (
          <button
            key={`${m.ply}-${i}`}
            ref={active ? activeRef : undefined}
            type="button"
            aria-current={active ? "step" : undefined}
            onClick={() => {
              haptic("tap");
              onSelect(i);
            }}
            className={`chess-mono inline-flex h-8 shrink-0 items-center gap-1 rounded-full px-2.5 text-caption font-semibold transition-colors active:scale-95 ${
              active
                ? "bg-brass-wash text-ink ring-1 ring-brass/60"
                : "text-ink-soft active:bg-surface-sunk"
            }`}
          >
            {white && <span className="font-normal opacity-70">{moveNo}.</span>}
            <span>{m.san}</span>
            {dot && <span aria-hidden className={`size-1.5 rounded-full ${dot}`} />}
          </button>
        );
      })}
    </div>
  );
}

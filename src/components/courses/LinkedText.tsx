"use client";

import type { LinkedMove } from "@/lib/courses/types";

/**
 * A paragraph of a book with its moves made clickable (PLAN-4 phase 35).
 * The words are the book's, shown as written; each move that could be played
 * from the figure before it is a button that puts the position on the board.
 */
export function LinkedText({
  text,
  moves,
  active,
  onMove,
  idFor,
}: {
  text: string;
  moves?: LinkedMove[];
  /** The move showing on the board, to highlight it. */
  active?: LinkedMove | null;
  onMove: (m: LinkedMove) => void;
  /** An element id for a move, so the page can scroll to it. */
  idFor?: (m: LinkedMove) => string;
}) {
  if (!moves || moves.length === 0) return <>{text}</>;
  const parts: React.ReactNode[] = [];
  let at = 0;
  moves.forEach((m, i) => {
    if (m.s > at) parts.push(text.slice(at, m.s));
    const on = active === m;
    parts.push(
      <button
        key={i}
        id={idFor?.(m)}
        type="button"
        onClick={() => onMove(m)}
        aria-pressed={on}
        className={`tabular rounded-[3px] px-0.5 font-semibold underline decoration-brass/60 decoration-1 underline-offset-[3px] hover:bg-brass-wash focus-visible:outline-2 focus-visible:outline-offset-1 ${on ? "bg-brass-wash text-ink" : "text-brass-text"}`}
      >
        {text.slice(m.s, m.e)}
      </button>,
    );
    at = m.e;
  });
  if (at < text.length) parts.push(text.slice(at));
  return <>{parts}</>;
}

"use client";

import { type ReactNode, useId, useState } from "react";

/**
 * The lines that explain something, kept out of the way until they are wanted (PLAN-5 part B).
 *
 * `Why` is a small "?" that sits on the same line as the thing it explains (beside a link, after a
 * heading) and opens its few lines underneath. Put it inside a wrapping flex row: the explanation
 * takes the full width of the next line.
 *
 * `More` is the same thing with a word for a label, for a longer section ("How this is counted").
 */
export function Why({ children, label = "Why?" }: { children: ReactNode; label?: string }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        aria-label={label}
        title={label}
        onClick={() => setOpen((o) => !o)}
        className="group grid size-6 shrink-0 place-items-center self-center rounded-full"
      >
        <svg aria-hidden viewBox="0 0 20 20" className={`size-5 ${open ? "text-ink" : "text-ink-soft group-hover:text-ink"}`}>
          <circle cx="10" cy="10" r="8.75" fill={open ? "var(--brass-wash)" : "none"} stroke={open ? "var(--brass)" : "var(--line-strong)"} strokeWidth="1.5" className={open ? "" : "group-hover:stroke-[var(--brass)]"} />
          <text x="10" y="14.2" textAnchor="middle" fontSize="11.5" fontWeight="600" fill="currentColor" fontFamily="inherit">
            ?
          </text>
        </svg>
      </button>
      {open && (
        // A line of its own under the row: the full-width wrapper is what breaks the line, since a
        // width limit on the text itself would let it sit beside the "?" when there is room.
        <span className="block w-full basis-full">
          <span id={id} className="block max-w-[60ch] text-small text-ink-soft">
            {children}
          </span>
        </span>
      )}
    </>
  );
}

export function More({ label = "More", children, className = "" }: { label?: string; children: ReactNode; className?: string }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <div className={className}>
      <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen((o) => !o)} className="inline-flex min-h-6 items-center gap-1 text-small font-semibold text-brass-text underline-offset-2 hover:underline">
        {label}
        <span aria-hidden className={`text-ink-faint transition-transform ${open ? "rotate-90" : ""}`}>
          ›
        </span>
      </button>
      {open && (
        <div id={id} className="mt-1 max-w-[60ch] text-small text-ink-soft">
          {children}
        </div>
      )}
    </div>
  );
}

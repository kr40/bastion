"use client";

import { useEffect, useId, useRef, useState } from "react";
import { GLOSSARY, type GlossaryKey } from "@/data/glossary";

/**
 * A chess term with a definition one tap away. Dotted underline in the text;
 * the definition opens in a small card. Definitions come from the glossary
 * data file, never from the AI coach.
 */
export function Term({ k, children }: { k: GlossaryKey; children?: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const wrap = useRef<HTMLSpanElement>(null);
  const entry = GLOSSARY[k];

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !wrap.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  return (
    <span ref={wrap} className="relative inline">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((o) => !o)}
        className="cursor-help font-[inherit] text-inherit underline decoration-ink-faint decoration-dotted decoration-[1.5px] underline-offset-[3px] hover:decoration-brass"
      >
        {children ?? entry.term}
      </button>
      {open && (
        <span
          id={id}
          role="note"
          className="absolute left-0 top-[calc(100%+6px)] z-30 block w-72 rounded-panel border border-line bg-surface p-4 text-left text-small text-ink shadow-[var(--shadow-popover)]"
        >
          <span className="mb-1 block font-display text-lead">{entry.term}</span>
          <span className="block text-ink-soft">{entry.definition}</span>
        </span>
      )}
    </span>
  );
}

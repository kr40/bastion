"use client";

import { ChevronRight } from "lucide-react";
import { type ReactNode, useState } from "react";

/**
 * Calm, consistent collapsible section replacing browser-default <details> triangles.
 * Smooth chevron rotation, clear hover state, and optional count/summary badge on the right.
 */
export function Disclosure({
  title,
  meta,
  defaultOpen = false,
  children,
  className = "",
  variant = "card",
}: {
  title: ReactNode;
  meta?: ReactNode;
  defaultOpen?: boolean;
  children: ReactNode;
  className?: string;
  /** "card" sits in a surface panel; "quiet" is a hairline row inside an existing section. */
  variant?: "card" | "quiet";
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className={`${variant === "card" ? "rounded-2xl border border-line bg-surface sm:rounded-panel" : "border-t border-line"} ${className}`}>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className={`flex w-full items-start gap-2.5 text-left transition-colors sm:items-center ${
          variant === "card" ? "rounded-2xl px-4 py-3.5 hover:bg-surface-sunk/60 sm:rounded-panel sm:py-3" : "py-3 hover:text-ink"
        }`}
      >
        <ChevronRight aria-hidden className={`mt-1 size-4 shrink-0 text-ink-faint transition-transform duration-150 sm:mt-0 ${open ? "rotate-90 text-ink" : ""}`} />
        <span className="flex min-w-0 flex-1 flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
          <span className="min-w-0 flex-1 text-body font-semibold leading-snug text-ink">{title}</span>
          {meta && <span className="shrink-0 text-caption text-ink-soft">{meta}</span>}
        </span>
      </button>
      {open && <div className={variant === "card" ? "border-t border-line px-4 pb-4 pt-3" : "pb-4 pt-1"}>{children}</div>}
    </div>
  );
}

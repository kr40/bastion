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
    <div className={`${variant === "card" ? "rounded-panel border border-line bg-surface" : "border-t border-line"} ${className}`}>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className={`flex w-full items-center gap-2.5 text-left transition-colors ${
          variant === "card" ? "rounded-panel px-4 py-3 hover:bg-surface-sunk/60" : "py-3 hover:text-ink"
        }`}
      >
        <ChevronRight aria-hidden className={`size-4 shrink-0 text-ink-faint transition-transform duration-150 ${open ? "rotate-90 text-ink" : ""}`} />
        <span className="min-w-0 flex-1 text-body font-semibold text-ink">{title}</span>
        {meta && <span className="shrink-0 text-caption text-ink-soft">{meta}</span>}
      </button>
      {open && <div className={variant === "card" ? "border-t border-line px-4 pb-4 pt-3" : "pb-4 pt-1"}>{children}</div>}
    </div>
  );
}

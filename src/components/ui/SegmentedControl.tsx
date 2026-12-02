"use client";

import Link from "next/link";
import type { ReactNode } from "react";

export interface SegmentedOption<T extends string = string> {
  value: T;
  label: ReactNode;
  title?: string;
  href?: string;
}

const TRACK = "inline-flex items-center rounded-full border border-line bg-surface-sunk p-0.5 sm:rounded-control";
const ITEM_BASE = "inline-flex items-center justify-center rounded-full font-semibold transition-colors sm:rounded-[5px]";
const ITEM_ACTIVE = "border border-brass/50 bg-brass-wash text-ink shadow-[var(--shadow-xs)] sm:border-line-strong/80 sm:bg-surface";
const ITEM_IDLE = "border border-transparent text-ink-soft hover:text-ink";

/**
 * Shared segmented pill track used for 2–5 mutually exclusive modes or filters.
 * Pass `onChange` for an interactive radiogroup, or `href` on each option for link navigation.
 */
export function SegmentedControl<T extends string>({
  label,
  options,
  value,
  onChange,
  size = "sm",
  fullWidth = false,
  className = "",
}: {
  label: string;
  options: readonly SegmentedOption<T>[];
  value: T;
  onChange?: (value: T) => void;
  size?: "xs" | "sm";
  fullWidth?: boolean;
  className?: string;
}) {
  const pad = size === "xs" ? "h-7 px-2.5 text-caption" : "h-8 px-3 text-small";
  const grow = fullWidth ? "flex-1 text-center" : "";
  const isLinks = !onChange && options.some((o) => o.href);

  if (isLinks) {
    return (
      <nav aria-label={label} className={`${TRACK} ${fullWidth ? "flex w-full" : ""} ${className}`}>
        {options.map((o) => {
          const active = o.value === value;
          return (
            <Link
              key={o.value}
              href={o.href ?? "#"}
              title={o.title}
              aria-current={active ? "page" : undefined}
              className={`${ITEM_BASE} ${pad} ${grow} ${active ? ITEM_ACTIVE : ITEM_IDLE}`}
            >
              {o.label}
            </Link>
          );
        })}
      </nav>
    );
  }

  return (
    <div role="radiogroup" aria-label={label} className={`${TRACK} ${fullWidth ? "flex w-full" : ""} ${className}`}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={active}
            title={o.title}
            onClick={() => onChange?.(o.value)}
            className={`${ITEM_BASE} ${pad} ${grow} ${active ? ITEM_ACTIVE : ITEM_IDLE}`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

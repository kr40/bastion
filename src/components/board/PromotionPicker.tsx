"use client";

import { useEffect, useRef } from "react";
import type { Color } from "@/lib/chess/types";

const ROLES = [
  { role: "queen", letter: "q", label: "Queen" },
  { role: "knight", letter: "n", label: "Knight" },
  { role: "rook", letter: "r", label: "Rook" },
  { role: "bishop", letter: "b", label: "Bishop" },
] as const;

/**
 * Lichess-style picker: the four pieces stack from the promotion square toward
 * the middle of the board. Click outside or press Escape to cancel.
 */
export function PromotionPicker({
  dest,
  color,
  orientation,
  onPick,
  onCancel,
}: {
  dest: string;
  color: Color;
  orientation: Color;
  onPick: (letter: "q" | "n" | "r" | "b") => void;
  onCancel: () => void;
}) {
  const first = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    first.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onCancel();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onCancel]);

  const file = dest.charCodeAt(0) - 97;
  const col = orientation === "white" ? file : 7 - file;
  // The promotion square is on the top edge when the promoting side is at the bottom.
  const fromTop = color === orientation;

  return (
    <div className="absolute inset-0 z-20" role="dialog" aria-label="Choose a piece to promote to">
      <button
        type="button"
        aria-label="Cancel promotion"
        className="absolute inset-0 cursor-default bg-[color-mix(in_srgb,var(--paper)_55%,transparent)]"
        onClick={onCancel}
      />
      {ROLES.map(({ role, letter, label }, i) => (
        <button
          key={role}
          ref={i === 0 ? first : undefined}
          type="button"
          aria-label={`Promote to ${label}`}
          onClick={() => onPick(letter)}
          className="absolute grid place-items-center rounded-full bg-[var(--square-light)] shadow-[var(--shadow-popover)] ring-2 ring-[var(--frame)] transition-transform hover:scale-105 focus-visible:ring-[var(--brass)]"
          style={{
            width: "12.5%",
            height: "12.5%",
            left: `${col * 12.5}%`,
            [fromTop ? "top" : "bottom"]: `${i * 12.5}%`,
          }}
        >
          <span className={`figurine fig-${role}-${color} !m-0 !h-[86%] !w-[86%]`} aria-hidden />
        </button>
      ))}
    </div>
  );
}

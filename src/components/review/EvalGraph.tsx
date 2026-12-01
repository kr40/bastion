"use client";

import type { MoveClass } from "@/lib/chess/types";

interface Props {
  /** The player's winning chances (0-100) after each ply. */
  values: number[];
  moments: { ply: number; kind: MoveClass }[];
  selectedPly: number | null;
  onSelect: (ply: number) => void;
  label?: string;
  /** A shorter strip, for the workspace panel. */
  compact?: boolean;
}

const DOT: Record<MoveClass, string> = {
  inaccuracy: "bg-inaccuracy",
  mistake: "bg-mistake",
  blunder: "bg-blunder",
};

/**
 * Your winning chances across the game. Above the middle line you were doing
 * well; key moments are marked; click anywhere to jump to that move.
 */
export function EvalGraph({ values, moments, selectedPly, onSelect, label = "Your winning chances", compact = false }: Props) {
  const points = [50, ...values];
  const n = points.length - 1;
  const x = (i: number) => (i / n) * 1000;
  const y = (v: number) => 100 - v;
  const line = points.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  const area = `0,100 ${line} 1000,100`;

  const handleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const i = Math.round(((e.clientX - r.left) / r.width) * n);
    onSelect(Math.min(n, Math.max(1, i)) - 1);
  };

  return (
    <div>
      <div
        className={`relative cursor-pointer overflow-visible rounded-[4px] bg-surface-sunk ${compact ? "h-14" : "h-[88px]"}`}
        onClick={handleClick}
        aria-hidden
      >
        <svg viewBox="0 0 1000 100" preserveAspectRatio="none" className="absolute inset-0 size-full">
          <polygon points={area} fill="var(--ink)" opacity="0.13" />
          <line x1="0" y1="50" x2="1000" y2="50" stroke="var(--ink-faint)" strokeDasharray="6 6" vectorEffect="non-scaling-stroke" />
          <polyline points={line} fill="none" stroke="var(--ink)" strokeWidth="1.75" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
          {selectedPly !== null && (
            <line
              x1={x(selectedPly + 1)}
              x2={x(selectedPly + 1)}
              y1="0"
              y2="100"
              stroke="var(--brass)"
              strokeWidth="2"
              vectorEffect="non-scaling-stroke"
            />
          )}
        </svg>
        {moments.map((m) => (
          <span
            key={m.ply}
            className={`absolute size-3 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-surface ${DOT[m.kind]}`}
            style={{ left: `${(x(m.ply + 1) / 10).toFixed(2)}%`, top: `${y(points[m.ply + 1])}%` }}
          />
        ))}
      </div>
      <div className={`mt-1 flex justify-between text-caption text-ink-faint ${compact ? "sr-only" : ""}`}>
        <span>Start</span>
        <span>{label}</span>
        <span>Move {Math.ceil(n / 2)}</span>
      </div>
    </div>
  );
}

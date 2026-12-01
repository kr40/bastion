"use client";

import { Power } from "lucide-react";
import { RunMove } from "@/components/board/RunMove";
import { moveNumberLabel } from "@/lib/chess/analysis";
import { pvToSan } from "@/lib/chess/position";
import type { AnalysisState } from "@/lib/engine/useAnalysis";
import { formatScore } from "@/lib/engine/uci";

/**
 * The engine on a position you are looking at and not playing: the switch (E), how deep it has
 * looked, and its best lines with their scores. The same block on a watched game as on a review.
 */
export function EngineLines({
  fen,
  on,
  onToggle,
  state,
  from,
  onPlay,
  setup,
  rows = 3,
}: {
  fen: string;
  on: boolean;
  /** Left out on a game screen, where the engine's switch is in the box above the tabs. */
  onToggle?: () => void;
  /** The analysis of this position, or null while it belongs to another one. */
  state: AnalysisState | null;
  /** The 0-based index of the move about to be played, for the move numbers. */
  from: number;
  /** Play a line's first move on the board, where the board allows it. */
  onPlay?: (uci: string) => void;
  /** The gear with the engine's settings, at the end of the first line. */
  setup?: React.ReactNode;
  /** How many lines were asked for: that many rows are kept. */
  rows?: number;
}) {
  return (
    <div>
      <div className="flex items-center gap-3">
        <p className="chess-mono min-w-0 flex-1 truncate text-caption text-ink-soft">
          {!on
            ? "Engine off"
            : state?.end
              ? "The game is over in this position"
              : state && state.lines.length > 0
                ? `Depth ${state.depth}${state.status === "thinking" ? ` of ${state.targetDepth}` : ""}${state.engineLabel ? ` · ${state.engineLabel}` : ""}${state.source === "cache" ? " (saved)" : ""}`
                : state?.status === "unavailable"
                  ? (state.notice ?? "The engine couldn't start")
                  : state?.engineLabel
                    ? `Thinking · ${state.engineLabel}`
                    : "Starting engine…"}
        </p>
        {setup}
        {/* A game screen has the switch in its box above the tabs, so it passes none here: one switch, not two. */}
        {onToggle && (
          <button
            type="button"
            aria-pressed={on}
            onClick={onToggle}
            aria-label={on ? "Turn the engine off" : "Turn the engine on"}
            title={`${on ? "The engine is on: turn it off" : "The engine is off: turn it on"} (E)`}
            className={`grid size-8 shrink-0 place-items-center rounded-control transition-colors ${on ? "bg-brass text-brass-ink" : "border border-line-strong text-ink-soft hover:bg-surface-sunk hover:text-ink"}`}
          >
            <Power aria-hidden className="size-4" />
          </button>
        )}
      </div>
      {on && state?.notice && state.status !== "unavailable" && (
        <p role="status" className="mt-1 text-caption text-inaccuracy">
          {state.notice}
        </p>
      )}
      {on && (
        // The rows asked for are kept whether or not that many lines have arrived, so what is below doesn't move.
        <ol className="mt-1.5" style={{ minHeight: `${(rows * 6.25) / 3}rem` }}>
          {(state && !state.end ? state.lines : []).map((l) => {
            const sans = pvToSan(fen, l.pv, 10);
            if (sans.length === 0) return null;
            const whiteAhead = l.whiteWin >= 52;
            const blackAhead = l.whiteWin <= 48;
            const line = (
              <>
                <span
                  className="chess-mono inline-block w-14 shrink-0 rounded-[4px] border border-line-strong/60 px-1 py-0.5 text-center text-caption font-semibold leading-tight"
                  style={
                    whiteAhead
                      ? { background: "var(--eval-white)", color: "var(--eval-black)" }
                      : blackAhead
                        ? { background: "var(--eval-black)", color: "var(--eval-white)" }
                        : { background: "var(--surface-sunk)", color: "var(--ink)" }
                  }
                >
                  {formatScore(l)}
                </span>
                <span className="relative line-clamp-2 min-w-0 flex-1 text-small leading-snug">
                  {sans.map((s, k) => {
                    const n = moveNumberLabel(from + k);
                    return <RunMove key={k} label={(k === 0 || n.endsWith(".")) && n} san={s} className={k === 0 ? "font-semibold" : undefined} />;
                  })}
                </span>
              </>
            );
            return (
              <li key={l.multipv}>
                {onPlay ? (
                  <button type="button" onClick={() => onPlay(l.pv[0])} title="Play this move on the board" className="flex w-full items-baseline gap-2.5 rounded-control px-1 py-1.5 text-left transition-colors hover:bg-surface-sunk">
                    {line}
                  </button>
                ) : (
                  <span className="flex items-baseline gap-2.5 px-1 py-1.5">{line}</span>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}

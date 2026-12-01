"use client";

import { AccuracyRow } from "@/components/board/AccuracyRow";
import { EngineLines } from "@/components/board/EngineLines";
import { EngineSetup, type useEngineSetup } from "@/components/board/EngineSetup";
import type { AnalysisState } from "@/lib/engine/useAnalysis";

/**
 * The engine on a game screen, whole: its line (depth, which engine and where it runs), the gear
 * with its settings, its best lines, and each side's accuracy. Every game screen draws this one
 * piece (a watched game, the dashboard's small board, a database game, a stored game, the review),
 * so a part added here is on all of them. The owner's rule: every board is treated the same.
 *
 * "accuracy" has no default on purpose: a screen has to say what its accuracy is, or say null
 * (nothing to show yet, or hidden while a move is being guessed).
 */
export function EngineBlock({
  fen,
  on,
  state,
  from,
  onPlay,
  setup,
  accuracy,
}: {
  fen: string;
  on: boolean;
  /** The analysis of this position, or null while it belongs to another one. */
  state: AnalysisState | null;
  /** The 0-based index of the move about to be played, for the move numbers. */
  from: number;
  onPlay?: (uci: string) => void;
  /** The screen's engine set-up (useEngineSetup): the same hook's values feed its analysis. */
  setup: ReturnType<typeof useEngineSetup>;
  accuracy: { white: number | null; black: number | null; label?: string; digits?: number; title?: string } | null;
}) {
  return (
    <>
      <EngineLines fen={fen} on={on} state={state} from={from} onPlay={onPlay} rows={setup.lines} setup={<EngineSetup mode={setup.mode} lines={setup.lines} onChange={setup.change} onEngine={setup.engineChanged} disabled={!on} />} />
      {accuracy && <AccuracyRow {...accuracy} />}
    </>
  );
}

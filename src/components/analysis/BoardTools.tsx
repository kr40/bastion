"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { MoveText } from "@/components/board/MoveText";
import { EvalGraph } from "@/components/review/EvalGraph";
import { gameEnd, isCheck, passFen, pvToSan, sideToMove } from "@/lib/chess/position";
import { type GameTree, ROOT, endOfLine, pathTo } from "@/lib/chess/tree";
import type { MoveClass } from "@/lib/chess/types";
import { getSideEngine } from "@/lib/engine/browser";
import { formatScore, type ScoredLine } from "@/lib/engine/uci";

/**
 * Two tools for the analysis board (PLAN-4 phase 39). Both use small engines of their own, so the main
 * analysis is never interrupted:
 *
 *  - the threat: what the side that just moved would play if it could move again;
 *  - the evaluation graph: White's winning chances across the game on the board.
 */

export type ThreatState =
  | { kind: "off" }
  | { kind: "none"; why: string }
  | { kind: "thinking" }
  | { kind: "found"; line: ScoredLine; fen: string; sans: string[] };

/** What the opponent would do with a free move. */
export function useThreat(fen: string, enabled: boolean): ThreatState {
  const pass = useMemo(() => (enabled ? passFen(fen) : null), [fen, enabled]);
  const [found, setFound] = useState<{ fen: string; line: ScoredLine } | null>(null);
  useEffect(() => {
    if (!pass) return;
    let cancelled = false;
    void getSideEngine("threat")
      .analyse(pass, { depth: 16, movetime: 2500, multiPv: 1 }, (u) => {
        if (!cancelled && u.lines[0] && u.depth >= 8) setFound({ fen: pass, line: u.lines[0] });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
      getSideEngine("threat").stop();
    };
  }, [pass]);
  if (!enabled) return { kind: "off" };
  if (!pass) return { kind: "none", why: gameEnd(fen) ? "The game is over." : isCheck(fen) ? "The side to move is in check: the check is the threat." : "This position can't be passed." };
  if (!found || found.fen !== pass) return { kind: "thinking" };
  return { kind: "found", line: found.line, fen: pass, sans: pvToSan(pass, found.line.pv, 5) };
}

/** The threat in a sentence, under the engine's lines. `now` is the evaluation of the position as it stands (White's chances). */
export function ThreatLine({ threat, fen, now }: { threat: ThreatState; fen: string; now: number | undefined }) {
  if (threat.kind === "off") return null;
  const opponent = sideToMove(fen) === "white" ? "Black" : "White";
  let text: React.ReactNode;
  if (threat.kind === "none") text = threat.why;
  else if (threat.kind === "thinking") text = `Looking for ${opponent}'s threat…`;
  else {
    const forOpponent = (w: number) => (opponent === "White" ? w : 100 - w);
    // How much a free move would gain: under about a pawn's worth, there is nothing to worry about.
    const gain = now === undefined ? null : forOpponent(threat.line.whiteWin) - forOpponent(now);
    const move = threat.sans[0];
    const rest = threat.sans.slice(1, 4).join(" ");
    const real = threat.line.mate !== null || gain === null || gain >= 10;
    text = real ? (
      <>
        <span className="font-semibold text-blunder">Threat:</span> if {opponent} could move again, <MoveText san={move} className="font-semibold" />
        {rest && <span className="chess-mono text-ink-soft"> ({rest})</span>}
        <span className="tabular text-ink-soft">, {formatScore(threat.line)}</span>.
      </>
    ) : (
      <>
        No real threat: with a free move {opponent}&rsquo;s best is <MoveText san={move} className="font-semibold" />, which changes little.
      </>
    );
  }
  return (
    <p className="mt-1.5 border-t border-line pt-1.5 text-small" aria-live="polite">
      {text}
    </p>
  );
}

const KIND: Record<string, MoveClass> = { "?!": "inaccuracy", "?": "mistake", "??": "blunder" };

/**
 * The evaluation graph for the game on the board. A quick pass with a small engine (about a quarter of a
 * second a move); positions it has already seen are kept, so adding a move only costs one more.
 */
export function GameGraph({ tree, at, onSelect, auto }: { tree: GameTree; at: number; onSelect: (id: number) => void; auto: boolean }) {
  const main = useMemo(() => pathTo(tree, endOfLine(tree, ROOT)), [tree]);
  const fens = useMemo(() => main.map((id) => tree.nodes[id].fen), [main, tree]);
  // The loop below works on `store`; `seen` is its copy for drawing.
  const store = useRef(new Map<string, number>());
  const [seen, setSeen] = useState(() => new Map<string, number>());
  const [running, setRunning] = useState(false);
  const [wanted, setWanted] = useState(auto);
  const stop = useRef(false);
  const signature = fens.join("|");

  useEffect(() => {
    if (!wanted || fens.length < 8) return;
    const todo = fens.filter((f) => !store.current.has(f));
    if (todo.length === 0) return;
    let cancelled = false;
    stop.current = false;
    (async () => {
      setRunning(true);
      const engine = getSideEngine("graph");
      for (const f of todo) {
        if (cancelled || stop.current) break;
        const end = gameEnd(f);
        if (end) store.current.set(f, end.kind === "checkmate" ? (end.winner === "white" ? 100 : 0) : 50);
        else {
          const r = await engine.analyse(f, { depth: 12, movetime: 400, multiPv: 1 }).catch(() => null);
          if (cancelled) break;
          if (r?.lines[0]) store.current.set(f, r.lines[0].whiteWin);
          else break;
        }
        setSeen(new Map(store.current));
      }
      if (!cancelled) setRunning(false);
    })();
    return () => {
      cancelled = true;
      getSideEngine("graph").stop();
    };
    // The list of positions is what matters; `fens` changes identity with every edit to the notation.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wanted, signature]);

  if (fens.length < 8) return null;
  const done = fens.filter((f) => seen.has(f)).length;
  const complete = done === fens.length;
  const index = main.indexOf(at);
  const moments = main.flatMap((id, i) => {
    const kind = KIND[tree.nodes[id].nag ?? ""];
    return kind ? [{ ply: i, kind }] : [];
  });

  return (
    <section aria-label="Evaluation graph" className="rounded-panel border border-line bg-surface px-4 py-3">
      {complete ? (
        <EvalGraph values={fens.map((f) => seen.get(f) ?? 50)} moments={moments} selectedPly={index >= 0 ? index : null} onSelect={(i) => main[i] !== undefined && onSelect(main[i])} label="White's winning chances, move by move" compact />
      ) : running ? (
        <div>
          <p className="tabular flex items-center justify-between text-small text-ink-soft">
            <span>
              Drawing the graph: move {done} of {fens.length}
            </span>
            <button type="button" onClick={() => ((stop.current = true), setWanted(false))} className="text-caption font-semibold text-brass-text underline-offset-2 hover:underline">
              Stop
            </button>
          </p>
          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-line" role="progressbar" aria-valuenow={done} aria-valuemax={fens.length} aria-label="Evaluation graph progress">
            <div className="h-full rounded-full bg-brass" style={{ width: `${(done / fens.length) * 100}%` }} />
          </div>
        </div>
      ) : (
        <p className="flex flex-wrap items-center justify-between gap-2 text-small text-ink-soft">
          <span>{done > 0 ? "The game has changed since the graph was drawn." : "See where the game turned: a graph of White's winning chances."}</span>
          <button type="button" onClick={() => setWanted(true)} className="font-semibold text-brass-text underline-offset-2 hover:underline">
            {done > 0 ? "Draw it again" : "Draw the evaluation graph"}
          </button>
        </p>
      )}
    </section>
  );
}

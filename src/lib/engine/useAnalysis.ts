"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { gameEnd, type GameEnd } from "@/lib/chess/position";
import { builtIn, getActiveEngine, getEngine, type ActiveEngine } from "./active";
import { stopBrowserEngineIfRunning } from "./browser";
import type { AnalysisUpdate, Engine } from "./types";
import type { ScoredLine } from "./uci";
import { EngineDisconnectedError } from "./uci-engine";

export type AnalysisStatus = "thinking" | "done" | "over" | "unavailable";

export interface AnalysisState {
  fen: string;
  status: AnalysisStatus;
  depth: number;
  /** Depth this analysis is aiming for. */
  targetDepth: number;
  lines: ScoredLine[];
  /** White's winning chances from the best line, or from the result if the game is over. */
  whiteWin: number | null;
  /** Where the numbers came from. */
  source: "engine" | "cache" | "rules" | null;
  /** Which engine produced them, e.g. "Home PC (Stockfish 17.1)". */
  engineLabel: string | null;
  /** Set when the chosen engine couldn't be used. */
  notice: string | null;
  end: GameEnd;
}

interface Options {
  enabled?: boolean;
  /** Overrides the engine's configured depth. */
  depth?: number;
  /** Overrides how long one position may take, in ms; 0 for no time limit. */
  movetime?: number;
  multiPv?: number;
  /** A particular engine ("browser", or a server's or local engine's id) instead of the one chosen in Settings. No cache, no fallback. */
  engineId?: string;
  /** Changes when the position should be looked at afresh though nothing about it changed: another engine was chosen. */
  again?: number;
}

const MIN_DEPTH_TO_CACHE = 14;

/**
 * Live engine analysis for one position, using the engine chosen in Settings
 * (falling back to the built-in one). Checks the local cache first and saves
 * deep enough results back, so the same position is never analysed twice.
 */
export function useAnalysis(fen: string, { enabled = true, depth, movetime, multiPv = 3, engineId, again = 0 }: Options = {}): AnalysisState {
  const [state, setState] = useState<AnalysisState>(() => initial(fen));
  const frame = useRef<number | null>(null);
  const ownedEngine = useRef<Engine | null>(null);
  const end = useMemo(() => gameEnd(fen), [fen]);

  useEffect(() => {
    if (!enabled || end) return;
    let cancelled = false;
    const ac = new AbortController();
    let timer: ReturnType<typeof setTimeout> | null = null;
    let lastEmit = 0;

    // Immediately stop only this hook's own previous search so compare-mode engines never interrupt each other.
    ownedEngine.current?.stop();
    if (!engineId || engineId === "browser") stopBrowserEngineIfRunning();

    (async () => {
      // Check the local eval cache in parallel with engine setup so cached positions appear in <5ms.
      const cachePromise = !engineId
        ? fetch(`/api/evals?fen=${encodeURIComponent(fen)}`, { signal: ac.signal })
            .then((res) => (res.ok ? (res.json() as Promise<{ depth: number; multiPv: number; lines: ScoredLine[]; engine: string } | null>) : null))
            .catch(() => null)
        : Promise.resolve(null);

      const enginePromise = (engineId ? getEngine(engineId) : getActiveEngine()).then(
        (a) => ({ ok: true as const, active: a }),
        (e) => ({ ok: false as const, error: e as Error }),
      );

      // Show a fast cached result as soon as it arrives if it meets requested depth/multiPv.
      const cached = await cachePromise;
      if (cancelled) return;
      if (cached && cached.lines.length > 0 && cached.multiPv >= multiPv && (depth === undefined || cached.depth >= depth)) {
        const res = await enginePromise;
        if (cancelled) return;
        const target = depth ?? (res.ok ? res.active.depth : cached.depth);
        if (cached.depth >= target) {
          setState({
            fen,
            status: "done",
            depth: cached.depth,
            targetDepth: target,
            lines: cached.lines.slice(0, multiPv),
            whiteWin: cached.lines[0].whiteWin,
            source: "cache",
            engineLabel: cached.engine,
            notice: res.ok ? (res.active.notice ?? null) : null,
            end: null,
          });
          return;
        }
      }

      // Brief debounce before starting a fresh UCI search so rapid arrow-key stepping skips intermediate plies.
      await new Promise<void>((resolve) => {
        timer = setTimeout(resolve, 80);
      });
      if (cancelled) return;

      const engRes = await enginePromise;
      if (cancelled) return;
      if (!engRes.ok) {
        setState((s) => ({ ...s, fen, status: "unavailable", notice: engRes.error.message, lines: [] }));
        return;
      }
      const active = engRes.active;
      ownedEngine.current = active.engine;

      const onUpdate = (a: ActiveEngine) => (u: AnalysisUpdate) => {
        if (cancelled || u.lines.length === 0) return;
        const now = performance.now();
        const emit = () => {
          frame.current = null;
          if (cancelled) return;
          lastEmit = performance.now();
          setState({
            fen,
            status: u.done ? "done" : "thinking",
            depth: u.depth,
            targetDepth: depth ?? a.depth,
            lines: u.lines,
            whiteWin: u.lines[0].whiteWin,
            source: "engine",
            engineLabel: a.label,
            notice: a.notice ?? null,
            end: null,
          });
        };
        // Emit first result and final depth immediately; throttle intermediate depth bursts to ~10 Hz.
        if (u.done || lastEmit === 0 || now - lastEmit >= 100) {
          if (frame.current !== null) cancelAnimationFrame(frame.current);
          frame.current = requestAnimationFrame(emit);
        }
      };

      const run = (a: ActiveEngine) =>
        a.engine.analyse(fen, { depth: depth ?? a.depth, multiPv, movetime: movetime === 0 ? undefined : (movetime ?? a.movetime) }, onUpdate(a));

      let used = active;
      let final: AnalysisUpdate | null;
      try {
        final = await run(active);
      } catch (e) {
        if (cancelled) return;
        if (!(e instanceof EngineDisconnectedError) || engineId) {
          setState((s) => ({ ...s, fen, status: "unavailable", notice: (e as Error).message || "Engine stopped.", lines: [] }));
          return;
        }
        // The server went away mid-session: carry on with the built-in engine.
        used = builtIn(`Lost the connection to ${active.label}. Using the built-in engine for now.`);
        ownedEngine.current = used.engine;
        try {
          final = await run(used);
        } catch (err) {
          if (!cancelled) setState((s) => ({ ...s, fen, status: "unavailable", notice: (err as Error).message || "Engine unavailable.", lines: [] }));
          return;
        }
      }
      if (!final || cancelled || engineId || final.lines.length === 0 || final.depth < MIN_DEPTH_TO_CACHE) return;
      void fetch("/api/evals", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ fen, depth: final.depth, multiPv, lines: final.lines, engine: used.label }),
      }).catch(() => {});
    })();

    return () => {
      cancelled = true;
      ac.abort();
      if (timer !== null) clearTimeout(timer);
      if (frame.current !== null) {
        cancelAnimationFrame(frame.current);
        frame.current = null;
      }
    };
  }, [fen, enabled, depth, movetime, multiPv, end, engineId, again]);

  // Stop thinking when the board leaves the page, or when this engine is switched off.
  useEffect(() => {
    if (!enabled) return;
    return () => {
      ownedEngine.current?.stop();
      if (!engineId || engineId === "browser") stopBrowserEngineIfRunning();
    };
  }, [enabled, engineId]);

  if (end) {
    const whiteWin = end.kind === "checkmate" ? (end.winner === "white" ? 100 : 0) : 50;
    return { ...initial(fen), status: "over", whiteWin, source: "rules", end };
  }
  // A new position starts fresh, keeping the last bar value, engine and notice so nothing jumps.
  return state.fen === fen
    ? state
    : { ...initial(fen), whiteWin: state.whiteWin, engineLabel: state.engineLabel, notice: state.notice, targetDepth: state.targetDepth };
}

function initial(fen: string): AnalysisState {
  return {
    fen,
    status: "thinking",
    depth: 0,
    targetDepth: 18,
    lines: [],
    whiteWin: null,
    source: null,
    engineLabel: null,
    notice: null,
    end: null,
  };
}

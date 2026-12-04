"use client";

import { Check, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Board } from "@/components/board/Board";
import { BoardControls } from "@/components/board/BoardControls";
import { MoveText } from "@/components/board/MoveText";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Workspace } from "@/components/workspace/Workspace";
import { PuzzleModes, PuzzleWaiting } from "./PuzzleModes";
import { START_FEN, gameEnd, playUci, sideToMove, uciSquares, uciToSan } from "@/lib/chess/position";
import { playSound } from "@/lib/sound";
import type { Puzzle, PuzzleBests } from "@/server/puzzles";
import { TaskCard } from "@/components/train/DrillFrame";
import { Fact, Move } from "@/components/ui/Text";

/**
 * Two unrated runs (PLAN-3 phase 23):
 * - streak: puzzles get a little harder each time; one miss ends it; no clock.
 * - timed: as many easy puzzles as you can in three or five minutes. It trains
 *   recognising simple patterns quickly, so the puzzles sit well below your
 *   rating, and a miss just moves on.
 * Neither changes your puzzle rating. The best of each is kept.
 */

type Mode = { kind: "streak" } | { kind: "timed"; minutes: 3 | 5 };

const post = (body: unknown) => fetch("/api/puzzles", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).then((r) => r.json());

export function PuzzleRun({ mode }: { mode: Mode }) {
  const [rating, setRating] = useState<number | null>(null);
  const [bests, setBests] = useState<PuzzleBests | null>(null);
  const [puzzle, setPuzzle] = useState<Puzzle | null>(null);
  const [ply, setPly] = useState(0);
  const [score, setScore] = useState(0);
  const [misses, setMisses] = useState(0);
  const [flash, setFlash] = useState<"good" | "bad" | null>(null);
  const [phase, setPhase] = useState<"ready" | "running" | "over">("ready");
  const [record, setRecord] = useState(false);
  const [left, setLeft] = useState(mode.kind === "timed" ? mode.minutes * 60 : 0);
  const [resetToken, setResetToken] = useState(0);
  const started = useRef(0);
  const ended = useRef(false);

  useEffect(() => {
    let live = true;
    fetch("/api/puzzles?stats=1")
      .then((r) => r.json() as Promise<{ rating: number; bests: PuzzleBests }>)
      .then((s) => {
        if (!live) return;
        setRating(s.rating);
        setBests(s.bests);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);

  /** Streak: start 400 below your rating and climb 25 a puzzle. Timed: 500 below, flat. */
  const targetFor = useCallback((solved: number) => (rating ?? 1200) + (mode.kind === "streak" ? -400 + 25 * solved : -500), [rating, mode.kind]);
  const loadSeq = useRef(0);
  const scoreRef = useRef(score);
  useEffect(() => {
    scoreRef.current = score;
  }, [score]);

  const [loadError, setLoadError] = useState<string | null>(null);

  const load = useCallback(
    async (solved: number) => {
      const seq = ++loadSeq.current;
      setPuzzle(null);
      setLoadError(null);
      try {
        const res = await fetch(`/api/puzzles?near=${targetFor(solved)}`);
        if (!res.ok) throw new Error("Couldn't load the next puzzle.");
        const p = (await res.json()) as Puzzle | { error: string };
        if (seq !== loadSeq.current || ended.current) return;
        if ("error" in p) throw new Error(p.error);
        setPuzzle(p);
        setPly(0);
        setResetToken((t) => t + 1);
        started.current = performance.now();
      } catch (err) {
        if (seq !== loadSeq.current || ended.current) return;
        setLoadError(err instanceof Error ? err.message : "Couldn't load the next puzzle.");
      }
    },
    [targetFor],
  );

  const finish = useCallback(
    async (finalScore: number) => {
      if (ended.current) return;
      ended.current = true;
      loadSeq.current++;
      setPhase("over");
      const kind = mode.kind === "streak" ? "streak" : mode.minutes === 3 ? "timed3" : "timed5";
      try {
        const r = (await post({ run: kind, score: finalScore })) as { bests?: PuzzleBests; record?: boolean };
        if (r.bests) setBests(r.bests);
        if (typeof r.record === "boolean") setRecord(r.record);
      } catch {
        // Score is still shown even if saving the best failed.
      }
    },
    [mode],
  );

  // The clock, in a timed run: read score from ref so solving a puzzle never resets the 1-second tick.
  useEffect(() => {
    if (mode.kind !== "timed" || phase !== "running" || loadError) return;
    if (left === 10) playSound("lowTime");
    if (left <= 0) {
      const t = setTimeout(() => void finish(scoreRef.current), 0);
      return () => clearTimeout(t);
    }
    const t = setTimeout(() => setLeft((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [mode.kind, phase, left, loadError, finish]);

  const fens = useMemo(() => {
    if (!puzzle) return [];
    const out = [puzzle.fen];
    for (const m of puzzle.moves) {
      const n = playUci(out.at(-1)!, m);
      if (!n) break;
      out.push(n);
    }
    return out;
  }, [puzzle]);

  // The opponent's moves play themselves.
  useEffect(() => {
    if (!puzzle || phase !== "running") return;
    if (ply % 2 === 0 && ply < puzzle.moves.length) {
      const t = setTimeout(() => setPly((p) => p + 1), ply === 0 ? 350 : 250);
      return () => clearTimeout(t);
    }
  }, [puzzle, ply, phase]);

  const done = async (solved: boolean) => {
    if (!puzzle) return;
    void post({ id: puzzle.id, solved, usedHint: false, tookMs: performance.now() - started.current, rated: false });
    setFlash(solved ? "good" : "bad");
    setTimeout(() => setFlash(null), 500);
    if (solved) {
      playSound("correct");
      const s = score + 1;
      setScore(s);
      void load(s);
    } else if (mode.kind === "streak") {
      playSound("wrong");
      setResetToken((t) => t + 1);
      void finish(score);
    } else {
      playSound("wrong");
      setMisses((m) => m + 1);
      void load(score);
    }
  };

  const onMove = (uci: string) => {
    if (!puzzle || phase !== "running") return;
    const fen = fens[ply];
    const expected = puzzle.moves[ply];
    const after = playUci(fen, uci);
    const last = ply === puzzle.moves.length - 1;
    const ok = uciToSan(fen, uci) === uciToSan(fen, expected) || (last && after !== null && gameEnd(after)?.kind === "checkmate");
    if (!ok) return void done(false);
    if (last) return void done(true);
    setPly(ply + 1);
  };

  const title = mode.kind === "streak" ? "Puzzle streak" : `${mode.minutes} minutes`;
  const best = bests ? (mode.kind === "streak" ? bests.streak : bests.timed[String(mode.minutes) as "3" | "5"]) : 0;

  const current = mode.kind === "streak" ? "streak" : mode.minutes === 3 ? "timed3" : "timed5";
  const missedExpected = phase === "over" && mode.kind === "streak" && puzzle && ply < puzzle.moves.length ? puzzle.moves[ply] : null;
  const missedArrows = useMemo(() => {
    if (!missedExpected) return [];
    const [from, to] = uciSquares(missedExpected);
    return [{ from, to, tone: "good" as const }];
  }, [missedExpected]);

  if (rating === null) return <PuzzleWaiting current={current} title={title} />;
  const you = puzzle ? (sideToMove(puzzle.fen) === "white" ? "black" : "white") : "white";
  // Before the first puzzle arrives, the starting position stands in.
  const fen = puzzle ? fens[Math.min(ply, fens.length - 1)] : START_FEN;
  const missedSan = missedExpected ? uciToSan(fen, missedExpected) : null;

  return (
    <Workspace
      back={{ href: "/train/puzzles/themes", label: "Puzzle themes" }}
      eyebrow={<PuzzleModes current={current} />}
      title={title}
      meta={
        <span className="tabular">
          {mode.kind === "timed" && phase === "running" && (
            <span className={`mr-3 font-semibold ${left <= 15 ? "text-blunder" : "text-ink"}`}>
              {Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")}
            </span>
          )}
          Score <span className="font-semibold text-ink">{score}</span>
          {mode.kind === "timed" && misses > 0 ? `, ${misses} missed` : ""}
          {best ? `; best ${best}` : ""}
        </span>
      }
      underBoard={phase === "over" && puzzle ? <BoardControls fen={fen} orientation={you} /> : undefined}
      board={
        <Board
          fen={fen}
          orientation={you}
          lastMove={puzzle && ply > 0 ? uciSquares(puzzle.moves[ply - 1]) : undefined}
          arrows={missedArrows}
          interactive={phase === "running" && !!puzzle && ply % 2 === 1}
          onMove={onMove}
          resetToken={resetToken}
          label={puzzle ? `Puzzle. ${you === "white" ? "White" : "Black"} to play.` : "Waiting for the first puzzle."}
        />
      }
    >
      <TaskCard live tone={flash}>
        {phase === "ready" && (
          <>
            <Fact>{title}</Fact>
            <p className="mt-1.5 max-w-[56ch] text-body">
              {mode.kind === "streak"
                ? "Solve as many as you can in a row. Each one is a little harder; one miss ends the run. No clock."
                : `As many puzzles as you can in ${mode.minutes} minutes. They're easier than your usual ones, so go quickly; a miss moves straight on.`}{" "}
              Your puzzle rating doesn&apos;t change.
            </p>
            <Button
              className="mt-4"
              variant="primary"
              onClick={() => {
                setPhase("running");
                void load(0);
              }}
            >
              Start
            </Button>
          </>
        )}
        {phase === "running" && (
          loadError ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-small text-blunder">{loadError}</p>
              <Button variant="secondary" className="h-9" onClick={() => void load(score)}>
                Try again
              </Button>
            </div>
          ) : (
            <Fact className="flex items-center gap-2">
              {flash === "good" && <Check aria-hidden className="size-5 text-good" strokeWidth={2.5} />}
              {flash === "bad" && <X aria-hidden className="size-5 text-blunder" strokeWidth={2.5} />}
              {puzzle ? `${you === "white" ? "White" : "Black"} to play` : "Next one…"}
            </Fact>
          )
        )}
        {phase === "over" && (
          <>
            <Fact>{record ? "A new best" : mode.kind === "streak" ? "The streak ends" : "Time's up"}</Fact>
            {missedSan && (
              <p className="mt-1.5 text-small">
                The winning move was <Move san={missedSan} /> (shown in green on the board).
              </p>
            )}
            <p className="mt-1.5 text-body">
              You solved {score} {score === 1 ? "puzzle" : "puzzles"}
              {mode.kind === "timed" && misses > 0 ? ` and missed ${misses}` : ""}.{best && !record ? ` Your best is ${best}.` : ""}
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <Button
                variant="primary"
                onClick={() => {
                  ended.current = false;
                  setScore(0);
                  setMisses(0);
                  setRecord(false);
                  setLeft(mode.kind === "timed" ? mode.minutes * 60 : 0);
                  setPhase("running");
                  void load(0);
                }}
              >
                Go again
              </Button>
              <ButtonLink href="/train/puzzles?mode=mix" variant="secondary">
                Back to puzzles
              </ButtonLink>
            </div>
            {missedSan && (
              <p className="sr-only">
                <MoveText san={missedSan} />
              </p>
            )}
          </>
        )}
      </TaskCard>
    </Workspace>
  );
}

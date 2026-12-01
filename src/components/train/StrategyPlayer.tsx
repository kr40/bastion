"use client";

import { Check, RotateCcw, X } from "lucide-react";
import Link from "next/link";
import { createContext, useContext, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Board } from "@/components/board/Board";
import { MoveText } from "@/components/board/MoveText";
import { Button, ButtonLink } from "@/components/ui/Button";
import { RichText } from "@/components/ui/RichText";
import type { StrategyLesson, StrategyStep } from "@/data/strategy";
import type { Color } from "@/lib/chess/types";
import { START_FEN, gameEnd, playUci, sideToMove, uciSquares, uciToSan } from "@/lib/chess/position";
import { getActiveEngine } from "@/lib/engine/active";
import { engineMove } from "@/lib/engine/play";
import { DrillFrame, PromptCard } from "./DrillFrame";

/** Where a step's board is drawn: the board's place in the frame every trainer shares. */
const BoardSlot = createContext<HTMLElement | null>(null);

/**
 * One lesson of the strategy course (PLAN-3 phase 25), a step at a time:
 * read, find the move, choose the plan, or play it out against the engine.
 */
export function StrategyPlayer({ lesson, next }: { lesson: StrategyLesson; next: { id: string; title: string } | null }) {
  const [at, setAt] = useState(0);
  const [finished, setFinished] = useState(false);
  const step = lesson.steps[at];
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  // A step that is only text shows the position the lesson comes to next.
  const upcoming = lesson.steps.slice(at).find((x) => "fen" in x && x.fen) as { fen?: string } | undefined;
  const fallback = upcoming?.fen ?? lesson.steps.find((x) => "fen" in x && x.fen)?.fen ?? START_FEN;
  const advance = () => {
    if (at + 1 < lesson.steps.length) return setAt(at + 1);
    setFinished(true);
    void fetch("/api/lessons", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ slug: "strategy", chapter: lesson.id, mistakes: 0 }) }).catch(() => {});
  };
  return (
    <BoardSlot.Provider value={slot}>
      <DrillFrame
        back={{ href: "/learn/strategy", label: "Middlegame and strategy" }}
        title={lesson.title}
        count={`Step ${Math.min(at + 1, lesson.steps.length)} of ${lesson.steps.length}`}
        board={<div ref={setSlot}>{finished && <Board fen={fallback} orientation={sideToMove(fallback)} label="Lesson position" />}</div>}
      >
      {finished ? (
        <PromptCard stacked tone="good" title="Lesson done">
          <p>The questions from it come back in Key positions, so the idea sticks.</p>
          <div className="mt-4 flex flex-wrap gap-2">
            {next ? (
              <ButtonLink href={`/learn/strategy/${next.id}`} variant="primary">
                Next: {next.title}
              </ButtonLink>
            ) : (
              <ButtonLink href="/learn/strategy" variant="primary">
                Back to the course
              </ButtonLink>
            )}
            <Button variant="quiet" onClick={() => { setAt(0); setFinished(false); }} icon={<RotateCcw aria-hidden className="size-4" />}>
              Do it again
            </Button>
          </div>
        </PromptCard>
      ) : (
        <StepView key={at} step={step} fallback={fallback} onDone={advance} />
      )}
      </DrillFrame>
    </BoardSlot.Provider>
  );
}

function StepView({ step, fallback, onDone }: { step: StrategyStep; fallback: string; onDone: () => void }) {
  if (step.kind === "read") {
    return (
      <div>
        <StepBoard fen={step.fen ?? fallback} interactive={false} />
        <PromptCard
          title="The idea"
          actions={
            <Button variant="primary" onClick={onDone}>
              Continue
            </Button>
          }
        >
          <RichText text={step.text} />
        </PromptCard>
      </div>
    );
  }
  if (step.kind === "find") return <Find step={step} onDone={onDone} />;
  if (step.kind === "choose") return <Choose step={step} onDone={onDone} />;
  return <PlayOut step={step} onDone={onDone} />;
}

/** The board for a step, drawn in the board's place in the frame. */
function StepBoard({ fen, side, interactive, onMove, lastMove, resetToken }: { fen: string; /** Whose side the board is seen from for the whole step. Left out, it is the side to move in `fen`. */ side?: Color; interactive: boolean; onMove?: (u: string) => void; lastMove?: string | null; resetToken?: number }) {
  const slot = useContext(BoardSlot);
  if (!slot) return null;
  // The board keeps facing the side that is solving: it used to face whoever was to move, so it turned round as soon as
  // the right move was played.
  return createPortal(<Board fen={fen} orientation={side ?? sideToMove(fen)} interactive={interactive} onMove={onMove} lastMove={lastMove ? uciSquares(lastMove) : undefined} resetToken={resetToken} label="Lesson position" />, slot);
}

function Find({ step, onDone }: { step: Extract<StrategyStep, { kind: "find" }>; onDone: () => void }) {
  const [state, setState] = useState<"ask" | "wrong" | "right" | "shown">("ask");
  const [tries, setTries] = useState(0);
  const [played, setPlayed] = useState<string | null>(null);
  const [token, setToken] = useState(0);
  const same = (a: string, b: string) => uciToSan(step.fen, a) === uciToSan(step.fen, b);
  const onMove = (u: string) => {
    if (state === "right" || state === "shown") return;
    if (step.answers.some((a) => same(a, u))) {
      setPlayed(u);
      setState("right");
    } else {
      setPlayed(u);
      setTries((t) => t + 1);
      setState("wrong");
      setToken((t) => t + 1);
    }
  };
  const board = state === "right" || state === "shown" ? (playUci(step.fen, state === "shown" ? step.answers[0] : played!) ?? step.fen) : step.fen;
  return (
    <div>
      <StepBoard fen={board} side={sideToMove(step.fen)} interactive={state === "ask" || state === "wrong"} onMove={onMove} lastMove={state === "right" ? played : state === "shown" ? step.answers[0] : null} resetToken={token} />
      {(state === "ask" || state === "wrong") && (
        <PromptCard
          tone={state === "wrong" ? "bad" : undefined}
          title={state === "wrong" ? "Not this one" : `Find the move for ${sideToMove(step.fen) === "white" ? "White" : "Black"}`}
          actions={
            <Button variant="quiet" onClick={() => setState("shown")} disabled={tries < 1} title={tries < 1 ? "Try a move first" : undefined}>
              Show the solution
            </Button>
          }
        >
          <p>{step.prompt}</p>
          {state === "wrong" && (
            <p className="mt-1 text-ink-soft">
              <MoveText san={uciToSan(step.fen, played!) ?? ""} /> isn&apos;t it. Look again at checks, captures and threats.
            </p>
          )}
        </PromptCard>
      )}
      {(state === "right" || state === "shown") && (
        <PromptCard stacked tone={state === "right" ? "good" : undefined} title={state === "right" ? "That's it" : `The move: ${uciToSan(step.fen, step.answers[0])}`}>
          <p>
            <RichText text={step.explain} />
          </p>
          {step.game && (
            <p className="mt-2 text-small text-ink-soft">
              From{" "}
              <Link href={`/analysis?ref=${step.game.db}-${step.game.id}&ply=${step.game.ply}`} className="font-semibold text-brass-text underline-offset-2 hover:underline">
                {step.game.label}
              </Link>
              . The link opens the game at this move.
            </p>
          )}
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <Button variant="primary" onClick={onDone}>
              Continue
            </Button>
            {/* Sparring: carry on from the position against the engine, with the idea already on the board. */}
            <ButtonLink href={`/train/practice?fen=${encodeURIComponent(board)}&side=${sideToMove(step.fen)}`} variant="quiet">
              Play on from here
            </ButtonLink>
          </div>
        </PromptCard>
      )}
    </div>
  );
}

function Choose({ step, onDone }: { step: Extract<StrategyStep, { kind: "choose" }>; onDone: () => void }) {
  const [picked, setPicked] = useState<number | null>(null);
  const right = picked !== null && step.options[picked].right;
  return (
    <div>
      <StepBoard fen={step.fen} interactive={false} />
      <PromptCard
        tone={right ? "good" : undefined}
        title={right ? "That's the plan" : "Choose the plan"}
        actions={
          right ? (
            <Button variant="primary" onClick={onDone}>
              Continue
            </Button>
          ) : undefined
        }
      >
        <p>{step.prompt}</p>
        {picked !== null && !right && <p className="mt-1 text-ink-soft">Try another one.</p>}
      </PromptCard>
      <ul className="mt-4 flex flex-col gap-2">
        {step.options.map((o, i) => (
          <li key={o.move}>
            <button
              type="button"
              disabled={right}
              onClick={() => setPicked(i)}
              className={`w-full rounded-panel border px-4 py-3 text-left text-body ${
                picked === i ? (o.right ? "border-good bg-good-wash" : "border-blunder bg-blunder-wash") : "border-line hover:border-line-strong hover:bg-surface-sunk"
              }`}
            >
              <span className="flex items-start gap-2">
                {picked === i && (o.right ? <Check aria-hidden className="mt-0.5 size-5 shrink-0 text-good" /> : <X aria-hidden className="mt-0.5 size-5 shrink-0 text-blunder" />)}
                <span>
                  <span className="font-semibold">{o.text}</span>
                  {picked === i && <span className="mt-1 block text-small text-ink-soft">{o.why}</span>}
                </span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function PlayOut({ step, onDone }: { step: Extract<StrategyStep, { kind: "play" }>; onDone: () => void }) {
  const you = sideToMove(step.fen);
  const [fens, setFens] = useState([step.fen]);
  const [last, setLast] = useState<string | null>(null);
  const [status, setStatus] = useState<"play" | "thinking" | "won" | "lost">("play");
  const [token, setToken] = useState(0);
  const run = useRef(0);
  const fen = fens.at(-1)!;
  const used = Math.floor(fens.length / 2);
  useEffect(
    () => () => {
      run.current++;
    },
    [],
  );

  const judge = async (at: string) => {
    setStatus("thinking");
    const myRun = run.current;
    try {
      const { engine } = await getActiveEngine();
      const r = await engine.analyse(at, { depth: 16, movetime: 2500, multiPv: 1 });
      if (myRun !== run.current) return;
      const w = r?.lines[0]?.whiteWin ?? 50;
      setStatus((you === "white" ? w : 100 - w) >= 90 ? "won" : "lost");
    } catch {
      setStatus("lost");
    }
  };

  const onMove = async (u: string) => {
    const after = playUci(fen, u);
    if (!after || status !== "play") return;
    const list = [...fens, after];
    setFens(list);
    setLast(u);
    const end = gameEnd(after);
    if (end?.kind === "checkmate") return setStatus("won");
    if (end) return setStatus("lost");
    if (Math.ceil(list.length / 2) >= step.moves) return void judge(after);
    setStatus("thinking");
    const myRun = run.current;
    const reply = await engineMove(after, "best").catch(() => null);
    if (myRun !== run.current || !reply) return setStatus("play");
    const n = playUci(after, reply)!;
    setFens([...list, n]);
    setLast(reply);
    const e2 = gameEnd(n);
    setStatus(e2 ? "lost" : "play");
  };
  const reset = () => {
    run.current++;
    setFens([step.fen]);
    setLast(null);
    setStatus("play");
    setToken((t) => t + 1);
  };

  return (
    <div>
      <StepBoard fen={fen} side={you} interactive={status === "play" && sideToMove(fen) === you} onMove={(u) => void onMove(u)} lastMove={last} resetToken={token} />
      {(status === "play" || status === "thinking") && (
        <PromptCard title="Play it out against the engine">
          <p>{step.prompt}</p>
          <p className="tabular mt-1 text-small text-ink-soft">{status === "thinking" ? "The engine is thinking…" : `Move ${Math.min(used + 1, step.moves)} of ${step.moves}`}</p>
        </PromptCard>
      )}
      {status === "won" && (
        <PromptCard stacked tone="good" title="Still a clear win">
          <Button className="mt-2" variant="primary" onClick={onDone}>
            Continue
          </Button>
        </PromptCard>
      )}
      {status === "lost" && (
        <PromptCard stacked tone="bad" title="The win slipped">
          <p>The engine no longer rates it a clear win. Keep your pieces safe and use your extra material; try again.</p>
          <Button className="mt-3" variant="primary" onClick={reset} icon={<RotateCcw aria-hidden className="size-4" />}>
            Try again
          </Button>
        </PromptCard>
      )}
    </div>
  );
}


"use client";

import Link from "next/link";
import { useState } from "react";
import { Board } from "@/components/board/Board";
import { MoveText } from "@/components/board/MoveText";
import { Button, ButtonLink } from "@/components/ui/Button";
import { useBoardKeys } from "@/components/workspace/useBoardKeys";
import { moveNumberLabel } from "@/lib/chess/analysis";
import { uciSquares } from "@/lib/chess/position";
import type { Color } from "@/lib/chess/types";

export interface FirstLookGame {
  id: string;
  title: string;
  you: Color;
  /** Number of half-moves played before the first one here (0 for a game from the starting position). */
  offset: number;
  startFen: string;
  finalFen: string;
  plies: { san: string; uci: string; fenBefore: string; mover: Color; loss: number }[];
  /** The engine's answers: the move that swung the game most, and your most costly move. Null when it found no real mistake. */
  turn: number | null;
  worst: number | null;
  saved: { plan: string; turn: number; worst: number } | null;
}

type Step = "plan" | "turn" | "worst" | "compare";

/**
 * Your own look first (PLAN-4 phase 39): before the engine's verdict, say what your plan was, where
 * the game turned, and which move of yours was the worst. Then the two readings are put side by side.
 * Finding your own mistakes is the skill; the engine only checks the answer.
 */
export function FirstLook({ game }: { game: FirstLookGame }) {
  const n = game.plies.length;
  const [at, setAt] = useState(game.saved ? game.saved.turn + 1 : 0); // positions: 0 = before the first move
  const [step, setStep] = useState<Step>(game.saved ? "compare" : "plan");
  const [plan, setPlan] = useState(game.saved?.plan ?? "");
  const [turn, setTurn] = useState<number | null>(game.saved?.turn ?? null);
  const [worst, setWorst] = useState<number | null>(game.saved?.worst ?? null);
  useBoardKeys({ prev: () => setAt((a) => Math.max(0, a - 1)), next: () => setAt((a) => Math.min(n, a + 1)), first: () => setAt(0), last: () => setAt(n) });

  const label = (i: number) => `${moveNumberLabel(game.offset + i)}${game.plies[i].san}`;
  const selected = at > 0 ? at - 1 : null;
  const side = (c: Color) => (c === game.you ? "your" : "your opponent's");

  const finish = (w: number) => {
    setWorst(w);
    setStep("compare");
    if (turn !== null) void fetch("/api/habits", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "firstLook", gameId: game.id, plan, turn, worst: w }) }).catch(() => {});
  };

  /** How a pick compares with the engine's move. */
  const verdict = (pick: number, truth: number | null) => {
    if (truth === null) return `The engine found no real mistake to point at. Your choice, ${label(pick)}, cost ${Math.round(game.plies[pick].loss)} points of winning chances by its count.`;
    if (pick === truth) return "The same move. You read it the way the engine did.";
    const cost = Math.round(game.plies[pick].loss);
    const near = Math.abs(pick - truth) <= 2;
    return `${near ? "Close: you saw where it happened." : "A different moment."} Your choice, ${label(pick)}, ${cost >= 10 ? `was a mistake too (it cost ${cost} points)` : cost >= 4 ? `cost a little (${cost} points)` : "was fine by the engine's count"}.`;
  };

  const moves = (
    <ol className="mt-3 flex max-h-56 flex-wrap gap-x-1 gap-y-0.5 overflow-y-auto rounded-panel border border-line bg-surface px-3 py-2 text-small" aria-label="The moves of the game">
      {game.plies.map((p, i) => (
        <li key={i}>
          <button
            type="button"
            onClick={() => setAt(i + 1)}
            aria-current={selected === i}
            className={`rounded-[4px] px-1 py-0.5 ${selected === i ? "bg-brass-wash font-semibold" : "hover:bg-surface-sunk"} ${step === "compare" && (i === turn || i === worst) ? "underline decoration-brass decoration-2 underline-offset-4" : ""}`}
          >
            {((game.offset + i) % 2 === 0 || i === 0) && <span className="tabular text-ink-faint">{moveNumberLabel(game.offset + i)}</span>}
            <MoveText san={p.san} />
          </button>
        </li>
      ))}
    </ol>
  );

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,560px)_minmax(0,1fr)]">
      <Board
        fen={at === n ? game.finalFen : game.plies[at].fenBefore}
        orientation={game.you}
        lastMove={selected !== null ? uciSquares(game.plies[selected].uci) : undefined}
        onWheelStep={(d) => setAt((a) => Math.max(0, Math.min(n, a + (d < 0 ? -1 : 1))))}
        label={selected === null ? "The start of the game." : `The position after ${label(selected)}.`}
      />
      <div aria-live="polite">
        {step === "plan" && (
          <>
            <p className="text-caption text-ink-soft">Step 1 of 3</p>
            <h2 className="mt-1 font-display text-h3">What were you trying to do?</h2>
            <p className="mt-1 max-w-[60ch] text-body text-ink-soft">Play through the game first (arrow keys, or select a move). No engine, no marks. Then write your plan in a sentence or two: what you were aiming at once the opening was over.</p>
            <label className="mt-3 block">
              <span className="sr-only">Your plan in this game</span>
              <textarea
                value={plan}
                onChange={(e) => setPlan(e.target.value.slice(0, 400))}
                rows={3}
                placeholder="For example: attack on the kingside with the f-pawn, because their king had castled short."
                className="w-full max-w-[60ch] rounded-control border border-line-strong bg-paper px-3 py-2 text-body outline-none focus:border-brass"
              />
            </label>
            <div className="mt-3 flex gap-2">
              <Button variant="primary" onClick={() => setStep("turn")}>
                Next
              </Button>
              {!plan.trim() && <p className="self-center text-small text-ink-soft">You can leave it empty.</p>}
            </div>
          </>
        )}
        {step === "turn" && (
          <>
            <p className="text-caption text-ink-soft">Step 2 of 3</p>
            <h2 className="mt-1 font-display text-h3">Where did the game turn?</h2>
            <p className="mt-1 max-w-[60ch] text-body text-ink-soft">Go to the one move, yours or theirs, that decided the game: the move after which it was a different game. Then confirm.</p>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <Button
                variant="primary"
                disabled={selected === null}
                onClick={() => {
                  setTurn(selected);
                  setStep("worst");
                }}
              >
                {selected === null ? "Select a move" : `It turned at ${label(selected)}`}
              </Button>
              <Button variant="quiet" onClick={() => setStep("plan")}>
                Back
              </Button>
            </div>
          </>
        )}
        {step === "worst" && (
          <>
            <p className="text-caption text-ink-soft">Step 3 of 3</p>
            <h2 className="mt-1 font-display text-h3">Which was your worst move?</h2>
            <p className="mt-1 max-w-[60ch] text-body text-ink-soft">Go to the move of yours you would most like to take back. It can be the turning point again.</p>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <Button variant="primary" disabled={selected === null || game.plies[selected].mover !== game.you} onClick={() => selected !== null && finish(selected)}>
                {selected === null ? "Select a move" : game.plies[selected].mover !== game.you ? "That move is theirs: select one of yours" : `My worst move was ${label(selected)}`}
              </Button>
              <Button variant="quiet" onClick={() => setStep("turn")}>
                Back
              </Button>
            </div>
          </>
        )}
        {step === "compare" && turn !== null && worst !== null && (
          <>
            <h2 className="font-display text-h3">Your reading and the engine&rsquo;s</h2>
            <dl className="mt-3 flex flex-col gap-4">
              <div className="rounded-panel border border-line bg-surface px-4 py-3">
                <dt className="text-small font-semibold text-ink-soft">Where the game turned</dt>
                <dd className="mt-1 text-body">
                  You:{" "}
                  <button type="button" onClick={() => setAt(turn + 1)} className="font-semibold text-brass-text underline-offset-2 hover:underline">
                    {label(turn)}
                  </button>
                  {game.turn !== null && (
                    <>
                      . The engine:{" "}
                      <button type="button" onClick={() => setAt(game.turn! + 1)} className="font-semibold text-brass-text underline-offset-2 hover:underline">
                        {label(game.turn)}
                      </button>
                      , {side(game.plies[game.turn].mover)} move, which cost {Math.round(game.plies[game.turn].loss)} points of winning chances
                    </>
                  )}
                  .
                </dd>
                <dd className="mt-1 text-small text-ink-soft">{verdict(turn, game.turn)}</dd>
              </div>
              <div className="rounded-panel border border-line bg-surface px-4 py-3">
                <dt className="text-small font-semibold text-ink-soft">Your worst move</dt>
                <dd className="mt-1 text-body">
                  You:{" "}
                  <button type="button" onClick={() => setAt(worst + 1)} className="font-semibold text-brass-text underline-offset-2 hover:underline">
                    {label(worst)}
                  </button>
                  {game.worst !== null && (
                    <>
                      . The engine:{" "}
                      <button type="button" onClick={() => setAt(game.worst! + 1)} className="font-semibold text-brass-text underline-offset-2 hover:underline">
                        {label(game.worst)}
                      </button>
                      , which cost {Math.round(game.plies[game.worst].loss)} points
                    </>
                  )}
                  .
                </dd>
                <dd className="mt-1 text-small text-ink-soft">{verdict(worst, game.worst)}</dd>
              </div>
              {plan.trim() && (
                <div className="rounded-panel border border-line bg-surface px-4 py-3">
                  <dt className="text-small font-semibold text-ink-soft">Your plan</dt>
                  <dd className="mt-1 text-body">{plan}</dd>
                  <dd className="mt-1 text-small text-ink-soft">Read the review with this in mind: did the plan fail, or did a single move spoil a good plan?</dd>
                </div>
              )}
            </dl>
            <div className="mt-4 flex flex-wrap gap-2">
              <ButtonLink href={`/games/${game.id}${game.turn !== null ? `?ply=${game.turn}` : ""}`} variant="primary">
                Open the full review
              </ButtonLink>
              <Button
                variant="quiet"
                onClick={() => {
                  setStep("plan");
                  setTurn(null);
                  setWorst(null);
                  setAt(0);
                }}
              >
                Do it again
              </Button>
            </div>
          </>
        )}
        {moves}
        <p className="mt-2 text-small text-ink-soft">
          {game.title}.{" "}
          {step !== "compare" && (
            <Link href={`/games/${game.id}`} className="underline-offset-2 hover:underline">
              Skip this and open the review
            </Link>
          )}
        </p>
      </div>
    </div>
  );
}

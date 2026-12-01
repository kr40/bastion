"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Board } from "@/components/board/Board";
import { MoveText } from "@/components/board/MoveText";
import { Button } from "@/components/ui/Button";
import { ProgressDots } from "@/components/ui/Progress";
import { DrillFrame, DrillPage, PromptCard } from "./DrillFrame";
import { useBoardKeys } from "@/components/workspace/useBoardKeys";
import { moveNumberLabel } from "@/lib/chess/analysis";
import { uciSquares } from "@/lib/chess/position";
import type { MistakeSequence } from "@/server/habits";

/**
 * Spot the mistake (PLAN-4 phase 39): five moves from one of your games, one of them a real mistake.
 * Step through them on the board and say which. It trains the look you need during a game, when
 * nobody tells you that something just went wrong.
 */
const TITLE = "Spot the mistake";
const META = "Five moves from one of your games. One of them was a real mistake: find it.";

export function SpotMistake() {
  const [items, setItems] = useState<MistakeSequence[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [i, setI] = useState(0);
  /** How many of the moves have been played on the board: 0 is the position before the first. */
  const [step, setStep] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [right, setRight] = useState(0);
  /** Each answer of the round, right or wrong, for the dots. */
  const [results, setResults] = useState<boolean[]>([]);
  const [finished, setFinished] = useState(false);

  const [round, setRound] = useState(0);
  useEffect(() => {
    let live = true;
    fetch("/api/habits?spot=8")
      .then((r) => r.json() as Promise<MistakeSequence[]>)
      .then((list) => live && setItems(list))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [round]);
  const load = () => {
    setItems(null);
    setI(0);
    setStep(0);
    setPicked(null);
    setRight(0);
    setResults([]);
    setFinished(false);
    setRound((r) => r + 1);
  };

  const item = items?.[i];
  const moves = item?.ucis.length ?? 0;
  useBoardKeys({ prev: () => setStep((s) => Math.max(0, s - 1)), next: () => setStep((s) => Math.min(moves, s + 1)), first: () => setStep(0), last: () => setStep(moves) });

  if (failed)
    return (
      <DrillPage title={TITLE} meta={META}>
        <p className="text-body text-ink-soft">Couldn&rsquo;t load the positions.</p>
      </DrillPage>
    );
  if (!items)
    return (
      <DrillPage title={TITLE} meta={META}>
        <div className="skeleton h-96 w-full max-w-[560px]" />
      </DrillPage>
    );
  if (!item)
    return (
      <DrillPage title={TITLE} meta={META}>
      <p className="max-w-[60ch] text-body text-ink-soft">
        This drill is made from your analyzed games, and there aren&rsquo;t enough yet. Import some games in{" "}
        <Link href="/games" className="font-semibold text-brass-text hover:underline">
          Games
        </Link>{" "}
        and let the analysis finish.
      </p>
      </DrillPage>
    );

  const startPly = (Number(item.fen.split(" ")[5] ?? 1) - 1) * 2 + (item.fen.split(" ")[1] === "b" ? 1 : 0);
  const label = (k: number) => `${moveNumberLabel(startPly + k)}${item.sans[k]}`;
  const answer = (k: number) => {
    if (picked !== null) return;
    setPicked(k);
    setStep(item.answer + 1);
    const ok = k === item.answer;
    const r = right + (ok ? 1 : 0);
    setRight(r);
    setResults((x) => [...x, ok]);
    if (i + 1 >= items.length) {
      setFinished(true);
      void fetch("/api/habits", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "drill", kind: "spotMistake", right: r, asked: items.length }) }).catch(() => {});
    }
  };
  const mover = item.mover === "white" ? "White" : "Black";

  return (
    <DrillFrame
      title={TITLE}
      meta={META}
      count={<ProgressDots done={results.length} total={items.length} results={results} current={results.length} label={`Sequence ${i + 1} of ${items.length}, ${right} found so far`} />}
      board={
        <Board
          fen={step === 0 ? item.fen : item.fens[step - 1]}
          orientation={item.fen.split(" ")[1] === "w" ? "white" : "black"}
          lastMove={step === 0 ? undefined : uciSquares(item.ucis[step - 1])}
          onWheelStep={(d) => setStep((s) => Math.max(0, Math.min(moves, s + (d < 0 ? -1 : 1))))}
          label={step === 0 ? "The position before the five moves." : `The position after ${label(step - 1)}.`}
        />
      }
    >
      <PromptCard
        tone={picked === null ? undefined : picked === item.answer ? "good" : "bad"}
        title={picked === null ? "Which of these five moves was the mistake?" : picked === item.answer ? "Right" : `It was ${label(item.answer)}`}
        actions={
          picked !== null && !finished ? (
            <Button
              variant="primary"
              onClick={() => {
                setI(i + 1);
                setStep(0);
                setPicked(null);
              }}
            >
              Next sequence
            </Button>
          ) : undefined
        }
      >
        {picked === null ? (
          <p className="text-ink-soft">Step through them with the arrow keys, then choose.</p>
        ) : (
          <>
            <p className="text-ink-soft">
              {label(item.answer)} took {mover}&rsquo;s winning chances from {item.before}% to {item.after}%. Better was <span className="font-semibold text-ink">{item.best}</span>.
              {item.reply && item.answer === moves - 1 && (
                <>
                  {" "}
                  The move that punishes it is <span className="font-semibold text-ink">{item.reply}</span>.
                </>
              )}
            </p>
            <p className="mt-1 text-small text-ink-soft">
              {item.title}.{" "}
              <Link href={item.href} className="font-semibold text-brass-text hover:underline">
                Open the game at this move
              </Link>
            </p>
          </>
        )}
      </PromptCard>
      <ol className="mt-4 flex flex-col gap-1">
        <li>
          <button type="button" onClick={() => setStep(0)} className={`w-full rounded-control px-3 py-1.5 text-left text-small ${step === 0 ? "bg-brass-wash" : "hover:bg-surface-sunk"} text-ink-soft`}>
            Start of the sequence
          </button>
        </li>
        {item.sans.map((san, k) => {
          const isAnswer = picked !== null && k === item.answer;
          const isWrong = picked === k && k !== item.answer;
          return (
            <li key={k} className={`flex items-center gap-2 rounded-control ${isAnswer ? "bg-good/15" : isWrong ? "bg-blunder/15" : step === k + 1 ? "bg-brass-wash" : ""}`}>
              <button type="button" onClick={() => setStep(k + 1)} aria-current={step === k + 1} className="min-w-0 flex-1 rounded-control px-3 py-1.5 text-left text-body hover:bg-surface-sunk">
                <span className="tabular text-ink-faint">{moveNumberLabel(startPly + k)}</span>
                <MoveText san={san} />
              </button>
              {picked === null ? (
                <Button variant="secondary" className="h-8 shrink-0 px-2.5 text-caption" onClick={() => answer(k)} aria-label={`This one: ${label(k)} was the mistake`}>
                  This one
                </Button>
              ) : (
                (isAnswer || isWrong) && <span className={`shrink-0 pr-3 text-caption font-semibold ${isAnswer ? "text-good" : "text-blunder"}`}>{isAnswer ? "The mistake" : "Your choice"}</span>
              )}
            </li>
          );
        })}
      </ol>
      {finished && (
        <div className="mt-6">
          <PromptCard
            title={`${right} of ${items.length} found`}
            actions={
              <>
                <Button variant="primary" onClick={load}>
                  Another round
                </Button>
                <Link href="/games/habits" className="inline-flex h-10 items-center px-3 text-small font-semibold text-brass-text hover:underline">
                  Your habits
                </Link>
              </>
            }
          >
            <p className="text-ink-soft">In a game nobody says &ldquo;a mistake was just made&rdquo;. Asking it yourself after every move of theirs is the habit.</p>
          </PromptCard>
        </div>
      )}
    </DrillFrame>
  );
}

"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Board } from "@/components/board/Board";
import { MoveText } from "@/components/board/MoveText";
import { Button } from "@/components/ui/Button";
import { ProgressDots } from "@/components/ui/Progress";
import { DrillFrame, DrillPage, PromptCard } from "./DrillFrame";
import { uciSquares } from "@/lib/chess/position";
import type { MovePair } from "@/server/habits";

/**
 * Which move is better (PLAN-4 phase 39): a position from one of your games and two moves, the one
 * that was played and the engine's. Comparing two candidates is most of what choosing a move is.
 */
const TITLE = "Which move is better";
const META = "A position from one of your games and two candidate moves. Compare them, then choose.";

export function TwoMoves() {
  const [items, setItems] = useState<MovePair[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [i, setI] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [right, setRight] = useState(0);
  /** Each answer of the round, right or wrong, for the dots. */
  const [results, setResults] = useState<boolean[]>([]);
  const [finished, setFinished] = useState(false);

  const [round, setRound] = useState(0);
  useEffect(() => {
    let live = true;
    fetch("/api/habits?pairs=10")
      .then((r) => r.json() as Promise<MovePair[]>)
      .then((list) => live && setItems(list))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [round]);
  const load = () => {
    setItems(null);
    setI(0);
    setPicked(null);
    setRight(0);
    setResults([]);
    setFinished(false);
    setRound((r) => r + 1);
  };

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
  const item = items[i];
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

  const answer = (k: number) => {
    if (picked !== null) return;
    setPicked(k);
    const r = right + (k === item.better ? 1 : 0);
    setRight(r);
    setResults((x) => [...x, k === item.better]);
    if (i + 1 >= items.length) {
      setFinished(true);
      void fetch("/api/habits", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "drill", kind: "twoMoves", right: r, asked: items.length }) }).catch(() => {});
    }
  };
  const mover = item.mover === "white" ? "White" : "Black";
  const good = item.options[item.better];
  const bad = item.options[1 - item.better];
  const arrows = item.options.map((o, k) => {
    const [from, to] = uciSquares(o.uci);
    return { from, to, tone: picked === null ? ("brass" as const) : k === item.better ? ("good" as const) : ("bad" as const) };
  });

  return (
    <DrillFrame
      title={TITLE}
      meta={META}
      count={<ProgressDots done={results.length} total={items.length} results={results} current={results.length} label={`Position ${i + 1} of ${items.length}, ${right} right so far`} />}
      board={<Board fen={item.fen} orientation={item.mover} arrows={arrows} label={`${mover} to move. The two moves to compare are ${item.options[0].san} and ${item.options[1].san}.`} />}
    >
      <PromptCard
        tone={picked === null ? undefined : picked === item.better ? "good" : "bad"}
        title={picked === null ? `${mover} to move. Which is better?` : picked === item.better ? "Right" : `${good.san} is better`}
        actions={
          <>
            {item.options.map((o, k) => (
              <Button key={o.uci} variant={picked === k ? "primary" : "secondary"} disabled={picked !== null} onClick={() => answer(k)} className="min-w-28 text-body">
                <MoveText san={o.san} />
              </Button>
            ))}
            {picked !== null && !finished && (
              <Button
                variant="primary"
                onClick={() => {
                  setI(i + 1);
                  setPicked(null);
                }}
              >
                Next position
              </Button>
            )}
          </>
        }
      >
        {picked === null ? (
          <p className="text-ink-soft">One was played in the game, the other is the engine&rsquo;s choice. Work out what each allows.</p>
        ) : (
          <>
            <p className="text-ink-soft">
              With <span className="font-semibold text-ink">{good.san}</span> {mover} keeps winning chances of about {item.afterBetter}%. <span className="font-semibold text-ink">{bad.san}</span> was the move played, and it drops them to {item.afterWorse}%
              {item.reply ? (
                <>
                  : the answer is <span className="font-semibold text-ink">{item.reply}</span>.
                </>
              ) : (
                "."
              )}
            </p>
            <p className="mt-1 text-small text-ink-soft">
              {item.title}.{" "}
              <Link href={item.href} className="font-semibold text-brass-text hover:underline">
                Open the game at this move
              </Link>
              {" or "}
              <Link href={`/analysis?fen=${encodeURIComponent(item.fen)}`} className="font-semibold text-brass-text hover:underline">
                try both on the analysis board
              </Link>
              .
            </p>
          </>
        )}
      </PromptCard>
      {finished && (
        <div className="mt-6">
          <PromptCard
            title={`${right} of ${items.length} right`}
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
            <p className="text-ink-soft">In your own games, name two candidate moves before you play one. Most blunders are the only move that was looked at.</p>
          </PromptCard>
        </div>
      )}
    </DrillFrame>
  );
}

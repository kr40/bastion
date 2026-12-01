"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Board } from "@/components/board/Board";
import { MoveText } from "@/components/board/MoveText";
import { Button } from "@/components/ui/Button";
import { ProgressDots } from "@/components/ui/Progress";
import { DrillFrame, DrillPage, PromptCard, TaskCard } from "./DrillFrame";
import { forcingMoves } from "@/lib/chess/gate";
import { sideToMove, uciToSan } from "@/lib/chess/position";
import type { Color } from "@/lib/chess/types";
import { Fact, Num } from "@/components/ui/Text";

export interface CheckPosition {
  fen: string;
  orientation: Color;
  source: string;
  href: string | null;
}

type Stage = "captures" | "checks";

const TITLE = "Blunder check";
const META = "Before every move: what can they take, and which checks do they have?";

/** Promotions count once, whatever piece is chosen. */
const key = (uci: string) => uci.slice(0, 4);

/**
 * Checks and captures (PLAN-3 phase 30): before every move, look at what the
 * other side can take and every check it has. Each position comes from one of
 * your games just before a piece was lost; play every capture the side to
 * move has, then every check. Scored on completeness, with no clock.
 */
export function BlunderCheck({
  positions,
  test = false,
  need,
  onFinish,
}: {
  positions: CheckPosition[];
  /** A skill test: scores aren't saved as a drill session, and `need` complete positions pass it. */
  test?: boolean;
  need?: number;
  onFinish?: (r: { positions: number; perfect: number; found: number; total: number }) => void;
}) {
  const [index, setIndex] = useState(0);
  const [stage, setStage] = useState<Stage>("captures");
  const [found, setFound] = useState<string[]>([]);
  const [shown, setShown] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [reset, setReset] = useState(0);
  const [tally, setTally] = useState({ perfect: 0, found: 0, total: 0, positionMissed: false });
  const [done, setDone] = useState(false);

  const p = positions[index];
  const all = useMemo(() => (p ? forcingMoves(p.fen) : { captures: [], checks: [] }), [p]);
  const target = [...new Set((stage === "captures" ? all.captures : all.checks).map(key))];
  const mover = p ? (sideToMove(p.fen) === "white" ? "White" : "Black") : "";
  const yours = p ? sideToMove(p.fen) === p.orientation : false;

  const page = (inner: React.ReactNode) => (test ? inner : <DrillPage title={TITLE} meta={META}>{inner}</DrillPage>);

  if (!positions.length)
    return page(
      <p className="text-body text-ink-soft">
        No positions yet. They come from your analyzed games, where a move of yours left a piece to be taken, and from the puzzle collection.{" "}
        <Link href="/games" className="font-semibold text-brass-text hover:underline">
          Import games
        </Link>
      </p>,
    );

  const finish = (t: typeof tally) => {
    setDone(true);
    const r = { positions: positions.length, perfect: t.perfect, found: t.found, total: t.total };
    onFinish?.(r);
    if (!test) void fetch("/api/habits", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "drill", kind: "blunderCheck", ...r }) }).catch(() => {});
  };

  if (done)
    return page(
      <TaskCard live>
        <Fact big>
          {need !== undefined ? (tally.perfect >= need ? "Passed: " : "Not this time: ") : ""}
          {tally.perfect} of {positions.length} positions with everything found
        </Fact>
        <p className="mt-1 text-body text-ink-soft">
          You found <Num>{tally.found}</Num> of <Num>{tally.total}</Num> captures and checks. {tally.perfect === positions.length ? "Every one: this is the look that stops hung pieces." : "The ones people miss most are backward moves and long diagonals."}
        </p>
        {!test && (
          <div className="mt-4 flex gap-2">
            <Button variant="primary" onClick={() => window.location.reload()}>
              Another ten
            </Button>
            <Link href="/games/habits" className="inline-flex h-10 items-center px-3 text-small font-semibold text-brass-text hover:underline">
              Your habits
            </Link>
          </div>
        )}
      </TaskCard>,
    );

  const onMove = (uci: string) => {
    setReset((n) => n + 1);
    if (shown) return;
    const k = key(uci);
    if (found.includes(k)) setNote("Already found.");
    else if (target.includes(k)) {
      setFound([...found, k]);
      setNote(null);
    } else setNote(stage === "captures" ? `${uciToSan(p.fen, uci)} doesn't capture anything.` : `${uciToSan(p.fen, uci)} isn't check.`);
  };

  const reveal = () => {
    setShown(true);
    setNote(null);
    const missed = target.length - found.length;
    setTally((t) => ({ ...t, found: t.found + found.length, total: t.total + target.length, positionMissed: t.positionMissed || missed > 0 }));
  };

  const next = () => {
    setFound([]);
    setShown(false);
    setNote(null);
    if (stage === "captures") return setStage("checks");
    const t = { ...tally, perfect: tally.perfect + (tally.positionMissed ? 0 : 1), positionMissed: false };
    setTally(t);
    setStage("captures");
    if (index + 1 >= positions.length) finish(t);
    else setIndex(index + 1);
  };

  const missed = shown ? target.filter((m) => !found.includes(m)) : [];
  const san = (u: string) => uciToSan(p.fen, all.captures.concat(all.checks).find((x) => key(x) === u) ?? u) ?? u;

  const board = (
    <Board
      fen={p.fen}
      orientation={p.orientation}
      interactive={!shown}
      onMove={onMove}
      resetToken={reset}
      arrows={[...found.map((m) => ({ from: m.slice(0, 2), to: m.slice(2, 4), tone: "good" as const })), ...missed.map((m) => ({ from: m.slice(0, 2), to: m.slice(2, 4), tone: "bad" as const }))]}
      label={`${mover} to move. Play every ${stage === "captures" ? "capture" : "check"} ${mover} has.`}
    />
  );
  const none = stage === "captures" ? "are no captures" : "are no checks";
  const body = (
    <>
      <PromptCard
        eyebrow={test ? `Position ${index + 1} of ${positions.length}` : undefined}
        tone={shown ? (missed.length === 0 ? "good" : "bad") : undefined}
        title={stage === "captures" ? `Play every capture ${yours ? "you have" : `${mover} has`}` : `Now every check ${yours ? "you have" : `${mover} has`}`}
        actions={
          !shown ? (
            // "There are none" is an answer, and often the wrong one: it is a quiet button, so the bright one
            // on the screen is never a way to fail at once. The board is where the work is done.
            <Button variant={found.length === 0 ? "secondary" : "primary"} onClick={reveal} title={found.length === 0 ? "Look once more before you say so: a capture or check you didn't play counts as missed" : undefined}>
              {found.length === 0 ? `There ${none}` : "That's all of them"}
            </Button>
          ) : (
            <Button variant="primary" onClick={next}>
              {stage === "captures" ? "Now the checks" : index + 1 >= positions.length ? "See the score" : "Next position"}
            </Button>
          )
        }
      >
        <p className="text-ink-soft">
          {stage === "captures" ? `${mover} is to move${yours ? "" : ", the side about to take your piece"}. Play each capture on the board.` : "Play each check on the board. There may be none."}
        </p>
        <p className="mt-2">
          Found <span className="tabular font-semibold">{found.length}</span>
          {shown && (
            <>
              {" "}
              of <span className="tabular font-semibold">{target.length}</span>
            </>
          )}
          {found.length > 0 && (
            <span className="ml-2 text-ink-soft">
              {found.map((m) => (
                <span key={m} className="mr-1.5">
                  <MoveText san={san(m)} />
                </span>
              ))}
            </span>
          )}
        </p>
        {note && <p className="mt-1 text-small text-ink-soft">{note}</p>}
        {shown && (
          <p className="mt-1 text-small">
            {missed.length === 0 ? (
              target.length === 0 ? (
                `Right: there ${none}.`
              ) : (
                "All of them."
              )
            ) : (
              <>
                Missed:{" "}
                {missed.map((m) => (
                  <span key={m} className="mr-1.5 font-semibold text-blunder">
                    <MoveText san={san(m)} />
                  </span>
                ))}
              </>
            )}
          </p>
        )}
      </PromptCard>
      {shown && stage === "checks" && (
        <p className="mt-4 text-small text-ink-soft">
          {p.source}{" "}
          {p.href && (
            <Link href={p.href} className="font-semibold text-brass-text hover:underline">
              Open the game
            </Link>
          )}
        </p>
      )}
    </>
  );

  // Inside a skill test the page around it has the heading; on its own it is a trainer like the others.
  if (test)
    return (
      <div className="grid gap-6 lg:grid-cols-[minmax(0,560px)_minmax(0,1fr)]">
        {board}
        <div aria-live="polite">{body}</div>
      </div>
    );
  return (
    <DrillFrame title={TITLE} meta={META} count={<ProgressDots done={index} total={positions.length} current={index} label={`Position ${index + 1} of ${positions.length}`} />} board={board}>
      {body}
    </DrillFrame>
  );
}

"use client";

import { Check, Lightbulb, RotateCcw } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Board } from "@/components/board/Board";
import { BoardControls, useBrowse } from "@/components/board/BoardControls";
import { useBoardKeys } from "@/components/workspace/useBoardKeys";
import { MoveText } from "@/components/board/MoveText";
import { Button, ButtonLink } from "@/components/ui/Button";
import { RichText } from "@/components/ui/RichText";
import { moveNumberLabel } from "@/lib/chess/analysis";
import { START_FEN, replaySan, sideToMove, uciSquares, uciToSan } from "@/lib/chess/position";
import type { BoardArrow, SquareMark } from "@/lib/chess/types";
import type { Chapter, Opening } from "@/lib/openings/types";
import { useCoachScreen } from "@/lib/coach/screen";
import { playSound } from "@/lib/sound";
import { SecondScreenButton } from "@/components/prep/SecondScreenButton";
import { Workspace } from "@/components/workspace/Workspace";
import { TaskCard } from "@/components/train/DrillFrame";
import { Fact } from "@/components/ui/Text";

type Attempt = { status: "waiting" } | { status: "wrong"; san: string } | { status: "hint" } | { status: "shown" };

const KIND_LABEL: Record<Chapter["kind"], string> = {
  main: "Main line",
  play: "Play the gambit",
  face: "Face the gambit",
  spring: "Spring the trap",
  avoid: "Avoid the trap",
};
/** Outside the gambits, a "play" chapter is a second line of the opening and a "face" chapter is something the other side may try: neither is a gambit. */
const kindLabel = (kind: Chapter["kind"], gambit: boolean) => (gambit ? KIND_LABEL[kind] : kind === "play" ? "Another line" : kind === "face" ? "What they may try" : KIND_LABEL[kind]);

/**
 * One chapter, in two passes. First you are shown the line: each of your moves
 * appears with an arrow and its reason before you play it. Then you play the
 * same line from memory. Opponent moves happen on their own in both.
 */
export interface WarmUpProps {
  /** 1-based chapter number in the run. */
  position: number;
  total: number;
  /** Moves on to the next chapter, or null after the last one. */
  onNext: (() => void) | null;
}

export function ChapterPlayer({
  opening,
  chapter,
  nextChapter,
  warmUp,
}: {
  opening: Opening;
  chapter: Chapter;
  nextChapter: Chapter | null;
  /** Warm-up runs: quicker replies, nothing saved, chapters chained in place. */
  warmUp?: WarmUpProps;
}) {
  const played = useMemo(() => replaySan(START_FEN, chapter.line.map((s) => s.san)), [chapter]);
  const fens = useMemo(() => [START_FEN, ...played.map((p) => p.fen)], [played]);
  // Warm-ups replay lines you've already learnt, so they go straight to recall.
  const [phase, setPhase] = useState<"learn" | "recall">(warmUp ? "recall" : "learn");
  const learning = phase === "learn";
  const [revealed, setRevealed] = useState(chapter.known);
  const [attempt, setAttempt] = useState<Attempt>({ status: "waiting" });
  const [tries, setTries] = useState(0);
  const [mistakes, setMistakes] = useState(0);
  const [shown, setShown] = useState(0);
  const saved = useRef(false);
  const notesEnd = useRef<HTMLLIElement>(null);

  const done = revealed >= chapter.line.length;
  const fen = fens[revealed];
  const toMove = done ? null : sideToMove(fen);
  const yourTurn = !done && toMove === chapter.side;
  const step = chapter.line[revealed];
  useCoachScreen({
    screen: "Lesson",
    fen,
    moves: played.slice(0, revealed).map((p) => p.uci),
    orientation: chapter.side,
    opening: `${opening.name}, chapter "${chapter.title}"`,
    note: yourTurn ? "They're trying to find the next move of the lesson. Hint rather than give it away, unless they ask." : undefined,
  });
  const expectedUci = played[revealed]?.uci;
  // Step back through the moves revealed so far; the lesson waits on the current move.
  const nav = useBrowse(revealed + 1, `${chapter.id}-${phase}`);
  const [orientation, setOrientation] = useState(chapter.side);
  useBoardKeys({ prev: nav.prev, next: nav.next, first: nav.first, last: nav.last, flip: () => setOrientation((o) => (o === "white" ? "black" : "white")) });

  // The opponent's moves play themselves after a short pause.
  useEffect(() => {
    if (done || yourTurn) return;
    const pause = warmUp ? 350 : revealed === chapter.known ? 900 : 700;
    const t = setTimeout(() => setRevealed((r) => r + 1), pause);
    return () => clearTimeout(t);
  }, [done, yourTurn, revealed, chapter.known, warmUp]);

  // Save progress once, when the chapter is finished.
  useEffect(() => {
    // Only the pass from memory counts as finishing the chapter.
    if (!done || saved.current || warmUp || learning) return;
    saved.current = true;
    playSound("correct");
    void fetch("/api/lessons", {
      method: "POST",
      headers: { "content-type": "application/json" },
      // A move you had to be shown counts the same as a wrong try.
      body: JSON.stringify({ slug: opening.slug, chapter: chapter.id, mistakes: mistakes + shown }),
    }).catch(() => {});
  }, [done, opening.slug, chapter.id, mistakes, shown, warmUp, learning]);

  useEffect(() => {
    notesEnd.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [revealed]);

  const onMove = (uci: string) => {
    if (!yourTurn || !expectedUci) return;
    const san = uciToSan(fen, uci);
    if (san && san === uciToSan(fen, expectedUci)) {
      setRevealed((r) => r + 1);
      setAttempt({ status: "waiting" });
    } else {
      // While you're being shown the line there is nothing to get wrong.
      playSound("wrong");
      if (!learning) setMistakes((m) => m + 1);
      setTries((t) => t + 1);
      setAttempt({ status: "wrong", san: san ?? uci });
    }
  };

  // Board decorations for the current state.
  const lastStep = chapter.line[revealed - 1];
  let arrows: BoardArrow[] = [];
  let marks: SquareMark[] = [];
  if (yourTurn && expectedUci) {
    const [from, rawTo] = uciSquares(expectedUci);
    let to = rawTo;
    // Chess960 castling UCI points from king to rook; draw the arrow to the king's destination square instead.
    if (step?.san.startsWith("O-O-O")) to = from === "e1" ? "c1" : from === "e8" ? "c8" : to;
    else if (step?.san.startsWith("O-O")) to = from === "e1" ? "g1" : from === "e8" ? "g8" : to;
    if (attempt.status === "hint" || learning) marks = [{ square: from, tone: "focus" }];
    if (learning || attempt.status === "shown") arrows = [{ from, to, tone: "brass" }];
  } else if (lastStep?.arrows) {
    arrows = lastStep.arrows;
  }

  const restart = (next: "learn" | "recall" = phase) => {
    setPhase(next);
    setRevealed(chapter.known);
    setAttempt({ status: "waiting" });
    setMistakes(0);
    setShown(0);
    setTries((t) => t + 1);
    saved.current = false;
  };

  const eyebrow = warmUp ? `Warm-up, chapter ${warmUp.position} of ${warmUp.total}` : `${kindLabel(chapter.kind, opening.category === "gambit")}, ${learning ? "step 1 of 2: learn the moves" : "step 2 of 2: from memory"}`;

  const panel = (
    <>
      {yourTurn && learning && (
        <TaskCard live>
          <Fact>
            {moveNumberLabel(revealed)} <MoveText san={step.san} /> is the move
          </Fact>
          <p className="mt-1.5 max-w-[56ch] text-body">
            <RichText text={step.why} />
          </p>
          <p className="mt-2 max-w-[56ch] text-small text-ink-soft">
            {!nav.live
              ? "You're looking back at an earlier move. Jump back to the current move to play."
              : attempt.status === "wrong"
                ? "Not that one. Play the move the arrow shows."
                : "Play it on the board: the arrow shows where the piece goes."}
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button variant="secondary" onClick={() => expectedUci && onMove(expectedUci)}>
              Play it for me
            </Button>
            <Button variant="quiet" onClick={() => restart("recall")}>
              I know this line: test me
            </Button>
          </div>
        </TaskCard>
      )}
      {done && learning && (
        <div className="rounded-panel border border-line-strong bg-surface p-5">
          <Fact big>That&apos;s the whole line</Fact>
          <p className="mt-2 max-w-[60ch] text-body">
            <RichText text={chapter.outro} />
          </p>
          <p className="mt-2 max-w-[60ch] text-small text-ink-soft">
            Now play it once more without the arrows. That is what makes it stick, and it adds these moves to your reviews.
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button variant="primary" onClick={() => restart("recall")}>
              Play it from memory
            </Button>
            <Button variant="quiet" onClick={() => restart("learn")} icon={<RotateCcw aria-hidden className="size-4" />}>
              Show me the line again
            </Button>
          </div>
        </div>
      )}
      {yourTurn && !learning && (
        <TaskCard live>
          <Fact>Your move</Fact>
          <p className="mt-1.5 max-w-[56ch] text-body">
            {attempt.status === "wrong" ? (
              <>
                <span className="font-semibold">
                  <MoveText san={attempt.san} /> isn&apos;t the move this lesson teaches.
                </span>{" "}
                It may not be a bad move, but the line continues another way. Try again, or ask for a hint.
              </>
            ) : attempt.status === "shown" ? (
              "The arrow shows the move. Play it on the board."
            ) : (
              `Find ${chapter.side === "white" ? "White" : "Black"}'s move.`
            )}
          </p>
          {attempt.status === "hint" && (
            <p className="mt-3 flex max-w-[56ch] gap-2 text-body text-ink-soft">
              <Lightbulb aria-hidden className="mt-1 size-4 shrink-0 text-brass-text" />
              {step.hint ?? "The highlighted piece is the one to move."}
            </p>
          )}
          <div className="mt-4 flex flex-wrap gap-2">
            {attempt.status !== "hint" && attempt.status !== "shown" && (
              <Button variant="secondary" onClick={() => setAttempt({ status: "hint" })} icon={<Lightbulb aria-hidden className="size-4" />}>
                Give me a hint
              </Button>
            )}
            {attempt.status !== "shown" && (
              <Button
                variant="quiet"
                onClick={() => {
                  setAttempt({ status: "shown" });
                  setShown((n) => n + 1);
                }}
              >
                Show the solution
              </Button>
            )}
          </div>
        </TaskCard>
      )}
      {!done && !yourTurn && (
        <p aria-live="polite" className="text-small text-ink-soft">
          {toMove === "white" ? "White" : "Black"} is moving…
        </p>
      )}
      {done && !learning && (
        <div className="rounded-panel border border-line-strong bg-surface p-5">
          <Fact big className="flex items-center gap-2">
            <Check aria-hidden className="size-6 text-good" strokeWidth={2.5} />
            {chapter.claim === "mate" ? "Checkmate" : "Chapter complete"}
          </Fact>
          <p className="mt-2 max-w-[60ch] text-body">
            <RichText text={chapter.outro} />
          </p>
          <p className="mt-2 text-small text-ink-soft">
            {mistakes === 0 && shown === 0
              ? "You found every move first time."
              : [
                  mistakes ? `${mistakes} wrong ${mistakes === 1 ? "try" : "tries"}` : "",
                  shown ? `${shown} ${shown === 1 ? "move" : "moves"} shown` : "",
                ]
                  .filter(Boolean)
                  .join(" and ") + " along the way. Play it again to lock it in."}
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            {warmUp ? (
              warmUp.onNext ? (
                <Button variant="primary" onClick={warmUp.onNext}>
                  Next: {nextChapter?.title}
                </Button>
              ) : (
                <ButtonLink href={`/learn/${opening.slug}`} variant="primary">
                  Warm-up done. Back to {opening.name}
                </ButtonLink>
              )
            ) : nextChapter ? (
              <ButtonLink href={`/learn/${opening.slug}/${nextChapter.id}`} variant="primary">
                Next: {nextChapter.title}
              </ButtonLink>
            ) : (
              <ButtonLink href={`/learn/${opening.slug}`} variant="primary">
                Back to {opening.name}
              </ButtonLink>
            )}
            {!warmUp && (
              <ButtonLink href="/" variant="secondary">
                Back to today&apos;s session
              </ButtonLink>
            )}
            <Button variant="quiet" onClick={() => restart("recall")} icon={<RotateCcw aria-hidden className="size-4" />}>
              Play it again
            </Button>
            {!warmUp && (
              <Button variant="quiet" onClick={() => restart("learn")}>
                Show me the line again
              </Button>
            )}
          </div>
        </div>
      )}
    </>
  );

  return (
    <Workspace
      back={{ href: `/learn/${opening.slug}`, label: opening.name }}
      eyebrow={eyebrow}
      title={chapter.title}
      actions={<SecondScreenButton compact sans={chapter.line.map((x) => x.san)} title={`${opening.name}: ${chapter.title}`} />}
      live
      underBoard={
        <BoardControls fen={fens[nav.index]} orientation={orientation} onFlip={() => setOrientation((o) => (o === "white" ? "black" : "white"))} nav={nav} backToLive={!nav.live ? nav.last : undefined} />
      }
      board={
        <Board
          fen={fens[nav.index]}
          orientation={orientation}
          lastMove={nav.index > 0 ? uciSquares(played[nav.index - 1].uci) : undefined}
          arrows={nav.live ? arrows : undefined}
          marks={nav.live ? marks : undefined}
          interactive={yourTurn && nav.live}
          onWheelStep={(d) => (d < 0 ? nav.prev() : nav.next())}
          onMove={onMove}
          resetToken={tries}
          label={`${chapter.title}. ${yourTurn ? "Your move." : ""}`}
        />
      }
      top={panel}
    >
      <p className="max-w-[60ch] text-body text-ink-soft">
        <RichText text={chapter.intro} />
      </p>

      <ol className="mt-4 flex gap-1" aria-label="Moves in this chapter">
        {chapter.line.map((_, i) => (
          <li
            key={i}
            className={`h-1.5 flex-1 rounded-full ${i < revealed ? (i < chapter.known ? "bg-ink-faint" : "bg-good") : i === revealed ? "bg-brass" : "bg-line-strong"}`}
          />
        ))}
      </ol>

      <ol className="relative mt-4 flex flex-col gap-2.5 pr-1">
        {chapter.line.slice(0, revealed).map((s, i) => {
          const latest = i === revealed - 1;
          const yours = sideToMove(fens[i]) === chapter.side;
          return (
            <li key={i} ref={latest ? notesEnd : undefined} className={`flex gap-4 ${latest ? "" : "opacity-80"}`}>
              <span className={`tabular w-[4.75rem] shrink-0 whitespace-nowrap pt-px text-body font-semibold ${yours ? "" : "text-ink-soft"}`}>
                {moveNumberLabel(i)} <MoveText san={s.san} />
              </span>
              <p className="min-w-0 max-w-[56ch] text-body">
                {s.mistake && <span className="mr-1.5 font-semibold text-blunder">Mistake.</span>}
                <RichText text={s.why} />
              </p>
            </li>
          );
        })}
      </ol>
    </Workspace>
  );
}

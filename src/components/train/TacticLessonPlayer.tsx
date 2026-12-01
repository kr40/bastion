"use client";

import { Check, CheckCircle2, Lightbulb, RotateCcw, X } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Board } from "@/components/board/Board";
import { BoardControls, useBrowse } from "@/components/board/BoardControls";
import { Button, ButtonLink } from "@/components/ui/Button";
import { useBoardKeys } from "@/components/workspace/useBoardKeys";
import { Workspace } from "@/components/workspace/Workspace";
import type { TacticExample, TacticLesson } from "@/data/tactics";
import { START_FEN, gameEnd, playUci, sideToMove, uciSquares, uciToSan } from "@/lib/chess/position";
import type { BoardArrow } from "@/lib/chess/types";
import { useCoachScreen } from "@/lib/coach/screen";
import { TaskCard } from "@/components/train/DrillFrame";
import { Fact } from "@/components/ui/Text";

function saveDone(theme: string) {
  void fetch("/api/lessons", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ slug: "tactics", chapter: theme, mistakes: 0 }),
  }).catch(() => {});
}

const sideName = (fen: string) => (sideToMove(fen) === "white" ? "White" : "Black");

/**
 * A tactic lesson (PLAN-4 phase 35): what the tactic is and how to spot it, the lesson's own examples
 * played on the board, then `practice`: eight more from real games, taken from the puzzle collection
 * and rising in difficulty (PLAN-7). The puzzles of the theme are a link on every step, not only at
 * the end. The lesson counts as done once its own examples have been played (or, when it has none,
 * the first three from the collection).
 */
export function TacticLessonPlayer({ lesson, title, puzzleLabel, wasDone, practice = [], puzzles = "" }: { lesson: TacticLesson; title: string; /** For a lesson that is not a puzzle theme: the name of the nearest theme. */ puzzleLabel?: string; wasDone: boolean; practice?: TacticExample[]; /** How many puzzles of this theme the app holds, written out ("2,25,428"); empty when none. */ puzzles?: string }) {
  const [n, setN] = useState(0);
  const [finished, setFinished] = useState(wasDone);
  const examples = [...lesson.examples, ...practice];
  const example = examples[n];
  const last = n === examples.length - 1;
  const doneAt = lesson.examples.length > 0 ? lesson.examples.length : Math.min(3, examples.length);

  // The puzzles this lesson leads to: its own theme, or the nearest one when it has none.
  const puzzleHref = `/train/puzzles?theme=${lesson.puzzles ?? lesson.theme}`;
  const puzzleText = puzzleLabel ? `Nearest puzzles: ${puzzleLabel.toLowerCase()}` : `Puzzles: ${title.toLowerCase()}`;

  const finish = () => {
    if (!finished) saveDone(lesson.theme);
    setFinished(true);
  };

  const about = (
    <>
      <p className="max-w-[60ch] text-lead text-ink-soft">{lesson.what}</p>
      {lesson.spot.length > 0 && (
        <>
          <h2 className="mt-5 font-sans text-small font-semibold text-ink-soft">How to spot it</h2>
          <ul className="mt-1.5 max-w-[60ch] list-disc space-y-1.5 pl-5 text-body">
            {lesson.spot.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ul>
        </>
      )}
      {/* The way to the puzzles of this theme, there on every step of the lesson. */}
      <p className="mt-5 text-small">
        <Link href={puzzleHref} className="font-semibold text-brass-text underline-offset-2 hover:underline">
          {puzzleText}
        </Link>
        {puzzles && <span className="tabular ml-2 text-ink-soft">{puzzles} in the app</span>}
      </p>
    </>
  );

  const onward = (
    <div className="mt-5 flex flex-wrap items-center gap-2">
      <ButtonLink href={puzzleHref} variant="primary" onClick={finish}>
        {puzzleText}
      </ButtonLink>
      {lesson.more && (
        <ButtonLink href={lesson.more.href} variant="secondary" onClick={finish}>
          {lesson.more.label}
        </ButtonLink>
      )}
      <ButtonLink href="/train/basics#tactics" variant="quiet">
        All the lessons
      </ButtonLink>
      {finished && (
        <span className="inline-flex items-center gap-1.5 text-small text-good">
          <CheckCircle2 aria-hidden className="size-4" />
          Lesson done
        </span>
      )}
    </div>
  );

  // A lesson with nothing to play: the words, and where to go next.
  if (!example) {
    return (
      <Workspace back={{ href: "/train/basics#tactics", label: "Checkmates and tactics" }} eyebrow="Tactic lesson" title={title} board={<Board fen={START_FEN} orientation="white" interactive={false} label="The starting position. This lesson has no example to play." />}>
        {about}
        {onward}
      </Workspace>
    );
  }

  return (
    <ExamplePlayer
      key={n}
      example={example}
      title={title}
      step={examples.length > 1 ? `Example ${n + 1} of ${examples.length}${n >= lesson.examples.length ? ", from a real game" : ""}` : "Example"}
      about={about}
      onSolved={n + 1 >= doneAt ? finish : undefined}
      after={
        last ? (
          onward
        ) : (
          <div className="mt-4">
            <Button variant="primary" onClick={() => setN(n + 1)}>
              Next example
            </Button>
          </div>
        )
      }
    />
  );
}

/** One position played out on the board: you move, the line replies. A lesson's example, or the daily puzzle. */
export function ExamplePlayer({
  example,
  title,
  step,
  about,
  after,
  onSolved,
  back = { href: "/train/basics#tactics", label: "Checkmates and tactics" },
  eyebrow = "Tactic lesson",
  screen = "Tactic lesson",
  wrong = "That isn't the move this example is about. Try again, or ask for the move.",
}: {
  example: TacticExample;
  title: string;
  step: string;
  about: React.ReactNode;
  /** Shown once the example has been played through. */
  after: React.ReactNode;
  onSolved?: () => void;
  back?: { href: string; label: string };
  eyebrow?: React.ReactNode;
  /** What the coach is told this screen is. */
  screen?: string;
  /** What a wrong move is told. */
  wrong?: string;
}) {
  const you = sideToMove(example.fen);
  const [fens, setFens] = useState([example.fen]);
  const [lastMove, setLastMove] = useState<string | null>(null);
  /** How many moves of the line have been played. */
  const [ply, setPly] = useState(0);
  const [status, setStatus] = useState<"play" | "wrong" | "done">("play");
  const [hint, setHint] = useState(false);
  const [shown, setShown] = useState(false);
  const [token, setToken] = useState(0);
  const nav = useBrowse(fens.length, token);
  const [orientation, setOrientation] = useState(you);
  const flip = () => setOrientation((o) => (o === "white" ? "black" : "white"));
  useBoardKeys({ prev: nav.prev, next: nav.next, first: nav.first, last: nav.last, flip });
  const fen = fens.at(-1)!;
  useCoachScreen({ screen, fen, orientation: you, opening: title, note: status === "done" ? undefined : "They're working on this example. Hint rather than give the answer, unless they ask." });

  const reset = () => {
    setFens([example.fen]);
    setLastMove(null);
    setPly(0);
    setStatus("play");
    setHint(false);
    setShown(false);
    setToken((t) => t + 1);
  };

  /** Plays your move and, after a beat, the reply the line gives. */
  const advance = (uci: string, at: number, from: string[]) => {
    const after = playUci(from.at(-1)!, uci)!;
    const next = [...from, after];
    setFens(next);
    setLastMove(uci);
    const reply = example.line[at + 1];
    if (reply === undefined || gameEnd(after)) {
      setPly(example.line.length);
      setStatus("done");
      onSolved?.();
      return;
    }
    setPly(at + 1);
    setTimeout(() => {
      const then = playUci(after, reply);
      if (!then) return;
      setFens((f) => [...f, then]);
      setLastMove(reply);
      setPly(at + 2);
    }, 600);
  };

  const onMove = (uci: string) => {
    if (status === "done" || ply % 2 === 1) return;
    const after = playUci(fen, uci);
    if (!after) return;
    const want = example.line[ply];
    const same = (m: string) => uciToSan(fen, m) === uciToSan(fen, uci);
    // The line's move, another first move that works as well, or any move that mates.
    const ok = same(want) || (ply === 0 && (example.also ?? []).some(same)) || gameEnd(after)?.kind === "checkmate";
    if (!ok) {
      setStatus("wrong");
      setToken((t) => t + 1);
      return;
    }
    setStatus("play");
    // Another first move takes its own course: the point is made, so the example ends there.
    if (!same(want)) {
      setFens([...fens, after]);
      setLastMove(uci);
      setPly(example.line.length);
      setStatus("done");
      onSolved?.();
      return;
    }
    advance(uci, ply, fens);
  };

  /** Plays the rest of the line for you, one move at a time. */
  const showLine = () => {
    setShown(true);
    let at = ply % 2 === 1 ? ply + 1 : ply;
    let position = fens;
    const step = () => {
      if (at >= example.line.length) {
        setPly(example.line.length);
        setStatus("done");
        onSolved?.();
        return;
      }
      const after = playUci(position.at(-1)!, example.line[at]);
      if (!after) return;
      position = [...position, after];
      setFens(position);
      setLastMove(example.line[at]);
      at += 1;
      setTimeout(step, 700);
    };
    step();
  };

  const want = example.line[ply];
  const arrows: BoardArrow[] = hint && status !== "done" && ply % 2 === 0 && want ? [{ from: want.slice(0, 2), to: want.slice(2, 4), tone: "brass" }] : [];
  const yourTurn = status !== "done" && !shown && ply % 2 === 0;
  const tone = status === "done" ? "good" : status === "wrong" ? "bad" : null;

  return (
    <Workspace
      back={back}
      eyebrow={eyebrow}
      title={title}
      live
      underBoard={<BoardControls fen={fens[nav.index]} orientation={orientation} onFlip={flip} nav={nav} backToLive={!nav.live ? nav.last : undefined} />}
      board={
        <Board
          fen={fens[nav.index]}
          orientation={orientation}
          lastMove={lastMove && nav.live ? uciSquares(lastMove) : undefined}
          arrows={nav.live ? arrows : []}
          interactive={yourTurn && nav.live}
          onWheelStep={(d) => (d < 0 ? nav.prev() : nav.next())}
          onMove={onMove}
          resetToken={token}
          label={`${title}, an example. ${sideName(example.fen)} to play.`}
        />
      }
    >
      {/* What to do comes first, as on every trainer; the pattern's explanation is under it. */}
      <TaskCard tone={tone}>
        <p className="text-small text-ink-soft">{step}</p>
        <Fact className="mt-0.5 flex items-center gap-2">
          {status === "done" && <Check aria-hidden className="size-5 text-good" strokeWidth={2.5} />}
          {status === "wrong" && <X aria-hidden className="size-5 text-blunder" strokeWidth={2.5} />}
          {status === "done" ? (shown ? "That was the idea" : "That's it") : status === "wrong" ? "Not that one" : `${sideName(example.fen)} to play`}
        </Fact>
        <div className="mt-1.5 max-w-[56ch] text-body">
          {status === "done" ? (
            example.note
          ) : status === "wrong" ? (
            wrong
          ) : ply === 0 ? (
            "Find the move. The explanation comes after you've played it."
          ) : (
            "And now?"
          )}
        </div>
        {status === "done" ? (
          <>
            {after}
            <div className="mt-2">
              <Button variant="quiet" onClick={reset} icon={<RotateCcw aria-hidden className="size-4" />}>
                Play it again
              </Button>
            </div>
          </>
        ) : (
          !shown && (
            <div className="mt-4 flex flex-wrap gap-2">
              {!hint && (
                <Button variant="secondary" onClick={() => setHint(true)} icon={<Lightbulb aria-hidden className="size-4" />}>
                  Give me a hint
                </Button>
              )}
              <Button variant="quiet" onClick={showLine}>
                Show the solution
              </Button>
            </div>
          )
        )}
      </TaskCard>
      <div className="mt-6">{about}</div>
    </Workspace>
  );
}

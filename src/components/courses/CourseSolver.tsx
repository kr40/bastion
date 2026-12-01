"use client";

import Link from "next/link";
import { ArrowLeft, ArrowRight, Check, Eye, Lightbulb, RotateCcw, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Board } from "@/components/board/Board";
import { BoardPageSkeleton } from "@/components/board/BoardPageSkeleton";
import { MoveText } from "@/components/board/MoveText";
import { BackLink } from "@/components/ui/BackLink";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Workspace } from "@/components/workspace/Workspace";
import { sideToMove, uciSquares, uciToSan } from "@/lib/chess/position";
import { checkingSquares, judgePlace, PIECE_NAME, placePiece, rowOfAnswer } from "@/lib/courses/place";
import { judgeMove, solutionFens, solutionLinked } from "@/lib/courses/solve";
import type { LinkedMove } from "@/lib/courses/types";
import { LinkedText } from "./LinkedText";
import type { ExerciseView } from "@/server/courses";
import { TaskCard } from "@/components/train/DrillFrame";
import { Fact } from "@/components/ui/Text";

/**
 * One exercise from a course you own, solved on the board (PLAN-4 phase 35).
 * You play your side's moves; the replies play themselves. A wrong move
 * snaps back and is counted; "Show the solution" plays it out for you. Either
 * way the exercise is recorded, and whether it was clean is fixed by your
 * first time through it.
 *
 * Some exercises ask for a piece to be added instead ("Add a knight and it's
 * mate"): there you choose the square, and a square that doesn't do it is
 * answered with why not.
 */
export function CourseSolver({ courseId, start }: { courseId: string; start: number }) {
  const [view, setView] = useState<ExerciseView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ply, setPly] = useState(0);
  const [mistakes, setMistakes] = useState(0);
  const [shown, setShown] = useState(false);
  const [hint, setHint] = useState(false);
  const [bookHint, setBookHint] = useState(false);
  /** A move of the explanation being shown on the board. */
  const [shownMove, setShownMove] = useState<LinkedMove | null>(null);
  const [state, setState] = useState<"playing" | "solved">("playing");
  const [other, setOther] = useState(false);
  const [wrong, setWrong] = useState<string | null>(null);
  /** An exercise that asks for a piece to be added: the square it now stands on with the position, and what was wrong with the last square tried. */
  const [placed, setPlaced] = useState<{ square: string; fen: string } | null>(null);
  const [misplaced, setMisplaced] = useState<{ text: string; reply?: string } | null>(null);
  const [resetToken, setResetToken] = useState(0);
  const [jump, setJump] = useState("");
  const nextRef = useRef<HTMLButtonElement>(null);

  const load = useCallback(
    async (n: number) => {
      setError(null);
      try {
        const res = await fetch(`/api/courses?id=${encodeURIComponent(courseId)}&n=${n}`);
        const j = (await res.json()) as ExerciseView | { error: string };
        if (!res.ok || "error" in j) return setError("error" in j ? j.error : "Couldn't load that exercise.");
        setView(j);
        setPly(0);
        setMistakes(0);
        setShown(false);
        setHint(false);
        setBookHint(false);
        setShownMove(null);
        setOther(false);
        setWrong(null);
        setPlaced(null);
        setMisplaced(null);
        setState("playing");
        setResetToken((t) => t + 1);
        window.history.replaceState(null, "", `?n=${n}`);
      } catch {
        setError("Couldn't reach the app's server.");
      }
    },
    [courseId],
  );

  useEffect(() => {
    const t = setTimeout(() => void load(start), 0);
    return () => clearTimeout(t);
  }, [load, start]);

  const ex = view?.exercise;
  const fens = useMemo(() => (ex ? solutionFens(ex) : []), [ex]);
  const solution = useMemo(() => (ex ? solutionLinked(ex) : { text: "", moves: [] }), [ex]);
  const you = ex ? sideToMove(ex.fen) : "white";
  // The hint for a piece to add: the squares it checks from, or the answer's row when it wins rather than mates.
  const placeHint = useMemo(() => (!ex?.place || !hint ? [] : ex.place.win ? rowOfAnswer(ex) : checkingSquares(ex)), [ex, hint]);
  // What follows a piece that wins, as moves that can be selected.
  const then = useMemo(() => {
    const place = ex?.place;
    if (!ex || !place?.then?.length) return null;
    const fen = placePiece(ex.fen, place.piece, place.squares[0]);
    return fen ? solutionLinked({ fen, line: place.then.slice(0, 3) }) : null;
  }, [ex]);

  const record = useCallback(
    (wrongMoves: number, answerShown: boolean) => {
      if (!ex) return;
      void fetch("/api/courses", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: courseId, n: ex.n, mistakes: wrongMoves, shown: answerShown }) }).catch(() => {});
    },
    [courseId, ex],
  );

  // The opponent's replies play themselves.
  useEffect(() => {
    if (!ex || state !== "playing" || ply % 2 === 0 || ply >= ex.line.length) return;
    const t = setTimeout(() => setPly((p) => p + 1), 450);
    return () => clearTimeout(t);
  }, [ex, ply, state]);

  // When the answer is being shown, the whole line plays out.
  useEffect(() => {
    if (!ex || !shown || state !== "solved" || ply >= ex.line.length) return;
    const t = setTimeout(() => setPly((p) => p + 1), 700);
    return () => clearTimeout(t);
  }, [ex, shown, state, ply]);

  useEffect(() => {
    if (state === "solved") nextRef.current?.focus();
  }, [state]);

  const onMove = (uci: string) => {
    if (!ex || state !== "playing") return;
    const verdict = judgeMove(ex, ply, uci);
    if (verdict.kind === "wrong") {
      setMistakes((m) => m + 1);
      setWrong(uciToSan(fens[ply], uci) ?? uci);
      setResetToken((t) => t + 1);
      return;
    }
    setWrong(null);
    setHint(false);
    if (verdict.kind === "right") return setPly(ply + 1);
    setOther(verdict.other);
    setState("solved");
    // Show the final position: after your move, and the last reply when the book gives one.
    if (!verdict.other) setPly(Math.min(ex.line.length, ply + 1));
    record(mistakes + (hint ? 1 : 0), false);
  };

  const onSquare = (square: string) => {
    if (!ex?.place || state !== "playing") return;
    const verdict = judgePlace(ex, square);
    if (verdict.kind === "taken") return;
    const name = PIECE_NAME[ex.place.piece];
    if (verdict.kind === "wrong") {
      setMistakes((m) => m + 1);
      setMisplaced(
        verdict.why === "impossible"
          ? { text: `A ${name} can't stand on ${square}.` }
          : verdict.why === "quiet"
            ? { text: `A ${name} on ${square} doesn't give check.` }
            : verdict.why === "loses"
              ? { text: `A ${name} on ${square} doesn't win. Look again.` }
              : { text: `A ${name} on ${square} gives check, but it isn't mate`, reply: verdict.reply },
      );
      return;
    }
    setMisplaced(null);
    setHint(false);
    setPlaced({ square, fen: verdict.fen });
    setOther(verdict.other);
    setState("solved");
    record(mistakes + (hint ? 1 : 0), false);
  };

  const showAnswer = () => {
    if (!ex) return;
    if (ex.place) {
      const square = ex.place.squares[0];
      const withPiece = placePiece(ex.fen, ex.place.piece, square);
      if (withPiece) setPlaced({ square, fen: withPiece });
      setMisplaced(null);
    }
    setShown(true);
    setState("solved");
    setWrong(null);
    setPly(0);
    setResetToken((t) => t + 1);
    record(mistakes, true);
  };

  if (error && !view) {
    return (
      <div className="page page-read">
        <BackLink href={`/learn/my-courses/${courseId}`} label="Back to the course" />
        <p className="mt-4 text-body">{error}</p>
        <ButtonLink href={`/learn/my-courses/${courseId}`} className="mt-4" variant="secondary">
          Back to the course
        </ButtonLink>
      </div>
    );
  }
  if (!view || !ex) return <BoardPageSkeleton title={`Exercise ${start}`} back="My courses" />;

  // A solve with another move leaves your move on the board; otherwise the board follows the solution.
  // A move chosen in the explanation takes the board over until another exercise loads.
  const fen = shownMove ? shownMove.fen : ex.place ? (placed?.fen ?? ex.fen) : fens[Math.min(ply, fens.length - 1)];
  const side = you === "white" ? "White" : "Black";
  const hintSquare = !ex.place && hint && state === "playing" && ply % 2 === 0 ? ex.line[ply]?.slice(0, 2) : null;
  const pieceName = ex.place ? PIECE_NAME[ex.place.piece] : "";
  const task = ex.place ? `Add a ${you} ${pieceName}` : `${side} to play`;
  const goal = ex.place ? (ex.place.win ? `Put it on the square where ${side} wins.` : "Put it on the square where it is checkmate.") : view.chapter.goal;
  const marked = ex.place ? (state === "playing" ? placeHint : placed && !shownMove ? [placed.square] : []) : hintSquare ? [hintSquare] : [];
  const clean = state === "solved" && !shown && mistakes === 0 && !hint;

  return (
    <Workspace
      back={{ href: `/learn/my-courses/${courseId}`, label: view.course.title }}
      eyebrow={
        view.chapter.hasLesson ? (
          <Link href={`/learn/my-courses/${courseId}/chapter/${view.chapter.id}`} className="underline-offset-2 hover:text-ink hover:underline" title="Open this chapter's lesson">
            Chapter {view.chapter.index} of {view.chapter.of}: {view.chapter.title}
          </Link>
        ) : (
          `Chapter ${view.chapter.index} of ${view.chapter.of}: ${view.chapter.title}`
        )
      }
      title={`Exercise ${ex.n}`}
      meta={
        <span className="tabular">
          {view.position} of {view.inChapter} in this chapter
          {view.done && (
            <span className="ml-2 inline-flex items-center gap-1 text-good">
              <Check aria-hidden className="size-3.5" />
              solved before{view.done.firstMistakes === 0 && !view.done.shown ? ", first try" : ""}
            </span>
          )}
        </span>
      }
      board={
        <Board
          fen={fen}
          orientation={you}
          lastMove={shownMove ? uciSquares(shownMove.uci) : !ex.place && ply > 0 && !(state === "solved" && other) ? uciSquares(ex.line[ply - 1]) : undefined}
          marks={marked.length ? marked.map((square) => ({ square, tone: "focus" })) : undefined}
          interactive={!ex.place && state === "playing" && ply % 2 === 0}
          onMove={onMove}
          onSquareClick={ex.place && state === "playing" ? onSquare : undefined}
          resetToken={resetToken}
          label={`Exercise ${ex.n}. ${task}. ${goal}`}
        />
      }
      underBoard={
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="quiet" disabled={view.prev === null} onClick={() => view.prev !== null && void load(view.prev)} icon={<ArrowLeft aria-hidden className="size-4" />}>
            Previous
          </Button>
          <Button variant="quiet" disabled={view.next === null} onClick={() => view.next !== null && void load(view.next)} icon={<ArrowRight aria-hidden className="size-4" />}>
            Skip
          </Button>
          <form
            className="ml-auto flex items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const n = Number(jump);
              if (Number.isInteger(n) && n > 0) void load(n);
              setJump("");
            }}
          >
            <label htmlFor="jump" className="text-small text-ink-soft">
              Go to
            </label>
            <input
              id="jump"
              inputMode="numeric"
              value={jump}
              onChange={(e) => setJump(e.target.value.replace(/\D/g, "").slice(0, 4))}
              placeholder="No."
              className="tabular h-9 w-16 rounded-control border border-line-strong bg-surface px-2 text-small"
            />
          </form>
        </div>
      }
    >
      <TaskCard live tone={state === "solved" ? (shown ? "care" : "good") : wrong || misplaced ? "bad" : null}>
        {state === "playing" ? (
          <>
            <Fact>{task}</Fact>
            <p className="mt-1.5 max-w-[56ch] text-body">{goal}</p>
            {ex.intro && <p className="mt-1 max-w-[56ch] text-small text-ink-soft">{ex.intro}</p>}
            {wrong && (
              <p className="mt-3 flex items-center gap-2 text-body">
                <X aria-hidden className="size-4 shrink-0 text-blunder" strokeWidth={2.5} />
                <span>
                  <MoveText san={wrong} /> isn&apos;t it. Look again.
                </span>
              </p>
            )}
            {misplaced && (
              <p className="mt-3 flex items-center gap-2 text-body">
                <X aria-hidden className="size-4 shrink-0 text-blunder" strokeWidth={2.5} />
                <span>
                  {misplaced.text}
                  {misplaced.reply && (
                    <>
                      : {you === "white" ? "Black" : "White"} answers <MoveText san={misplaced.reply} />.
                    </>
                  )}
                </span>
              </p>
            )}
            {error && <p className="mt-3 text-small text-blunder">{error}</p>}
            {bookHint && ex.hint && (
              <p className="mt-3 max-w-[56ch] rounded-control bg-surface-sunk px-3 py-2 text-body">
                <span className="text-small text-ink-soft">From the book: </span>
                {ex.hint}
              </p>
            )}
            {hint && (
              <p className="mt-3 text-small text-ink-soft">
                {!ex.place ? "The highlighted piece is the one to move." : ex.place.win ? "It goes somewhere on the highlighted row." : `A ${pieceName} gives check from the highlighted squares.`}
              </p>
            )}
            <div className="mt-4 flex flex-wrap gap-2">
              {/* One hint button, as on every trainer: the book's hint first where it has one, then the piece to move. */}
              {!hint && (
                <Button variant="secondary" onClick={() => (ex.hint && !bookHint ? setBookHint(true) : setHint(true))} icon={<Lightbulb aria-hidden className="size-4" />}>
                  {ex.hint && bookHint ? "Another hint" : "Give me a hint"}
                </Button>
              )}
              <Button variant="quiet" onClick={showAnswer} icon={<Eye aria-hidden className="size-4" />}>
                Show the solution
              </Button>
            </div>
          </>
        ) : (
          <>
            <Fact className="flex items-center gap-2">
              {!shown && <Check aria-hidden className="size-5 text-good" strokeWidth={2.5} />}
              {shown ? "The answer" : clean ? "Solved, first try" : "Solved"}
            </Fact>
            {ex.place ? (
              <p className="mt-1.5 text-body">
                {other ? "Your square works too. The book's answer: " : ""}
                <span className="font-semibold">
                  {other ? "a" : "A"} {pieceName} on {ex.place.squares[0]}
                  {ex.place.win ? " wins" : " is checkmate"}.
                </span>
                {then && (
                  <>
                    {" "}
                    It goes on <LinkedText text={then.text} moves={then.moves} active={shownMove} onMove={setShownMove} />
                  </>
                )}
              </p>
            ) : (
              <p className="mt-1.5 text-body">
                {other ? "Your move works too. The book's answer: " : ""}
                <span className="font-semibold">
                  <LinkedText text={solution.text} moves={solution.moves} active={shownMove} onMove={setShownMove} />
                </span>
              </p>
            )}
            {!shown && mistakes > 0 && (
              <p className="mt-1 text-small text-ink-soft">
                {mistakes} wrong {mistakes === 1 ? "try" : "tries"} first.
              </p>
            )}
            {/* Not when it only says the answer again ("1.f7#" under "1.f7#"), as the book does for a mate in one. */}
            {ex.explain && (ex.place || ex.explain.replace(/[\s.!?]+/g, "") !== solution.text.replace(/[\s.!?]+/g, "")) && (
              <p className="mt-3 max-w-[60ch] text-body">
                <LinkedText text={ex.explain} moves={ex.explainMoves} active={shownMove} onMove={setShownMove} />
              </p>
            )}
            <div className="mt-4 flex flex-wrap gap-2">
              {view.next !== null ? (
                <Button ref={nextRef} variant="primary" onClick={() => void load(view.next!)} icon={<ArrowRight aria-hidden className="size-4" />}>
                  Next exercise
                </Button>
              ) : (
                <ButtonLink href={`/learn/my-courses/${courseId}`} variant="primary">
                  Back to the course
                </ButtonLink>
              )}
              <Button variant="quiet" onClick={() => void load(ex.n)} icon={<RotateCcw aria-hidden className="size-4" />}>
                Again
              </Button>
              <ButtonLink href={`/analysis?fen=${encodeURIComponent(placed?.fen ?? ex.fen)}`} variant="quiet">
                Analyze
              </ButtonLink>
            </div>
          </>
        )}
      </TaskCard>
    </Workspace>
  );
}

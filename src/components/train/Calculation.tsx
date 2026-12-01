"use client";

import { RunMove } from "@/components/board/RunMove";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Board } from "@/components/board/Board";
import { Button } from "@/components/ui/Button";
import { ProgressDots } from "@/components/ui/Progress";
import { DrillFrame, DrillPage, PromptCard } from "./DrillFrame";
import { moveNumberLabel } from "@/lib/chess/analysis";
import { uciSquares } from "@/lib/chess/position";
import { playSound } from "@/lib/sound";
import { type CalcLine, type CalcQuestion, questionFor } from "@/lib/training/calc";

type Line = CalcLine & { error?: string };
type Question = CalcQuestion;

const ROUND = 10;

const fetchLine = (n: number): Promise<Line> =>
  fetch(`/api/habits?calc=${n}`)
    .then((x) => x.json() as Promise<Line>)
    .catch(() => ({ fen: "", ucis: [], sans: [], endFen: "", error: "Couldn't load a line." }));

/**
 * Follow the line in your head (PLAN-3 phase 30): a position, a few moves as
 * text, and a question about where things stand after them, without moving
 * the pieces. Lines come from puzzle solutions; two right in a row makes the
 * next line a move longer, a miss makes it shorter.
 */
const TITLE = "Calculation";
const META = "Read the moves, picture the board, answer without moving the pieces.";

export function Calculation() {
  const [plies, setPlies] = useState(2);
  const [inRow, setInRow] = useState(0);
  const [line, setLine] = useState<Line | null>(null);
  const [q, setQ] = useState<Question | null>(null);
  const [answered, setAnswered] = useState<{ ok: boolean; picked: string } | null>(null);
  const [peek, setPeek] = useState(false);
  const [stats, setStats] = useState({ asked: 0, right: 0, longest: 0 });
  /** Each answer of the round, right or wrong, for the dots. */
  const [results, setResults] = useState<boolean[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [finished, setFinished] = useState(false);
  const [loadingNext, setLoadingNext] = useState(false);

  const apply = useCallback((r: Line) => {
    setLoadingNext(false);
    if (r.error) return setError(r.error);
    setLine(r);
    setQ(questionFor(r));
  }, []);
  const load = (n: number) => {
    // Keep the 2-column DrillFrame mounted and gently dimmed while the next question arrives (zero layout jump).
    setLoadingNext(true);
    setAnswered(null);
    setPeek(false);
    void fetchLine(n).then(apply);
  };

  useEffect(() => {
    let live = true;
    void fetchLine(2).then((r) => live && apply(r));
    return () => {
      live = false;
    };
  }, [apply]);

  const answer = (picked: string) => {
    if (!q || answered || !line) return;
    const ok = q.kind === "where" ? picked === q.to : q.kind === "attacked" ? picked === (q.answer ? "yes" : "no") : picked === q.answer;
    playSound(ok ? "correct" : "wrong");
    setAnswered({ ok, picked });
    const s = { asked: stats.asked + 1, right: stats.right + (ok ? 1 : 0), longest: ok ? Math.max(stats.longest, line.ucis.length) : stats.longest };
    setStats(s);
    setResults((r) => [...r, ok]);
    if (ok) {
      const row = inRow + 1;
      setInRow(row >= 2 ? 0 : row);
      if (row >= 2) setPlies((p) => Math.min(8, p + 1));
    } else {
      setInRow(0);
      setPlies((p) => Math.max(2, p - 1));
    }
    if (s.asked >= ROUND) {
      setFinished(true);
      void fetch("/api/habits", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "drill", kind: "calculation", ...s }) }).catch(() => {});
    }
  };

  if (error)
    return (
      <DrillPage title={TITLE} meta={META}>
        <p className="text-body text-ink-soft">{error}</p>
      </DrillPage>
    );
  if (!line || !q)
    return (
      <DrillPage title={TITLE} meta={META}>
        <div className="skeleton h-96 w-full max-w-[560px]" />
      </DrillPage>
    );

  const startPly = (Number(line.fen.split(" ")[5] ?? 1) - 1) * 2 + (line.fen.split(" ")[1] === "b" ? 1 : 0);
  const text = line.sans.map((s, i) => {
    const n = i === 0 || (startPly + i) % 2 === 0 ? moveNumberLabel(startPly + i) : "";
    return (
      <RunMove key={i} label={n} san={s} />
    );
  });
  const showEnd = peek || !!answered;

  const choices = (list: readonly (readonly [string, string])[]) =>
    list.map(([k, label]) => (
      <Button key={k} variant={answered?.picked === k ? "primary" : "secondary"} disabled={!!answered || peek} onClick={() => answer(k)}>
        {label}
      </Button>
    ));

  return (
    <DrillFrame
      title={TITLE}
      meta={META}
      count={<ProgressDots done={results.length} total={ROUND} results={results} current={results.length} label={`Question ${Math.min(stats.asked + (answered ? 0 : 1), ROUND)} of ${ROUND}, ${stats.right} right so far`} />}
      board={
        <Board
          fen={showEnd ? line.endFen : line.fen}
          orientation={line.fen.split(" ")[1] === "w" ? "white" : "black"}
          lastMove={showEnd && line.ucis.length > 0 ? uciSquares(line.ucis[line.ucis.length - 1]) : undefined}
          resetToken={showEnd ? 1 : 0}
          onSquareClick={q.kind === "where" && !answered && !peek && !loadingNext ? answer : undefined}
          className={loadingNext ? "opacity-65 transition-opacity" : "transition-opacity"}
          marks={
            !answered
              ? undefined
              : q.kind === "where"
                ? [
                    { square: q.to, tone: "good" },
                    ...(!answered.ok && /^[a-h][1-8]$/.test(answered.picked) ? [{ square: answered.picked, tone: "bad" as const }] : []),
                  ]
                : q.kind === "attacked"
                  ? [{ square: q.now, tone: "focus" }, ...q.by.map((square) => ({ square, tone: "bad" as const }))]
                  : undefined
          }
          label={showEnd ? "The position after the line." : "The position before the line. Don't move the pieces."}
        />
      }
    >
      <PromptCard
        tone={answered ? (answered.ok ? "good" : "bad") : undefined}
        title={q.kind === "where" ? `Where is the ${q.piece} from ${q.from} now?` : q.kind === "attacked" ? `At the end, is the ${q.piece} from ${q.from} attacked?` : "After the last move: check, checkmate, or neither?"}
        actions={
          <>
            {q.kind === "attacked" &&
              choices([
                ["yes", "Yes, attacked"],
                ["no", "No"],
              ])}
            {q.kind === "status" &&
              choices([
                ["check", "Check"],
                ["mate", "Checkmate"],
                ["neither", "Neither"],
              ])}
            {!answered && !peek && (
              <Button variant="quiet" onClick={() => setPeek(true)} title="Counts as a miss">
                Show me the end
              </Button>
            )}
            {peek && !answered && (
              <Button variant="secondary" onClick={() => answer("")}>
                Next
              </Button>
            )}
            {answered && !finished && (
              <Button variant="primary" onClick={() => load(plies)}>
                Next line{plies !== line.ucis.length ? ` (${plies} moves)` : ""}
              </Button>
            )}
          </>
        }
      >
        <p className="text-small text-ink-soft">Follow these moves in your head, without moving anything:</p>
        <p className="chess-mono mt-1 text-lead leading-relaxed">{text}</p>
        {!answered && q.kind === "where" && <p className="mt-2 text-small text-ink-soft">Select its square on the board.</p>}
        {!answered && q.kind === "attacked" && <p className="mt-2 text-small text-ink-soft">Attacked means an enemy piece could take it, defended or not.</p>}
        {answered && (
          <p className="mt-2">
            <span className="font-semibold">{answered.ok ? "Right." : q.kind === "where" ? `It's on ${q.to}.` : q.kind === "attacked" ? (q.answer ? "It is attacked." : "It isn't attacked.") : `It's ${q.answer === "mate" ? "checkmate" : q.answer === "check" ? "check" : "neither"}.`}</span>{" "}
            {q.kind === "attacked" ? (q.answer ? `It stands on ${q.now}, attacked from ${q.by.join(" and ")}. ` : `It stands on ${q.now} and nothing attacks it. `) : ""}
            <span className="text-ink-soft">The board shows the end of the line.</span>
          </p>
        )}
      </PromptCard>
      <p className="mt-3 text-small text-ink-soft">
        A line of {line.ucis.length} moves.
      </p>
      {finished && (
        <div className="mt-6">
          <PromptCard
            title={`${stats.right} of ${ROUND} right`}
            actions={
              <>
                <Button
                  variant="primary"
                  onClick={() => {
                    setStats({ asked: 0, right: 0, longest: 0 });
                    setResults([]);
                    setFinished(false);
                    load(plies);
                  }}
                >
                  Another ten
                </Button>
                <Link href="/games/habits" className="inline-flex h-10 items-center px-3 text-small font-semibold text-brass-text hover:underline">
                  Your habits
                </Link>
              </>
            }
          >
            <p className="text-ink-soft">Longest line you followed: {stats.longest} moves.</p>
          </PromptCard>
        </div>
      )}
    </DrillFrame>
  );
}

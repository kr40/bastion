"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { DrillFrame, PromptCard } from "./DrillFrame";
import { FIELD_LABEL } from "@/components/ui/Text";

type Mode = "find" | "name";
type Side = "white" | "black";
const FILES = "abcdefgh";
const ROUND_MS = 30_000;

const randomSquare = (not?: string) => {
  for (;;) {
    const s = `${FILES[Math.floor(Math.random() * 8)]}${1 + Math.floor(Math.random() * 8)}`;
    if (s !== not) return s;
  }
};

/**
 * Board vision (PLAN-3 phase 30): a coordinates drill. Find the named square,
 * or name the highlighted one, from either side, as many as you can in 30
 * seconds. The board has no labels, on purpose.
 */
export function BoardVision({ bests: initialBests }: { bests: Partial<Record<`${Mode}-${Side}`, number>> }) {
  const [mode, setMode] = useState<Mode>("find");
  const [side, setSide] = useState<Side>("white");
  const [bests, setBests] = useState(initialBests);
  const [running, setRunning] = useState(false);
  const [target, setTarget] = useState("e4");
  const [score, setScore] = useState(0);
  const [misses, setMisses] = useState(0);
  const [flash, setFlash] = useState<{ square: string; ok: boolean } | null>(null);
  /** The square pressed last, when it was the wrong one: named beside the question until the next answer. */
  const [wrong, setWrong] = useState<string | null>(null);
  const flashTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [left, setLeft] = useState(ROUND_MS);
  /** The round just finished: shown as a summary until "Play again" or "Change settings". */
  const [result, setResult] = useState<{ score: number; misses: number; record: boolean; before: number } | null>(null);
  const missRef = useRef(0);
  const [typed, setTyped] = useState("");
  const endsAt = useRef(0);
  const scoreRef = useRef(0);
  const input = useRef<HTMLInputElement>(null);

  const finish = useCallback(() => {
    const final = scoreRef.current;
    const key = `${mode}-${side}` as const;
    const before = bests[key] ?? 0;
    const record = final > before;
    // The summary and the new best are on the screen the moment the clock stops; saving follows and
    // nothing waits for it. (Before, the screen fell back to the settings with the old best until the
    // save had answered.)
    setRunning(false);
    setResult({ score: final, misses: missRef.current, record, before });
    if (record) setBests((b) => ({ ...b, [key]: final }));
    void fetch("/api/habits", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "drill", kind: "coords", mode: key, score: final }) }).catch(() => null);
  }, [mode, side, bests]);

  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => {
      const l = Math.max(0, endsAt.current - Date.now());
      setLeft(l);
      if (l === 0) {
        clearInterval(t);
        finish();
      }
    }, 100);
    return () => clearInterval(t);
  }, [running, finish]);

  const start = () => {
    scoreRef.current = 0;
    missRef.current = 0;
    setScore(0);
    setMisses(0);
    setResult(null);
    setWrong(null);
    setTyped("");
    setTarget(randomSquare());
    endsAt.current = Date.now() + ROUND_MS;
    setLeft(ROUND_MS);
    setRunning(true);
    if (mode === "name") setTimeout(() => input.current?.focus(), 0);
  };

  const answer = (square: string) => {
    if (!running) return;
    const ok = square === target;
    setFlash({ square: mode === "find" ? square : target, ok });
    if (flashTimer.current) clearTimeout(flashTimer.current);
    // A wrong press stays marked for most of a second: a third of one was easy to miss.
    flashTimer.current = setTimeout(() => setFlash(null), ok ? 350 : 900);
    if (ok) {
      scoreRef.current += 1;
      setScore(scoreRef.current);
      setWrong(null);
      setTarget(randomSquare(target));
    } else {
      missRef.current += 1;
      setMisses(missRef.current);
      setWrong(/^[a-h][1-8]$/.test(square) ? square : "");
    }
  };

  const ranks = side === "white" ? [8, 7, 6, 5, 4, 3, 2, 1] : [1, 2, 3, 4, 5, 6, 7, 8];
  const files = side === "white" ? [...FILES] : [...FILES].reverse();
  const key = `${mode}-${side}` as const;

  const board = (
    <div className="board-frame w-full p-[2.6%]">
      <div role="group" aria-label={running ? (mode === "find" ? `Click ${target}` : "Name the highlighted square") : "Board without coordinates"} className="grid aspect-square w-full grid-cols-8 overflow-hidden">
        {ranks.flatMap((r) =>
          files.map((f) => {
            const sq = `${f}${r}`;
            const dark = (FILES.indexOf(f) + r) % 2 === 1;
            const highlighted = running && mode === "name" && sq === target;
            const fl = flash?.square === sq ? (flash.ok ? "good" : "bad") : null;
            return (
              <button
                key={sq}
                type="button"
                tabIndex={running && mode === "find" ? 0 : -1}
                // Named by where it is on the screen, not by its name, which is the answer.
                aria-label={`Row ${ranks.indexOf(r) + 1}, column ${files.indexOf(f) + 1}`}
                onClick={() => mode === "find" && answer(sq)}
                className={`relative ${dark ? "bg-[var(--square-dark)]" : "bg-[var(--square-light)]"}`}
              >
                {(highlighted || fl) && (
                  <span aria-hidden className={`absolute inset-[18%] rounded-full ${fl === "good" ? "bg-good" : fl === "bad" ? "bg-blunder" : "bg-brass"} opacity-80`} />
                )}
              </button>
            );
          }),
        )}
      </div>
    </div>
  );

  return (
    <DrillFrame title="Board vision" meta="Know every square by name, from both sides of the board." count={`${running ? Math.ceil(left / 1000) : ROUND_MS / 1000} s`} board={board}>
      {!running && result ? (
        // The round is over: what you scored, how accurate you were, and whether it is a new best.
        <PromptCard
          eyebrow="Time's up"
          title={`${result.score} right, ${result.misses} wrong`}
          tone={result.record ? "good" : undefined}
          actions={
            <>
              <Button variant="primary" onClick={start}>
                Play again
              </Button>
              <Button variant="secondary" onClick={() => setResult(null)}>
                Change settings
              </Button>
            </>
          }
        >
          <div role="status">
            {result.record && <p className="mb-2 inline-flex rounded-full bg-good-wash px-2.5 py-0.5 text-small font-semibold text-good">New personal best</p>}
            <dl className="grid max-w-xs grid-cols-3 gap-x-4">
              {(
                [
                  ["Right", String(result.score)],
                  ["Accuracy", result.score + result.misses === 0 ? "0%" : `${Math.round((100 * result.score) / (result.score + result.misses))}%`],
                  ["Your best", String(bests[key] ?? 0)],
                ] as const
              ).map(([label, value]) => (
                <div key={label}>
                  <dt className="text-caption text-ink-soft">{label}</dt>
                  <dd className="tabular font-display text-h3">{value}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-2 text-small text-ink-soft">
              {mode === "find" ? "Find the square" : "Name the square"}, from {side === "white" ? "White" : "Black"}&apos;s side.
              {result.record ? ` The best before was ${result.before}.` : result.score === bests[key] && result.score > 0 ? " That equals your best." : ""}
            </p>
          </div>
        </PromptCard>
      ) : !running ? (
        <PromptCard
          title="As many as you can in 30 seconds"
          actions={
            <Button variant="primary" onClick={start}>
              Start
            </Button>
          }
        >
          <>
            <fieldset>
              <legend className={FIELD_LABEL}>Drill</legend>
              <div className="mt-1.5 inline-flex rounded-control border border-line bg-surface-sunk p-0.5" role="radiogroup">
                {(
                  [
                    ["find", "Find the square"],
                    ["name", "Name the square"],
                  ] as const
                ).map(([k, label]) => (
                  <button key={k} type="button" role="radio" aria-checked={mode === k} onClick={() => setMode(k)} className={`inline-flex h-9 items-center whitespace-nowrap rounded-[5px] px-3 text-small font-semibold transition-colors ${mode === k ? "border border-line-strong/80 bg-surface text-ink shadow-[var(--shadow-xs)]" : "border border-transparent text-ink-soft hover:text-ink"}`}>
                    {label}
                  </button>
                ))}
              </div>
            </fieldset>
            <fieldset className="mt-4">
              <legend className={FIELD_LABEL}>From</legend>
              <div className="mt-1.5 inline-flex rounded-control border border-line bg-surface-sunk p-0.5" role="radiogroup">
                {(["white", "black"] as const).map((k) => (
                  <button key={k} type="button" role="radio" aria-checked={side === k} onClick={() => setSide(k)} className={`inline-flex h-9 items-center whitespace-nowrap rounded-[5px] px-3 text-small font-semibold transition-colors ${side === k ? "border border-line-strong/80 bg-surface text-ink shadow-[var(--shadow-xs)]" : "border border-transparent text-ink-soft hover:text-ink"}`}>
                    {k === "white" ? "White's side" : "Black's side"}
                  </button>
                ))}
              </div>
            </fieldset>
            <p className="mt-4 text-ink-soft" role="status">
              Your best here: <span className="tabular font-semibold text-ink">{bests[key] ?? 0}</span>
            </p>
          </>
        </PromptCard>
      ) : (
        <PromptCard eyebrow={`From ${side === "white" ? "White" : "Black"}'s side`} title={mode === "find" ? "Select this square" : "Which square is marked?"}>
          <div aria-live="polite">
            {mode === "find" ? (
              <p className="mt-1 font-display text-[3.5rem] leading-none">{target}</p>
            ) : (
              <form
                className="mt-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  answer(typed.trim().toLowerCase());
                  setTyped("");
                }}
              >
                <label htmlFor="bv-name" className="sr-only">
                  Which square is marked?
                </label>
                <input
                  id="bv-name"
                  ref={input}
                  value={typed}
                  onChange={(e) => setTyped(e.target.value)}
                  maxLength={2}
                  autoComplete="off"
                  spellCheck={false}
                  placeholder="e.g. e4"
                  className="mt-1.5 h-12 w-32 rounded-control border border-line-strong bg-paper px-3 font-display text-h3 outline-none focus:border-brass"
                />
                <p className="mt-1 text-caption text-ink-soft">Type it and press Enter.</p>
              </form>
            )}
            <p className="tabular mt-3 text-small text-ink-soft">
              {score} right
              {misses > 0 && `, ${misses} wrong`}
            </p>
            {wrong !== null && <p className="mt-1 text-small font-semibold text-blunder">{wrong ? `That was ${wrong}.` : "Not that one."}</p>}
          </div>
        </PromptCard>
      )}
    </DrillFrame>
  );
}

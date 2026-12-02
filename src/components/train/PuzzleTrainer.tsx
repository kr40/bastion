"use client";

import { ShareBar } from "@/components/ui/Progress";
import { Lightbulb, RotateCcw } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Board } from "@/components/board/Board";
import { BoardControls, useBrowse } from "@/components/board/BoardControls";
import { useBoardKeys } from "@/components/workspace/useBoardKeys";
import { MoveText } from "@/components/board/MoveText";
import { BackLink } from "@/components/ui/BackLink";
import { Button, ButtonLink } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { gameEnd, playUci, sideToMove, uciSquares, uciToSan } from "@/lib/chess/position";
import type { SquareMark } from "@/lib/chess/types";
import { BASICS_ITEMS } from "@/data/basics";
import { tacticLesson } from "@/data/tactics";
import { takeaway, themeBlurb, themeLabel } from "@/lib/training/takeaway";
import { PuzzleModes, PuzzleWaiting } from "./PuzzleModes";
import { PUZZLE_SECTIONS } from "@/lib/training/sections";
import THEMES from "@/lib/training/themes.json";
import type { AttemptResult, LookAlikes, Puzzle, PuzzleBests, PuzzleOpening, PuzzleStats } from "@/server/puzzles";
import { useCoachScreen } from "@/lib/coach/screen";
import { usePref } from "@/lib/prefs";
import { playSound } from "@/lib/sound";
import { Workspace } from "@/components/workspace/Workspace";
import { PromptCard } from "@/components/train/DrillFrame";
import { Num } from "@/components/ui/Text";

type Status = "intro" | "solving" | "wrong" | "solved" | "showing" | "shown";

async function fetchPuzzle(theme: string | null, opening: string | null, endless: boolean): Promise<Puzzle | { error: string }> {
  const res = await fetch(`/api/puzzles${endless ? "?endless=1" : opening ? `?opening=${encodeURIComponent(opening)}` : theme ? `?theme=${theme}` : ""}`);
  return (await res.json()) as Puzzle | { error: string };
}

type Stats = PuzzleStats & { bests?: PuzzleBests; reviews?: { due: number; total: number } };

async function fetchStats(): Promise<Stats> {
  return (await (await fetch("/api/puzzles?stats=1", { cache: "no-store" })).json()) as Stats;
}

/** "Best streak 12, best in 3 minutes 18": shown once there's something to show. */
function bestsLine(b?: PuzzleBests): string {
  if (!b) return "";
  const parts = [b.streak ? `best streak ${b.streak}` : "", b.timed["3"] ? `best in 3 minutes ${b.timed["3"]}` : "", b.timed["5"] ? `best in 5 minutes ${b.timed["5"]}` : ""].filter(Boolean);
  return parts.length ? `; ${parts.join(", ")}` : "";
}

/** The list of themes is in the sections of the Themes page, in the same order. */
const themesIn = (keys: string[]) => keys.flatMap((k) => THEMES.filter((t) => t.key === k));

export function PuzzleTrainer({
  theme,
  like = null,
  opening = null,
  openings = [],
  endless = false,
}: {
  theme: string | null;
  like?: string | null;
  /** Only puzzles that came out of this opening. */
  opening?: PuzzleOpening | null;
  /** The openings you play, for the list beside the themes. */
  openings?: PuzzleOpening[];
  /** Any puzzle of the whole collection, near your rating, one after another. */
  endless?: boolean;
}) {
  const router = useRouter();
  const openingTag = opening?.tag ?? null;
  /** The lesson for this theme: a named mate's is in the basics track, the rest are tactic lessons. */
  const mateLesson = theme ? BASICS_ITEMS.find((i) => i.kind === "mate" && i.theme === theme) : undefined;
  const lessonHref = mateLesson ? `/train/basics/${mateLesson.id}` : theme && tacticLesson(theme) ? `/train/tactics/${theme}` : null;
  const [puzzle, setPuzzle] = useState<Puzzle | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [stats, setStats] = useState<Stats | null>(null);
  /** "Five like this": a fixed set from one of your mistakes, played in order. */
  const [set, setSet] = useState<LookAlikes | null>(null);
  const [setIndex, setSetIndex] = useState(0);
  const [ply, setPly] = useState(0);
  const [status, setStatus] = useState<Status>("intro");
  const [usedHint, setUsedHint] = useState(false);
  const [result, setResult] = useState<AttemptResult | null>(null);
  const [wrongMove, setWrongMove] = useState<string | null>(null);
  const [retried, setRetried] = useState(false);
  const [resetToken, setResetToken] = useState(0);
  const rated = useRef(false);
  const started = useRef(0);
  /** The rating of the last answer, still on its way to the server: the next puzzle is chosen after it. */
  const rating = useRef<Promise<void>>(Promise.resolve());
  const [nextAtOnce, setNextAtOnce] = usePref("puzzleNext");
  /** What the last answer did to your rating: it stays beside the rating when the next puzzle has already come. */
  const [change, setChange] = useState(0);
  const [loadingNext, setLoadingNext] = useState(false);
  const loadSeq = useRef(0);
  const [altEnd, setAltEnd] = useState<{ fen: string; uci: string } | null>(null);

  const begin = useCallback((p: Puzzle | { error: string }) => {
    setLoadingNext(false);
    if ("error" in p) {
      setError(p.error);
      setPuzzle(null);
      return;
    }
    setError(null);
    setPuzzle(p);
    setPly(0);
    setStatus("intro");
    setUsedHint(false);
    setResult(null);
    setWrongMove(null);
    setRetried(false);
    setAltEnd(null);
    rated.current = false;
  }, []);

  const loadNext = useCallback(() => {
    if (set) {
      const i = setIndex + 1;
      setSetIndex(i);
      if (i < set.puzzles.length) begin(set.puzzles[i]);
      else setPuzzle(null);
      return;
    }
    const seq = ++loadSeq.current;
    // Keep the previous board softly dimmed while the next puzzle loads instead of flashing an empty 2-king board.
    setLoadingNext(true);
    fetchPuzzle(theme, openingTag, endless).then(
      (p) => seq === loadSeq.current && begin(p),
      () => {
        if (seq !== loadSeq.current) return;
        setLoadingNext(false);
        setError("Couldn't reach the app's server.");
      },
    );
    fetchStats().then(setStats, () => {});
  }, [theme, openingTag, endless, begin, set, setIndex]);

  useEffect(() => {
    let live = true;
    if (like) {
      fetch(`/api/puzzles?like=${encodeURIComponent(like)}`)
        .then((r) => r.json() as Promise<LookAlikes | { error: string }>)
        .then((r) => {
          if (!live) return;
          if ("error" in r || r.puzzles.length === 0) return begin({ error: "error" in r ? r.error : "No puzzles match that mistake." });
          setSet(r);
          begin(r.puzzles[0]);
        }, () => live && setError("Couldn't reach the app's server."));
    } else
      fetchPuzzle(theme, openingTag, endless).then(
        (p) => live && begin(p),
        () => live && setError("Couldn't reach the app's server."),
      );
    fetchStats().then((s) => live && setStats(s), () => {});
    return () => {
      live = false;
    };
  }, [theme, openingTag, endless, begin, like]);

  // Positions after each move of the puzzle line.
  const fens = useMemo(() => {
    if (!puzzle) return [];
    const out = [puzzle.fen];
    for (const m of puzzle.moves) {
      const next = playUci(out.at(-1)!, m);
      if (!next) break;
      out.push(next);
    }
    return out;
  }, [puzzle]);

  const you = puzzle ? (sideToMove(puzzle.fen) === "white" ? "black" : "white") : "white";
  // Step back through the moves played so far, or the whole line once it's finished. A wrong move
  // finishes nothing: the board stays on the position you were asked about, and the rest of the line
  // stays out of sight until you solve it or ask for it.
  const finished = status === "solved" || status === "shown";
  const nav = useBrowse(puzzle ? (finished ? fens.length : Math.min(ply, fens.length - 1) + 1) : 1, puzzle?.id ?? "");
  const [orientation, setOrientation] = useState<"white" | "black" | null>(null);
  useBoardKeys({ prev: nav.prev, next: nav.next, first: nav.first, last: nav.last, flip: () => setOrientation((o) => ((o ?? you) === "white" ? "black" : "white")) });
  useCoachScreen(
    puzzle && fens.length
      ? {
          screen: "Puzzle",
          fen: fens[Math.min(ply, fens.length - 1)],
          orientation: you,
          note:
            status === "solving" || status === "intro"
              ? "They're solving this puzzle. Give a hint, not the solution, unless they ask for it."
              : "They've finished this puzzle and may ask why the solution works.",
        }
      : null,
  );

  // The opponent's first move plays itself, then it's your turn.
  useEffect(() => {
    if (!puzzle || status !== "intro") return;
    const t = setTimeout(() => {
      setPly(1);
      setStatus("solving");
      started.current = performance.now();
    }, 700);
    return () => clearTimeout(t);
  }, [puzzle, status]);

  // Replies inside the solution, and stepping through it when shown.
  useEffect(() => {
    if (!puzzle) return;
    const theirTurn = ply % 2 === 0 && ply < puzzle.moves.length;
    if ((status === "solving" && theirTurn) || (status === "showing" && ply < puzzle.moves.length)) {
      const t = setTimeout(() => setPly((p) => p + 1), status === "showing" ? 800 : 450);
      return () => clearTimeout(t);
    }
    if (status === "showing" && ply >= puzzle.moves.length) {
      const t = setTimeout(() => setStatus("shown"), 0);
      return () => clearTimeout(t);
    }
  }, [puzzle, ply, status]);

  const rate = useCallback(
    async (solved: boolean) => {
      if (!puzzle || rated.current) return;
      rated.current = true;
      try {
        const res = await fetch("/api/puzzles", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ id: puzzle.id, solved, usedHint, tookMs: performance.now() - started.current }),
        });
        if (res.ok) {
          const r = (await res.json()) as AttemptResult;
          setResult(r);
          setChange(Math.round(r.after) - Math.round(r.before));
          // The header shows the new rating and daily first-try tally at once, not after the next fetch.
          setStats((s) => (s ? { ...s, rating: Math.round(r.after), provisional: r.provisional, today: r.today ?? s.today } : s));
        }
        await fetchStats().then(setStats, () => {});
      } catch {
        // The puzzle still works without a rating update.
      }
    },
    [puzzle, usedHint],
  );

  const onMove = (uci: string) => {
    if (!puzzle || status !== "solving") return;
    const fen = fens[ply];
    const expected = puzzle.moves[ply];
    const after = playUci(fen, uci);
    const last = ply === puzzle.moves.length - 1;
    // Any mate on the final move counts, as on Lichess.
    const ok = uciToSan(fen, uci) === uciToSan(fen, expected) || (last && after !== null && gameEnd(after)?.kind === "checkmate");
    if (ok) {
      if (last) {
        if (after && uci !== expected) setAltEnd({ fen: after, uci });
        setPly(ply + 1);
        setStatus("solved");
        playSound("correct");
        rating.current = rate(true);
      } else {
        setPly(ply + 1);
      }
    } else {
      playSound("wrong");
      setWrongMove(uciToSan(fen, uci));
      setStatus("wrong");
      setResetToken((r) => r + 1);
      void rate(false);
    }
  };

  // "Next puzzle at once": a solved puzzle shows its result for a moment, then the next one comes.
  useEffect(() => {
    if (!nextAtOnce || status !== "solved") return;
    let active = true;
    const t = setTimeout(() => void rating.current.then(() => active && loadNext()), 900);
    return () => {
      active = false;
      clearTimeout(t);
    };
  }, [nextAtOnce, status, loadNext]);

  if (error) {
    return (
      <Frame stats={stats} theme={theme} opening={opening?.label}>
        <div className="mt-8">
          <EmptyState
            title={error.includes("import") ? "No puzzles yet" : "Nothing to show here"}
            body={error.includes("import") ? "The puzzle collection hasn't been imported yet. Import it from Settings -> Updates or run npm run puzzles:import." : error}
          />
        </div>
      </Frame>
    );
  }
  if (!puzzle && set && setIndex >= set.puzzles.length) {
    return (
      <Frame stats={stats} theme={theme} opening={opening?.label}>
        <div className="mt-8">
          <EmptyState
            title="That's all five"
            body={`Five puzzles of ${set.shape}, the same pattern as the mistake in your game. The ones you missed come back in the next few days.`}
            action={
              <ButtonLink href="/train/puzzles?mode=mix" variant="primary">
                Back to the mix
              </ButtonLink>
            }
          />
        </div>
      </Frame>
    );
  }
  // The screen itself, without pieces yet: the row of ways to solve and the title stay where they are.
  if (!puzzle) return <PuzzleWaiting current={endless ? "endless" : theme || opening || like ? null : "mix"} title={endless ? "Endless puzzles" : opening ? `Puzzles from the ${opening.label}` : theme ? themeLabel(theme) : "Puzzles"} />;

  const shownPly = nav.index;
  const onAltEnd = altEnd && shownPly === puzzle.moves.length;
  const fen = onAltEnd ? altEnd.fen : fens[shownPly];
  const lastMove = onAltEnd ? uciSquares(altEnd.uci) : shownPly > 0 ? uciSquares(puzzle.moves[shownPly - 1]) : undefined;
  const marks: SquareMark[] = usedHint && status === "solving" && ply < puzzle.moves.length ? [{ square: puzzle.moves[ply].slice(0, 2), tone: "focus" }] : [];
  const done = status === "solved" || status === "shown";
  const lesson = takeaway(puzzle.fen, puzzle.moves, puzzle.themes);
  const delta = result ? result.after - result.before : null;

  return (
    <Workspace
      back={{ href: "/train/puzzles/themes", label: "Puzzle themes" }}
      // The ways to solve: the same row, in the same place, on every solving screen.
      eyebrow={<PuzzleModes current={endless ? "endless" : set || theme || opening ? null : "mix"} />}
      title={set ? `Five like this: ${set.shape}` : endless ? "Endless puzzles" : opening ? `Puzzles from the ${opening.label}` : theme ? themeLabel(theme) : "Puzzles"}
      meta={
        <>
          {endless && (
            <span className="mb-1 block max-w-[60ch] text-ink">
              Any puzzle of the {stats && <Num>{stats.available.toLocaleString("en-US")}</Num>} in the app, whatever its theme, close to your rating. Your rating moves with every answer, and the puzzles follow it.
            </span>
          )}
          {/* What the chosen theme is, in a line: a named mate means nothing until you've been told its shape. */}
          {!set && (theme || opening) && (
            <span className="mb-1 block max-w-[60ch] text-ink">
              {opening ? `Positions that came out of the ${opening.label}, so these are the tactics your own games reach.` : themeBlurb(theme ?? "")}
              {lessonHref && (
                <>
                  {" "}
                  <Link href={lessonHref} className="font-semibold text-brass-text underline-offset-2 hover:underline">
                    See the lesson first
                  </Link>
                </>
              )}
            </span>
          )}
          {stats && (
            <span className="tabular">
              {set ? `${setIndex + 1} of ${set.puzzles.length}. ` : ""}
              Rating <span className="font-semibold text-ink">{stats.rating}</span>
              {change !== 0 && (
                <span className={`ml-1 font-semibold ${change > 0 ? "text-good" : "text-blunder"}`} title="What your last answer did to your rating">
                  {change > 0 ? "+" : ""}
                  {change}
                </span>
              )}
              {stats.provisional ? " (settling)" : ""}
              {bestsLine(stats.bests)}
            </span>
          )}
          {stats && stats.today.played > 0 && (
            <span className="flex items-center gap-2">
              <span title="Puzzles solved at the first try today, out of those you tried. A puzzle solved on a second try, or with the answer shown, counts as tried.">First try today</span>
              <ShareBar part={stats.today.solved} whole={stats.today.played} count tone="good" label={`${stats.today.solved} of ${stats.today.played} puzzles solved at the first try today`} className="w-28" />
            </span>
          )}
        </>
      }
      actions={
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        {/* After a solve the next puzzle comes by itself. Kept on this device, the same in every kind of puzzle. */}
        <label className="flex cursor-pointer items-center gap-1.5 text-small" title="After you solve a puzzle, the next one comes straight away, without a click. A puzzle you miss waits for you.">
          <input type="checkbox" checked={nextAtOnce} onChange={(e) => setNextAtOnce(e.target.checked)} className="size-4 accent-[var(--brass)]" />
          Next puzzle at once
        </label>
        {/* Which puzzles: a theme, or an opening. Endless has none to choose: it is all of them. */}
        {!endless && (
        <label className="text-small">
          <span className="sr-only">Puzzles to show</span>
          <select
            id="puzzle-theme"
            value={opening ? `opening:${opening.tag}` : (theme ?? "")}
            onChange={(e) => {
              const v = e.target.value;
              router.push(
                v === "themes"
                  ? "/train/puzzles/themes"
                  : v === "openings"
                    ? "/train/puzzles/openings"
                    : v.startsWith("opening:")
                      ? `/train/puzzles?opening=${encodeURIComponent(v.slice(8))}`
                      : v
                        ? `/train/puzzles?theme=${v}`
                        : "/train/puzzles?mode=mix",
              );
            }}
            className="h-9 max-w-[14rem] rounded-control border border-line-strong bg-paper px-2 text-small outline-none focus:border-brass"
          >
            <option value="">Mix: your weak themes</option>
            <option value="themes">Every theme, as a list…</option>
            {PUZZLE_SECTIONS.map((g) => (
              <optgroup key={g.id} label={g.label}>
                {themesIn(g.keys).map((t) => (
                  <option key={t.key} value={t.key}>
                    {t.label}
                  </option>
                ))}
              </optgroup>
            ))}
            <optgroup label="From an opening">
              {/* The opening on the board now, when it is not one of yours (it was chosen on the Openings page). */}
              {opening && !openings.some((o) => o.tag === opening.tag) && <option value={`opening:${opening.tag}`}>{opening.label}</option>}
              {openings.map((o) => (
                <option key={o.tag} value={`opening:${o.tag}`}>
                  {o.label}
                </option>
              ))}
              <option value="openings">Every opening, as a list…</option>
            </optgroup>
          </select>
        </label>
        )}
        </div>
      }
      live
      underBoard={
        <BoardControls fen={fen} orientation={orientation ?? you} onFlip={() => setOrientation((o) => ((o ?? you) === "white" ? "black" : "white"))} nav={nav} backToLive={!nav.live && !finished ? nav.last : undefined} />
      }
      board={
        <Board
          fen={fen}
          orientation={orientation ?? you}
          lastMove={lastMove}
          marks={nav.live ? marks : []}
          interactive={!loadingNext && nav.live && status === "solving" && ply % 2 === 1}
          onWheelStep={(d) => (d < 0 ? nav.prev() : nav.next())}
          onMove={onMove}
          resetToken={resetToken}
          className={loadingNext ? "opacity-65 transition-opacity" : "transition-opacity"}
          label={`Puzzle. ${you === "white" ? "White" : "Black"} to play.`}
        />
      }
    >
          {(status === "intro" || status === "solving") && (
            <PromptCard title={`Find the best move for ${you === "white" ? "White" : "Black"}`}>
              {puzzle.review && (
                <p className="mb-1 text-small font-semibold text-brass-text">
                  Back again: you missed this one on {new Date(puzzle.review.missedAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}.
                  {puzzle.review.streak === 1 ? " Solve it once more and it's done." : " Solve it twice in a row and it's done."}
                </p>
              )}
              <p className={`text-body text-ink-soft ${status === "solving" && ply <= 1 ? "hidden sm:block" : ""}`}>
                {status === "intro" ? "Watch your opponent's move first." : ply > 1 ? "Good. Keep going." : "Take your time. There's no clock."}
              </p>
              {status === "solving" && (
                <div className="mt-3 flex items-center gap-2 sm:mt-4 sm:flex-wrap">
                  {!usedHint && (
                    <Button
                      variant="secondary"
                      onClick={() => setUsedHint(true)}
                      title="Shows which piece to move. A solve with a hint isn't rated."
                      icon={<Lightbulb aria-hidden className="size-4" />}
                      className="flex-1 justify-center rounded-full sm:flex-none sm:rounded-control"
                    >
                      <span className="sm:hidden">Hint</span>
                      <span className="hidden sm:inline">Give me a hint</span>
                    </Button>
                  )}
                  <Button
                    variant="quiet"
                    title="Counts as a miss, like a wrong move"
                    onClick={() => {
                      // Seeing the answer counts as not solved, the same as a wrong move.
                      void rate(false);
                      setResetToken((r) => r + 1);
                      setStatus("showing");
                    }}
                    className="flex-1 justify-center rounded-full sm:flex-none sm:rounded-control"
                  >
                    <span className="sm:hidden">Solution</span>
                    <span className="hidden sm:inline">Show the solution</span>
                  </Button>
                </div>
              )}
              {status === "solving" && (
                <p className={`mt-3 text-small text-ink-soft ${usedHint ? "" : "hidden sm:block"}`}>
                  {usedHint ? "The highlighted piece is the one to move." : "A hint shows which piece to move; a puzzle solved with one isn't rated."}
                </p>
              )}
            </PromptCard>
          )}

          {status === "wrong" && (
            <PromptCard tone="bad" title="Not this one">
              <p className="text-body">
                {wrongMove && (
                  <>
                    <MoveText san={wrongMove} /> doesn&apos;t work here.{" "}
                  </>
                )}
                <span className="hidden sm:inline">Have another look, or see the answer.</span>
              </p>
              <div className="mt-3 flex items-center gap-2 sm:mt-4 sm:flex-wrap">
                <Button
                  variant="secondary"
                  icon={<RotateCcw aria-hidden className="size-4" />}
                  onClick={() => {
                    setStatus("solving");
                    setWrongMove(null);
                    setRetried(true);
                    setResetToken((r) => r + 1);
                  }}
                  className="flex-1 justify-center rounded-full sm:flex-none sm:rounded-control"
                >
                  Try again
                </Button>
                <Button
                  variant="quiet"
                  onClick={() => setStatus("showing")}
                  className="flex-1 justify-center rounded-full sm:flex-none sm:rounded-control"
                >
                  <span className="sm:hidden">Solution</span>
                  <span className="hidden sm:inline">Show the solution</span>
                </Button>
              </div>
            </PromptCard>
          )}

          {status === "showing" && <PromptCard title="The solution">Watch the moves play out.</PromptCard>}

          {done && (
            <PromptCard
              tone={status === "solved" ? "good" : undefined}
              title={status === "solved" ? (retried ? "Solved on another try" : "Solved") : "That's the idea"}
              actions={
                <>
                  <Button variant="primary" onClick={loadNext} className="w-full justify-center rounded-full sm:w-auto sm:rounded-control">
                    {set && setIndex + 1 >= set.puzzles.length ? "Finish" : "Next puzzle"}
                  </Button>
                  {!set && stats && stats.today.played >= 5 && (
                    <ButtonLink href="/" variant="quiet" className="w-full justify-center rounded-full sm:w-auto sm:rounded-control">
                      Back to today&apos;s session
                    </ButtonLink>
                  )}
                </>
              }
            >
              {lesson && <p className="text-body font-semibold">{lesson}</p>}
              {result && delta !== null && (
                <p className="tabular mt-2 text-small text-ink-soft">
                  Rating: <span className="font-semibold text-ink">{result.after}</span>
                  {delta !== 0 && (
                    <span className={delta > 0 ? "text-good" : "text-blunder"}>
                      {" "}
                      ({delta > 0 ? "+" : ""}
                      {delta})
                    </span>
                  )}
                  <span className="hidden sm:inline">
                    {result.provisional && ", still settling"}. This puzzle is rated {puzzle.rating}.
                    {usedHint && status === "solved" && !puzzle.review && " Solved with a hint, so your rating is unchanged."}
                  </span>
                  <span className="sm:hidden"> · Puzzle {puzzle.rating}</span>
                </p>
              )}
              {puzzle.review && <p className="mt-2 hidden text-small text-ink-soft sm:block">A puzzle back for another try doesn&apos;t change your rating.</p>}
              {/* Said here, so the count above doesn't look stuck: it is the first try that is counted. */}
              {retried && status === "solved" && <p className="mt-2 hidden text-small text-ink-soft sm:block">The first try is the one that counts, for your rating and for &ldquo;First try today&rdquo;: this one is marked as tried, and it comes back for another go.</p>}
              {status === "shown" && !puzzle.review && <p className="mt-2 text-small text-ink-soft">Comes back tomorrow for another try.</p>}
            </PromptCard>
          )}

          {puzzle.themes.length > 0 && done && (
            <div className="mt-4 flex flex-wrap gap-1.5">
              {puzzle.themes.slice(0, 4).map((t) => (
                <Link
                  key={t}
                  href={`/train/puzzles?theme=${t}`}
                  className="inline-flex rounded-full bg-surface-sunk px-2.5 py-1 text-caption font-semibold text-ink-soft no-underline hover:text-ink"
                >
                  {themeLabel(t)}
                </Link>
              ))}
            </div>
          )}
    </Workspace>
  );
}

function Frame({ stats, theme, opening, children }: { stats: PuzzleStats | null; theme: string | null; opening?: string; children: React.ReactNode }) {
  return (
    <div className="page page-std">
      <BackLink href="/train/puzzles/themes" label="Puzzle themes" />
      <div className="mt-3">
        <PuzzleModes current={null} />
      </div>
      <div className="mt-3 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
        <h1 className="text-[1.75rem] leading-[1.15] sm:text-h2">{opening ? `Puzzles from the ${opening}` : theme ? themeLabel(theme) : "Puzzles"}</h1>
        {stats && (
          <p className="tabular flex flex-wrap items-center gap-x-4 gap-y-1 text-small text-ink-soft">
            <span>
              Rating <span className="font-semibold text-ink">{stats.rating}</span>
              {stats.provisional ? " (settling)" : ""}
            </span>
            {stats.today.played > 0 && (
              <span className="flex items-center gap-2">
                <span title="Puzzles solved at the first try today, out of those you tried. A puzzle solved on a second try, or with the answer shown, counts as tried.">First try today</span>
                <ShareBar part={stats.today.solved} whole={stats.today.played} count tone="good" label={`${stats.today.solved} of ${stats.today.played} puzzles solved at the first try today`} className="w-28" />
              </span>
            )}
          </p>
        )}
      </div>
      {children}
      {(theme || opening) && (
        <p className="mt-8">
          <ButtonLink href="/train/puzzles?mode=mix" variant="quiet">
            Back to the mix
          </ButtonLink>
        </p>
      )}
    </div>
  );
}

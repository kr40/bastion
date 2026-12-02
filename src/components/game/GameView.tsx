"use client";

import { CornerUpLeft, ListChecks, PenLine, Radio } from "lucide-react";
import Link from "next/link";
import { type ReactNode, useEffect, useMemo, useState } from "react";
import { ExplorerPanel } from "@/components/analysis/ExplorerPanel";
import { ReferencePanel } from "@/components/analysis/ReferencePanel";
import { FocusTools } from "@/components/game/FocusTools";
import { Board } from "@/components/board/Board";
import { BoardControls } from "@/components/board/BoardControls";
import { EngineBlock } from "@/components/board/EngineBlock";
import { useEngineSetup } from "@/components/board/EngineSetup";
import { modeOptions } from "@/components/analysis/EngineExtras";
import { accuracySoFar } from "@/lib/chess/analysis";
import { MoveText } from "@/components/board/MoveText";
import { PlayerBar } from "@/components/board/PlayerBar";
import { EvalGraph } from "@/components/review/EvalGraph";
import { KindTally, tallyOf } from "@/components/review/KindTally";
import { MobileMoveRibbon } from "@/components/review/MobileMoveRibbon";
import { OpeningName } from "@/components/openings/OpeningName";
import { ReviewMoves } from "@/components/review/ReviewMoves";
import { Button } from "@/components/ui/Button";
import { Why } from "@/components/ui/More";
import { MoveIcon } from "@/components/ui/MoveIcon";
import { Workspace } from "@/components/workspace/Workspace";
import { useBoardKeys } from "@/components/workspace/useBoardKeys";
import { describeAdvantageNeutral, moveNumberLabel } from "@/lib/chess/analysis";
import { KIND } from "@/lib/chess/move-kinds";
import { START_FEN, playUci, replaySan, uciSquares, uciToSan } from "@/lib/chess/position";
import type { Color, MoveKind } from "@/lib/chess/types";
import { formatScore } from "@/lib/engine/uci";
import { useAnalysis } from "@/lib/engine/useAnalysis";
import { resultCode, resultOverlay, vsTitle } from "@/lib/games/result";
import { usePref } from "@/lib/prefs";
import { GameFacts } from "@/components/game/GameFacts";
import { gameFacts } from "@/lib/games/facts";

export interface GamePlayer {
  name: string;
  /** "GM", "IM" */
  title?: string | null;
  rating?: number | string | null;
  /** The federation or country, at the right of the bar. */
  note?: string | null;
  avatar?: string | null;
  avatarCredit?: string | null;
  /** The player's page in the app, where they have one: the name links to it. */
  href?: string;
}

interface Grades {
  kinds: MoveKind[];
  whiteWin: number[];
  total: number;
}

/** White's winning chances as the engine's score in pawns ("+1.3", "−0.4"), the way a review writes it. */
function pawnsOf(whiteWin: number): string {
  const w = Math.min(99.9, Math.max(0.1, whiteWin));
  return formatScore({ cp: Math.round(-Math.log(100 / w - 1) / 0.00368208), mate: null });
}

/** A clock as written in a game ("1:30:58", "4:07") in seconds. */
function seconds(clock: string | null | undefined): number | null {
  if (!clock || !/^\d+(:\d{1,2}){1,2}(\.\d+)?$/.test(clock)) return null;
  return clock.split(":").reduce((n, x) => n * 60 + Number(x), 0);
}

/**
 * The seconds added after each move, worked out from the clocks: the game's record doesn't say, but a
 * clock that went up over a move went up by no more than the increment, so the largest rise in the
 * game, rounded up to a usual value, is it. Nought when no clock ever rose.
 */
function incrementOf(clocks: (string | null)[] | undefined): number {
  let rise = 0;
  for (let i = 2; i < (clocks?.length ?? 0); i++) {
    const now = seconds(clocks![i]);
    const before = seconds(clocks![i - 2]);
    if (now !== null && before !== null) rise = Math.max(rise, now - before);
  }
  return rise <= 0 ? 0 : ([1, 2, 3, 5, 10, 15, 20, 30, 45, 60].find((x) => x >= rise) ?? Math.ceil(rise));
}

/**
 * How long a move took: that side's clock after its move before, less its clock after this one, plus
 * the increment it was given for the move. Nothing for a side's first move.
 */
function timeTaken(clocks: (string | null)[] | undefined, i: number, increment: number): string | undefined {
  const now = seconds(clocks?.[i]);
  const before = i >= 2 ? seconds(clocks?.[i - 2]) : null;
  if (now === null || before === null) return undefined;
  const t = Math.max(0, Math.round(before - now + increment));
  return t < 60 ? `${t}s` : t < 3600 ? `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}` : `${Math.floor(t / 3600)}:${String(Math.floor((t % 3600) / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
}

/** Whose move it is in a position. */
const turnOf = (fen: string): Color => (fen.split(" ")[1] === "b" ? "black" : "white");
const plain = (san: string) => san.replace(/[+#]/g, "");

/**
 * The live board (PLAN-6, item 21, and PLAN-8): a game being played or just ended in a broadcast.
 * Its two states:
 *
 *   watching      the game is being played: new moves arrive, the clocks run
 *   not analysed  the game has just ended and has only had the quick look
 *
 * A finished game with its review is not drawn here: every stored game opens on the analysis board
 * (PLAN-8), which is where "Review this game" sends it. This screen has one job, the live board.
 *
 * The frame is the same in all three: "White vs Black" at the top, the players either side of the
 * board, the graph and the move in focus above the tabs, and the tabs Moves, Engine, Summary,
 * Explorer and Reference. In the first two states the signs on the moves come from a quick look the
 * app's server takes as you watch; the board takes moves of your own at any point, and with the
 * engine off you can guess the next move.
 */
export function GameView({
  back,
  eyebrow,
  players,
  result,
  live = false,
  sans,
  clocks,
  liveClock,
  opening,
  about,
  gradeFrom,
  onReview,
  annotateHref,
  footnote,
  lite = false,
  liteFooter,
}: {
  back: { href?: string; onClick?: () => void; label: string; remember?: string };
  /** The event, above the title. */
  eyebrow?: ReactNode;
  players: { white: GamePlayer; black: GamePlayer };
  /** "1-0", "0-1", a draw, or "*" for a game not finished. */
  result: string;
  /** The game is being played now. */
  live?: boolean;
  /** The moves, or null while they are being read. */
  sans: string[] | null;
  /** The clock after each move, where there is one. */
  clocks?: (string | null)[];
  /** A side's clock at the latest move of a game being played. */
  liveClock?: (colour: Color, running: boolean) => ReactNode;
  opening?: string | null;
  /** The event or round the game belongs to, for the line of facts under the title. */
  about?: { event?: string | null };
  /** Where the quick look is asked for (a broadcast is read by the server); left out, the moves are sent to /api/grade. */
  gradeFrom?: string;
  /** Starts the full review. Answers with what went wrong, or nothing when it is on its way. */
  onReview?: () => Promise<string | null>;
  /** The analysis board with this game, for writing notes and side lines. */
  annotateHref?: (ucis: string[], index: number) => string | undefined;
  footnote?: ReactNode;
  /**
   * The small layout, for a place beside something else (an event's dashboard, next to its stream):
   * the players and the board, the controls, the move in focus with the two switches, the engine's
   * lines and the list of moves in a short box that scrolls. The same state and the same parts as the
   * full screen; the explorer, the reference games and the summary are left to the full screen.
   */
  lite?: boolean;
  /** Under the small layout: the way to the full screen. */
  liteFooter?: ReactNode;
}) {
  const [orientation, setOrientation] = useState<Color>("white");
  const [engineOn, setEngineOn] = usePref("engine");
  const [reviewing, setReviewing] = useState<"idle" | "busy" | string>("idle");
  // The sign of each move, worked out by the app's server a few moves at a time.
  const [grades, setGrades] = useState<Grades | null>(null);
  // "Guess the next move": your guesses, by the number of moves played when you made them. Only with the engine off.
  const [guessing, setGuessing] = useState(false);
  const [guesses, setGuesses] = useState<Record<number, string>>({});
  const [snap, setSnap] = useState(0);
  // A line of your own, tried on the board from some point of the game. The game goes on underneath.
  const [own, setOwn] = useState<{ from: number; fens: string[]; ucis: string[]; sans: string[] } | null>(null);
  // The move shown: null follows the latest move, so a game being played carries you along.
  const [view, setView] = useState<number | null>(null);

  const line = useMemo(() => {
    if (!sans) return [];
    try {
      return replaySan(START_FEN, sans);
    } catch {
      return [];
    }
  }, [sans]);
  const count = line.length;
  const index = view === null ? count : Math.min(view, count);
  const atLast = index === count;
  const go = (i: number) => setView(i >= count ? null : Math.max(0, i));

  const gradedAll = !!grades && grades.kinds.length >= count;
  const movesKey = sans ? sans.join(" ") : "";
  // Ask for the signs when the moves change, and again every few seconds until every move has one.
  useEffect(() => {
    if (count === 0 || gradedAll) return;
    let stopped = false;
    const ask = async () => {
      try {
        const res = gradeFrom ? await fetch(gradeFrom) : await fetch("/api/grade", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ sans: movesKey.split(" ") }) });
        const j = (await res.json()) as Partial<Grades>;
        if (!stopped && Array.isArray(j.kinds)) setGrades({ kinds: j.kinds, whiteWin: j.whiteWin ?? [], total: j.total ?? j.kinds.length });
      } catch {}
    };
    const first = setTimeout(() => void ask(), 300);
    const again = setInterval(() => void ask(), 4500);
    return () => {
      stopped = true;
      clearTimeout(first);
      clearInterval(again);
    };
  }, [gradeFrom, movesKey, count, gradedAll]);

  const gameFen = index === 0 ? START_FEN : line[index - 1].fen;
  const fen = own ? own.fens.at(-1)! : gameFen;
  const flip = () => setOrientation((o) => (o === "white" ? "black" : "white"));
  const guessOn = guessing && !engineOn;
  const finished = resultCode(result) !== null;

  // Your own move on the board: a guess at the next move when guessing; otherwise the first one starts a line of your own from the position shown, and later ones add to it.
  const play = (uci: string) => {
    const next = playUci(fen, uci);
    const san = uciToSan(fen, uci);
    if (!next || !san) return;
    if (guessOn) {
      // The piece goes back: the board shows the game, and your guess is kept beside it.
      setSnap((n) => n + 1);
      if (guesses[index] === undefined) setGuesses((g) => ({ ...g, [index]: san }));
      // A move already played is shown at once; at the latest move of a live game you wait for it.
      if (index < count) go(index + 1);
      return;
    }
    // The move the game went on with: just step forward.
    if (!own && index < count && plain(sans![index]) === plain(san)) return go(index + 1);
    setOwn((o) => (o ? { ...o, fens: [...o.fens, next], ucis: [...o.ucis, uci], sans: [...o.sans, san] } : { from: index, fens: [next], ucis: [uci], sans: [san] }));
  };
  const backOne = () => setOwn((o) => (o && o.fens.length > 1 ? { ...o, fens: o.fens.slice(0, -1), ucis: o.ucis.slice(0, -1), sans: o.sans.slice(0, -1) } : null));
  const leaveOwn = () => setOwn(null);
  const select = (i: number) => {
    setOwn(null);
    go(i);
  };
  const step = {
    first: () => (own ? leaveOwn() : go(0)),
    prev: () => (own ? backOne() : go(index - 1)),
    next: () => (own ? undefined : go(index + 1)),
    last: () => select(count),
    canPrev: own ? true : index > 0,
    canNext: own ? false : index < count,
  };
  const toggleEngine = () => {
    // The engine and guessing don't go together: turning the engine on ends the guessing.
    if (!engineOn) setGuessing(false);
    setEngineOn(!engineOn);
  };
  useBoardKeys({ prev: step.prev, next: step.next, first: step.first, last: step.last, flip, engine: toggleEngine });

  // How the engine works here is chosen at the gear beside its line, and is the same on every game screen.
  const setup = useEngineSetup();
  const analysis = useAnalysis(fen, { multiPv: setup.lines, enabled: engineOn, again: setup.again, ...modeOptions(setup.mode) });
  const engine = engineOn && analysis.fen === fen ? analysis : null;
  const engineHas = !!engine && (engine.lines.length > 0 || !!engine.end);
  // The bar beside the board: the engine's view when it has one, otherwise what the quick look found for the move shown.
  const gradedWin = own ? undefined : index > 0 ? grades?.whiteWin[index - 1] : grades ? 53 : undefined;
  const whiteWin = engineHas ? (engine!.whiteWin ?? undefined) : gradedWin;
  const score = engineHas && engine!.lines[0] ? formatScore(engine!.lines[0]) : null;
  const advantage = whiteWin === undefined ? null : describeAdvantageNeutral(whiteWin);

  // Guesses that can be marked: the move has been played since.
  const marked = Object.entries(guesses)
    .map(([at, san]) => ({ at: Number(at), san, played: sans?.[Number(at)] }))
    .filter((x): x is { at: number; san: string; played: string } => x.played !== undefined);
  const rightCount = marked.filter((x) => plain(x.san) === plain(x.played)).length;
  const waiting = guessOn && index === count ? guesses[count] : undefined;
  const lastGuess = guessOn && index > 0 ? marked.find((x) => x.at === index - 1) : undefined;

  const names = { white: players.white.name, black: players.black.name };
  const rated = (r: number | string | null | undefined) => (Number(r) > 0 ? Number(r) : null);
  const facts = gameFacts({ ...names, whiteRating: rated(players.white.rating), blackRating: rated(players.black.rating), result, termination: null, you: null, day: null, site: null, timeControl: null, event: about?.event ?? null });
  const overlay = finished && atLast && !own && count > 0 ? resultOverlay(result, names, null, null) : null;
  const clock = (colour: Color) => {
    // At the latest move of a game in play, the clock as it runs; at an earlier move, the clock written after that side's last move.
    if (atLast && live && liveClock) return liveClock(colour, turnOf(gameFen) === colour);
    for (let i = index - 1; i >= 0; i--) if ((i % 2 === 0) === (colour === "white") && clocks?.[i]) return clocks[i];
    return null;
  };
  const bar = (colour: Color) => {
    const p = players[colour];
    const code = resultCode(result);
    const point = code === null ? null : code === "1/2-1/2" ? "\u00bd" : (code === "1-0") === (colour === "white") ? "1" : "0";
    return <PlayerBar colour={colour} fen={fen} point={point as "1" | "\u00bd" | "0" | null} name={p.name} title={p.title} rating={p.rating} clock={clock(colour)} toMove={!overlay && turnOf(fen) === colour} note={p.note} avatar={p.avatar} avatarCredit={p.avatarCredit} href={p.href} />;
  };

  const kinds = grades?.kinds;
  const wins = grades?.whiteWin;
  const allRows = useMemo(() => {
    const increment = incrementOf(clocks);
    return sans ? sans.map((san, i) => ({ san, kind: kinds?.[i], score: wins?.[i] === undefined ? undefined : pawnsOf(wins[i]), took: timeTaken(clocks, i, increment), clock: clocks?.[i] ?? undefined })) : [];
  }, [sans, kinds, clocks, wins]);
  // While you are guessing, the moves still to come are not listed (nor drawn in the graph).
  // (The small layout lists the time a move took and the evaluation; the clock after each move is on the full screen.)
  const rows = (guessOn ? allRows.slice(0, index) : allRows).map((r) => (lite ? { ...r, clock: undefined } : r));
  const graph = guessOn ? (grades?.whiteWin ?? []).slice(0, index) : (grades?.whiteWin ?? []);
  const shownSan = !own && index > 0 ? sans?.[index - 1] : undefined;
  const shownKind = !own && index > 0 ? kinds?.[index - 1] : undefined;
  const lastUci = own ? own.ucis.at(-1) : index > 0 ? line[index - 1]?.uci : undefined;
  const state = live ? "Live" : finished ? (resultOverlay(result, names, null)?.words ?? "Finished") : "Not finished";

  const review = async () => {
    if (!onReview) return;
    setReviewing("busy");
    const wrong = await onReview().catch(() => "Couldn't reach the app's server.");
    setReviewing(wrong ?? "busy");
    // The review opens on its own page. This page is kept, so coming back to it found the button still saying
    // "Starting…" and unusable: it is given back after a few seconds.
    if (!wrong) setTimeout(() => setReviewing("idle"), 5000);
  };
  const reviewButton = (variant: "primary" | "secondary") =>
    onReview && count > 0 ? (
      <Button variant={variant} disabled={reviewing === "busy"} onClick={() => void review()} icon={<ListChecks aria-hidden className="size-4" />} title="Every move at full depth, accuracy, the graph, the key moments and the game in words">
        {reviewing === "busy" ? "Starting…" : (live ? "Review so far" : "Review this game")}
      </Button>
    ) : null;
  const pathUcis = [...line.slice(0, own ? own.from : index).map((m) => m.uci), ...(own?.ucis ?? [])];
  const annotate = annotateHref?.(pathUcis, own ? own.from : index);
  const iconButton = "grid size-9 place-items-center rounded-control text-ink-soft hover:bg-surface-sunk hover:text-ink";

  const tally = tallyOf(guessOn ? (kinds ?? []).slice(0, index) : (kinds ?? []), (i) => (i % 2 === 0 ? "white" : "black"));
  const sideName = (c: Color) => players[c].name;
  const goToKind = (side: Color, k: MoveKind) => {
    const at = (kinds ?? []).flatMap((x, i) => ((i % 2 === 0) === (side === "white") && x === k ? [i + 1] : []));
    if (at.length) select(at.find((i) => i > index) ?? at[0]);
  };

  // The move in focus: the one just played, a line of your own, or the guessing.
  const focus = (
    <section aria-live="polite" className={`relative overflow-y-auto rounded-panel border border-line bg-surface px-4 py-3 ${lite ? "h-[7.5rem]" : "h-[11.5rem]"}`}>
      {/* First in the box, at its top right: the same place as on a reviewed game, whatever the box says. */}
      <FocusTools
        guessOn={guessOn}
        canGuess={count > 0 && !own}
        onGuess={() => {
          // Guessing needs the engine off: its lines and the bar would give the answer away.
          if (!guessOn && engineOn) setEngineOn(false);
          setGuessing(!guessOn);
        }}
        engineOn={engineOn}
        onEngine={toggleEngine}
      />
      {own ? (
        <>
          <p className="font-display text-lead">Your own line</p>
          <p className="mt-1 text-small">
            {own.sans.map((san, k) => {
              const n = moveNumberLabel(own.from + k);
              return (
                <span key={k} className="whitespace-nowrap">
                  {(k === 0 || n.endsWith(".")) && <span className="text-ink-faint">{n}</span>}
                  <MoveText san={san} />{" "}
                </span>
              );
            })}
          </p>
          {/* The small layout has one way back, under the board where it is on every board; a second button here crowded it. */}
          {!lite && (
            <>
              <p className="mt-1 text-caption text-ink-soft">{live ? "The game goes on underneath." : "The game is kept as it was."} The engine follows your line.</p>
              <div className="mt-2">
                <Button variant="secondary" onClick={leaveOwn} icon={<CornerUpLeft aria-hidden className="size-4" />}>
                  Back to the game
                </Button>
              </div>
            </>
          )}
        </>
      ) : guessOn ? (
        <>
          <p className="font-display text-lead">Guess the next move</p>
          <p className="mt-1 text-small">
            {waiting ? (
              <>
                You guessed{" "}
                <span className="font-semibold">
                  <MoveText san={waiting} />
                </span>
                . Waiting for the move to be played…
              </>
            ) : lastGuess ? (
              plain(lastGuess.san) === plain(lastGuess.played) ? (
                <>
                  <span className="font-semibold text-good">Right.</span> You guessed{" "}
                  <span className="font-semibold">
                    <MoveText san={lastGuess.played} />
                  </span>
                  , and it was played. Now the next one.
                </>
              ) : (
                <>
                  You guessed{" "}
                  <span className="font-semibold">
                    <MoveText san={lastGuess.san} />
                  </span>
                  ; the move played was{" "}
                  <span className="font-semibold">
                    <MoveText san={lastGuess.played} />
                  </span>
                  . Now the next one.
                </>
              )
            ) : index === count && finished ? (
              <>That was the last move.</>
            ) : (
              <>{turnOf(fen) === "white" ? "White" : "Black"} to move. Play the move you expect on the board.</>
            )}
          </p>
          <p className="tabular mt-1 text-caption text-ink-soft">{marked.length > 0 ? `${rightCount} of ${marked.length} right so far.` : "The moves still to come are hidden while you guess."}</p>
        </>
      ) : shownSan ? (
        <>
          <div className="flex min-h-8 flex-wrap items-center gap-x-2.5">
            {shownKind && <MoveIcon kind={shownKind} size={22} decorative />}
            <p className="whitespace-nowrap font-display text-lead">
              {moveNumberLabel(index - 1)}
              <MoveText san={shownSan} />
            </p>
            {shownKind && <span className="whitespace-nowrap text-small font-semibold">{KIND[shownKind].label}</span>}
            {gradedWin !== undefined && <span className="ml-auto shrink-0 whitespace-nowrap text-small text-ink-soft">{describeAdvantageNeutral(gradedWin)}</span>}
          </div>
          <p className="mt-1.5 max-w-[62ch] text-small text-ink-soft">
            {shownKind ? (shownKind === "miss" ? "The other side had gone wrong, and this let them off." : shownKind === "book" && opening ? `Opening theory: ${opening}.` : KIND[shownKind].says) : "Being looked at…"}
          </p>
        </>
      ) : (
        <p className="text-small text-ink-soft">{sans === null ? "Reading the moves…" : count === 0 ? "No moves yet." : "The starting position. Step with the arrow keys, or play a move on the board to try a line of your own."}</p>
      )}
    </section>
  );

  const summary = (
    <div className="flex flex-col gap-5">
      {onReview && count > 0 && (
        <div className="rounded-panel border border-line bg-surface px-4 py-3">
          <p className="text-body font-semibold">{live ? "The game is still being played" : "This game has not had its full review"}</p>
          <p className="mt-1 max-w-[58ch] text-small text-ink-soft">Every move at full depth, accuracy, the key moments and the game in words.</p>
          <div className="mt-3">{reviewButton("primary")}</div>
          {reviewing !== "idle" && reviewing !== "busy" && <p className="mt-2 text-small text-blunder">{reviewing}</p>}
        </div>
      )}
      <div>
        <h2 className="flex flex-wrap items-center gap-2 text-small font-semibold text-ink-soft">
          The quick look{grades && !gradedAll && count > 0 ? `, ${grades.kinds.length} of ${count} moves so far` : ""}
          <Why label="What the quick look is">The signs are worked out locally as you watch, a few moves at a time and not as deep as a review, so a move can be graded a little differently once the game has its full review.</Why>
        </h2>
        <div className="mt-2">
          <KindTally
            sides={[
              { side: "white", name: sideName("white"), counts: tally.white },
              { side: "black", name: sideName("black"), counts: tally.black },
            ]}
            onPick={goToKind}
          />
        </div>
      </div>
      {footnote && <p className="text-caption text-ink-faint">{footnote}</p>}
    </div>
  );

  const board = (
    <Board
      fen={fen}
      orientation={orientation}
      lastMove={lastUci ? uciSquares(lastUci) : undefined}
      whiteWin={whiteWin}
      barText={score}
      // The bar keeps its place while the engine thinks about a new position, so the board never changes size as you step.
      keepBar
      result={overlay}
      // You can try moves of your own at any point: the game is kept, and "Back to the game" returns to it.
      interactive
      onMove={play}
      resetToken={snap}
      badges={shownKind && lastUci ? [{ square: uciSquares(lastUci)[1], kind: shownKind }] : undefined}
      onWheelStep={(d) => (d < 0 ? step.prev() : step.next())}
      label={`${vsTitle(names.white, names.black)}, ${state}`}
    />
  );
  const controls = (
    <BoardControls
      fen={fen}
      orientation={orientation}
      onFlip={flip}
      nav={step}
      // One way back: from a line of your own to the game where you left it; from an earlier move of a live game to the latest one.
      backToLive={own ? leaveOwn : !atLast && live ? () => select(count) : undefined}
      analysisHref={annotate}
      // In the small layout the row is the controls alone, so "Back to the game" fits beside them: the evaluation is on the bar and in the box below.
      extra={
        lite ? undefined : (
        <p className="ml-2 min-w-0 truncate text-small">
          {score && <span className="tabular mr-2 font-semibold">{score}</span>}
          {advantage && <span className="text-ink-soft">{advantage}</span>}
        </p>
        )
      }
    />
  );
  const moveList =
    sans === null ? (
      <div className="skeleton h-24 w-full" />
    ) : count === 0 ? (
      <p className="text-body text-ink-soft">No moves yet.</p>
    ) : (
      <ReviewMoves short={lite} plies={rows} selectedPly={!own && index > 0 ? index - 1 : null} onSelect={(i) => select(i + 1)} scoreHint="The sign of each move; the time it took and the clock after it where the game has clocks; and the evaluation in pawns (plus means White is ahead)" />
    );
  // Each side's accuracy over the moves scored so far: what a full review gives at the end, kept up as the game goes.
  const soFar = useMemo(() => accuracySoFar(guessOn ? [] : (grades?.whiteWin ?? [])), [grades, guessOn]);
  const engineLines = (
    <EngineBlock
      fen={fen}
      on={engineOn}
      state={engine}
      from={own ? own.from + own.ucis.length : index}
      onPlay={play}
      setup={setup}
      accuracy={count > 0 ? { ...soFar, label: live ? "Accuracy so far" : "Accuracy", title: `Accuracy over the ${Math.min(count, grades?.whiteWin.length ?? 0)} moves scored so far, worked out as in a full review` } : null}
    />
  );

  // The fourth state: the same game on a small board beside something else. Every part above, in one column.
  if (lite)
    return (
      <div className="flex min-w-0 flex-col">
        {bar(orientation === "white" ? "black" : "white")}
        {board}
        {bar(orientation)}
        <div className="mt-1">{controls}</div>
        <div className="mt-2 flex flex-col gap-2">
          {focus}
          {/* The engine's block keeps its height with the engine off, so the list under it never moves. */}
          <div className="min-h-[9.75rem] rounded-panel border border-line bg-surface px-3 py-2.5">{engineLines}</div>
          {moveList}
          {liteFooter && <div className="flex flex-wrap gap-2">{liteFooter}</div>}
        </div>
      </div>
    );

  return (
    <Workspace
      storageKey="review"
      back={back}
      eyebrow={eyebrow}
      title={vsTitle(players.white.name, players.black.name)}
      meta={
        <>
          {/* The same line as on a reviewed game: the result as a tag, then each fact set apart. A game being played says so in place of a result. */}
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            {live && (
              <span className="inline-flex items-center gap-1.5 font-semibold text-blunder">
                <Radio aria-hidden className="size-4" />
                Live
              </span>
            )}
            {!live && !finished && <span>Not finished</span>}
            <span className="min-w-0 flex-1">
              <GameFacts facts={facts} />
            </span>
          </span>
          {opening && (
            <span className="mt-1 block">
              <OpeningName name={opening} sans={sans ?? []} />
            </span>
          )}
        </>
      }
      actions={
        <>
          {reviewButton("secondary")}
          {annotate && (
            <Link href={annotate} aria-label="Annotate on the analysis board" title="Annotate: notes, side lines and the moves written across, on the analysis board" className={iconButton}>
              <PenLine aria-hidden className="size-4" />
            </Link>
          )}
        </>
      }
      boardTop={bar(orientation === "white" ? "black" : "white")}
      boardBottom={bar(orientation)}
      board={board}
      underBoard={controls}
      mobileRibbon={
        count > 0 ? (
          <MobileMoveRibbon
            moves={rows.map((r, i) => ({ ply: i + 1, san: r.san, kind: r.kind }))}
            selectedPly={!own && index > 0 ? index - 1 : null}
            onSelect={(i) => select(i + 1)}
          />
        ) : undefined
      }
      top={
        <div className="flex flex-col gap-3">
          {/* The graph of the quick look: it fills in as the moves are looked at. Its place is kept while there is nothing to draw. */}
          {graph.length >= 2 ? <EvalGraph values={graph} moments={[]} selectedPly={own || index === 0 ? null : Math.min(index, graph.length) - 1} onSelect={(i) => select(i + 1)} label="White's winning chances" compact /> : <div aria-hidden className="h-14 rounded-[4px] bg-surface-sunk" />}
          {focus}
        </div>
      }
      tabs={[
        {
          id: "moves",
          label: "Moves",
          content: moveList,
        },
        { id: "engine", label: "Engine", content: engineLines },
        { id: "summary", label: "Summary", content: summary },
        { id: "explorer", label: "Explorer", content: <ExplorerPanel fen={fen} start={START_FEN} moves={pathUcis} onPlay={play} /> },
        { id: "reference", label: "Reference", content: <ReferencePanel fen={fen} onPlay={play} /> },
      ]}
    />
  );
}

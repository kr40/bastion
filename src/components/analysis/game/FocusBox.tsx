"use client";

import { CornerUpLeft, Pause, Play, RotateCcw, Target } from "lucide-react";
import type { ReactNode } from "react";
import { MoveText } from "@/components/board/MoveText";
import { Numbered } from "@/components/analysis/EngineExtras";
import { Button } from "@/components/ui/Button";
import { MoveIcon } from "@/components/ui/MoveIcon";
import { RichText } from "@/components/ui/RichText";
import { Fact, Meaning, Move } from "@/components/ui/Text";
import { moveNumberLabel } from "@/lib/chess/analysis";
import { KIND, SLIP } from "@/lib/chess/move-kinds";
import type { MoveKind } from "@/lib/chess/types";

/** The move of the game that is on the board, as the box shows it. */
export interface FocusMove {
  /** "17." or "17…". */
  label: string;
  san: string;
  kind: MoveKind;
  /** The move's place in the game, counted from its first move (for numbering a line from it). */
  ply: number;
  /** "The turning point", for a key moment. */
  title?: string;
  /** The score before and after, in pawns. */
  before?: string;
  after?: string;
  /** What the review says about the move, for a key moment. */
  says?: string;
  /** The better move's line, in words, when the review has one and the move was not the best. */
  better?: string[];
  /** What the engine expects next from the position after the move, in words. */
  next?: string[];
}

/**
 * The move in focus on the analysis board when a game is on it (PLAN-8, step 5): its sign and name,
 * what it did to the score, and, at a slip, the lesson: "Find the better move", "What it allowed",
 * "Better line". It sits above the tabs, so it stays in view on every tab.
 *
 * The better move is kept back while "Find the better move" is on offer: it is shown once it has
 * been found by trying, or asked for. The box keeps its height, so nothing under it moves.
 */
export function FocusBox({
  move,
  shown,
  retry,
  onRetry,
  onBack,
  onAllowed,
  onBetter,
  onPlayOut,
  extra,
  guess,
  lesson,
  preview,
}: {
  /** Null at the start of the game, in a side line, or before the move has a sign. */
  move: FocusMove | null;
  /** The better move may be shown: it was found, or asked for. */
  shown: boolean;
  /** "Find the better move" is running: where it stands, and the answer for when it is found. */
  retry: { status: "waiting" | "wrong" | "right"; label: string; san: string; best: string } | null;
  onRetry?: () => void;
  onBack: () => void;
  onAllowed?: () => void;
  onBetter?: () => void;
  /** Non-destructive animated board playback of what this mistake allowed (doesn't mutate the saved game tree). */
  onPlayOut?: () => void;
  /** More to do with this move, after the buttons (the coach's explanation). */
  extra?: ReactNode;
  /**
   * "Guess the next move": play the move you expect on the board before it is shown. `last` is the guess just made
   * and the move the game played; `score` is how the guessing stands ("3 of 5 right so far").
   */
  guess?: { on: boolean; can: boolean; onToggle: () => void; last: { guess: string; played: string; label: string } | null; score: string };
  /**
   * One of the engine's lines is on the board, asked for at a move of the game: what the move allowed, or the better
   * line. The box says in words what is being shown, lists the line with the move on the board marked, and has the way
   * back, so nobody has to read a split in the notation to know where they are.
   */
  lesson?: {
    title: string;
    /** Said first and in green: "You found it." */
    good?: string;
    /** The sign in front of the title: the green star for the better move, the mistake's own sign for what it allowed. */
    sign?: MoveKind;
    says: string;
    sans: string[];
    from: number;
    at: number;
    onBack: () => void;
  } | null;
  /** Non-destructive animated line preview running on the board without mutating the game tree. */
  preview?: {
    title: string;
    sans: string[];
    from: number;
    at: number;
    playing: boolean;
    onTogglePlay: () => void;
    onJump: (step: number) => void;
    onKeep?: () => void;
    onBack: () => void;
  } | null;
}) {
  const box = "min-h-[8.5rem] rounded-panel border border-line bg-surface px-4 py-3";
  // Clean flex-aligned toggle button (replaces float-right so headings and eval deltas never wrap awkwardly).
  const guessSwitch = guess && (
    <button
      type="button"
      aria-pressed={guess.on}
      disabled={!guess.can && !guess.on}
      onClick={guess.onToggle}
      aria-label={guess.on ? "Stop guessing the next move" : "Guess the next move"}
      title={guess.on ? "Stop guessing" : "Guess the next move: play the move you expect on the board before it is shown (the engine is put away)"}
      className={`grid size-8 shrink-0 place-items-center rounded-control transition-colors disabled:opacity-40 ${guess.on ? "bg-brass text-brass-ink" : "border border-line-strong text-ink-soft hover:bg-surface-sunk hover:text-ink"}`}
    >
      <Target aria-hidden className="size-4" />
    </button>
  );
  const plain = (san: string) => san.replace(/[+#]/g, "");
  if (preview && !retry)
    return (
      <section aria-label={preview.title} aria-live="polite" className={box}>
        <Fact>{preview.title}</Fact>
        <p className="mt-1.5 flex flex-wrap items-center gap-x-1 gap-y-0.5 text-small">
          {preview.sans.map((san, k) => {
            const n = moveNumberLabel(preview.from + k);
            const step = k + 1;
            const active = preview.at === step;
            return (
              <button
                key={k}
                type="button"
                onClick={() => preview.onJump(step)}
                className={`whitespace-nowrap rounded-[3px] px-1 py-0.5 transition-colors ${active ? "bg-brass-wash font-semibold text-ink ring-1 ring-inset ring-brass/45" : step < preview.at ? "text-ink hover:bg-surface-sunk" : "text-ink-soft hover:bg-surface-sunk"}`}
              >
                {(k === 0 || n.endsWith(".")) && <span className="chess-mono text-ink-faint">{n}</span>}
                <MoveText san={san} />
              </button>
            );
          })}
        </p>
        <div className="mt-2.5 flex flex-wrap items-center gap-2">
          <Button variant="secondary" onClick={preview.onTogglePlay} icon={preview.playing ? <Pause aria-hidden className="size-3.5" /> : <Play aria-hidden className="size-3.5" />}>
            {preview.playing ? "Pause" : preview.at >= preview.sans.length ? "Replay" : "Play"}
          </Button>
          <Button variant="quiet" onClick={preview.onBack} icon={<CornerUpLeft aria-hidden className="size-4" />}>
            Back to game
          </Button>
          {preview.onKeep && (
            <Button variant="quiet" onClick={preview.onKeep}>
              Add to moves
            </Button>
          )}
        </div>
      </section>
    );
  if (guess?.on)
    return (
      <section aria-label="Guess the next move" aria-live="polite" className={box}>
        <div className="flex items-start justify-between gap-2">
          <Fact>Guess the next move</Fact>
          {guessSwitch}
        </div>
        <p className="mt-1 text-small">
          {guess.last ? (
            plain(guess.last.guess) === plain(guess.last.played) ? (
              <>
                <Meaning tone="good">Right.</Meaning> {guess.last.label}
                <Move san={guess.last.played} /> was played.
              </>
            ) : (
              <>
                You guessed <Move san={guess.last.guess} />. The game went {guess.last.label}
                <Move san={guess.last.played} />.
              </>
            )
          ) : (
            "Play the move you expect on the board. The moves still to come, the engine and the graph are put away."
          )}
        </p>
        <p className="mt-1.5 text-small text-ink-soft">{guess.score}</p>
      </section>
    );
  if (lesson && !retry)
    return (
      <section aria-label={lesson.good ? `${lesson.good} ${lesson.title}` : lesson.title} aria-live="polite" className={box}>
        <div className="flex min-h-8 items-center gap-x-2.5">
          {lesson.sign && <MoveIcon kind={lesson.sign} size={22} decorative />}
          <Fact>
            {lesson.good && <Meaning tone="good">{lesson.good} </Meaning>}
            {lesson.title}
          </Fact>
        </div>
        <p className="mt-1 max-w-[62ch] text-small">{lesson.says}</p>
        <p className="mt-1.5 text-small">
          {lesson.sans.map((san, k) => {
            const n = moveNumberLabel(lesson.from + k);
            return (
              <span
                key={k}
                className={`whitespace-nowrap ${k === lesson.at ? "rounded-[3px] bg-brass-wash px-1 font-semibold" : ""} ${k === 0 && lesson.sign === "best" ? "font-semibold text-good" : k <= lesson.at ? "text-ink" : "text-ink-soft"}`}
              >
                {(k === 0 || n.endsWith(".")) && <span className="chess-mono text-ink-faint">{n}</span>}
                <MoveText san={san} />{" "}
              </span>
            );
          })}
        </p>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <Button variant="secondary" onClick={lesson.onBack} icon={<CornerUpLeft aria-hidden className="size-4" />}>
            Back to the game
          </Button>
          <span className="text-caption text-ink-soft">Step through it with the arrows under the board.</span>
        </div>
      </section>
    );
  if (retry)
    return (
      <section aria-label="Find the better move" aria-live="polite" className={box}>
        <Fact>
          Find a better move than {retry.label}
          <MoveText san={retry.san} />
        </Fact>
        <p className="mt-1 text-small">
          {retry.status === "waiting" && "The board is back before the move, and the engine is put away. Play what you think is best."}
          {retry.status === "wrong" && (
            <>
              <span className="font-semibold">Not this one.</span> Try again, or go back to the game and ask for the better line.
            </>
          )}
          {retry.status === "right" && (
            <>
              <Meaning tone="good">That&apos;s it.</Meaning> {retry.label}
              <Move san={retry.best} /> was the engine&apos;s move. It is on the board now; step on with the arrows to see how the game could have gone.
            </>
          )}
        </p>
        <div className="mt-2">
          <Button variant="secondary" onClick={onBack} icon={<CornerUpLeft aria-hidden className="size-4" />}>
            Back to the game
          </Button>
        </div>
      </section>
    );
  if (!move)
    return (
      <section aria-label="The move in focus" className={box}>
        <div className="flex items-start justify-between gap-3">
          <p className="text-small text-ink-soft">Step to a move of the game to see what it was. In a line of your own the engine above is the guide.</p>
          {guessSwitch}
        </div>
      </section>
    );
  const slip = SLIP.has(move.kind);
  // A move of opening theory is not set against the engine's own first choice: "Best: 1.e4" under 1.d4 says nothing.
  const hasBetter = !!move.better && move.better.length > 0 && move.kind !== "book";
  return (
    <section aria-label="The move in focus" aria-live="polite" className={box}>
      <div className="flex min-h-8 items-center gap-x-2.5">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2.5">
          <MoveIcon kind={move.kind} size={22} decorative />
          <Fact className="whitespace-nowrap">
            {move.label}
            <MoveText san={move.san} />
          </Fact>
          <p className="text-small font-semibold">{KIND[move.kind].label}</p>
          {move.title && <p className="text-small text-ink-soft">{move.title}</p>}
          {move.before && move.after && (
            <span className="chess-mono ml-auto shrink-0 whitespace-nowrap text-small text-ink-soft">
              {move.before} → <span className="font-semibold text-ink">{move.after}</span>
            </span>
          )}
        </div>
        {guessSwitch}
      </div>
      {/* The better move once it may be shown, or a prompt to find it — wraps cleanly without truncating. */}
      <p className="relative mt-1.5 min-h-[1.3125rem] text-small leading-snug">
        {hasBetter && slip && !shown ? (
          <span className="text-ink-soft">There was a better move here. Find it, or ask for the better line.</span>
        ) : hasBetter ? (
          <>
            <Meaning tone="good">Best: </Meaning>
            <Numbered sans={move.better!} from={move.ply} boldFirst />
          </>
        ) : move.next && move.next.length > 0 ? (
          <>
            <span className="text-ink-soft">Next: </span>
            <Numbered sans={move.next} from={move.ply + 1} />
          </>
        ) : null}
      </p>
      <p className={`mt-1.5 max-w-[62ch] text-small ${move.says ? "" : "text-ink-soft"}`}>{move.says ? <RichText text={move.says} /> : KIND[move.kind].says}</p>
      {slip && ((!shown && onRetry) || onPlayOut || onAllowed || onBetter || extra) && (
        <div className="mt-2 flex flex-wrap items-center gap-x-1.5 gap-y-1">
          {!shown && onRetry && (
            <Button variant="secondary" onClick={onRetry} icon={<RotateCcw aria-hidden className="size-4" />}>
              Find the better move
            </Button>
          )}
          {onPlayOut && (
            <Button variant="quiet" onClick={onPlayOut} icon={<Play aria-hidden className="size-3.5" />}>
              Play out why
            </Button>
          )}
          {onAllowed && (
            <Button variant="quiet" onClick={onAllowed}>
              What it allowed
            </Button>
          )}
          {onBetter && (
            <Button variant="quiet" onClick={onBetter}>
              Better line
            </Button>
          )}
          {extra}
        </div>
      )}
    </section>
  );
}

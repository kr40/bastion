"use client";

import { ListChecks, Sparkles, Swords, Target } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { MoveText } from "@/components/board/MoveText";
import { KindTally, tallyOf } from "@/components/review/KindTally";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Why } from "@/components/ui/More";
import { MoveBadge } from "@/components/ui/MoveBadge";
import { RichText } from "@/components/ui/RichText";
import { GROUP_HEAD } from "@/components/ui/Text";
import { accuracySoFar } from "@/lib/chess/analysis";
import type { Color, MoveKind } from "@/lib/chess/types";

/** What a game's full review says about the game as a whole, as the app's server sends it (GET /api/games?id=). */
export interface ReviewSummary {
  story: string;
  wentWell: string | null;
  accuracy: { white: number; black: number };
  piecesLost: { white: number; black: number } | null;
  moments: { ply: number; kind: MoveKind; title: string; says?: string; /** Puzzles with the pattern of this mistake of your own. */ like?: string | null }[];
  engine: string | null;
  /** For each move of the game: the engine's own move there, and its line (the lesson on the board uses them). */
  best?: (string | null)[];
  lines?: string[][];
}

/**
 * The Summary tab of a game on the analysis board (PLAN-8, step 4).
 *
 * Before the game has its review it is the quick look and nothing more: how many moves of each kind
 * each side played, counted from the signs worked out so far, with the accuracy over those moves, and
 * the button that asks for the review. Nothing is kept until that button is pressed.
 *
 * With its review it is what a review's summary has always been: the game in words, each side's
 * accuracy and counts, and the key moments.
 */
export function SummaryTab({
  names,
  you,
  kinds,
  wins,
  total,
  whiteFirst,
  review,
  state,
  onReview,
  current,
  onGo,
  moveLabel,
  sans,
  beforeMoments,
  after,
  gameId,
  practiceHref,
}: {
  names: Record<Color, string>;
  you: Color | null;
  /** The sign of each move of the game, where one is known. */
  kinds: (MoveKind | undefined)[];
  /** White's winning chances after each move scored so far. */
  wins: number[];
  /** How many moves the game has. */
  total: number;
  whiteFirst: boolean;
  review: ReviewSummary | null;
  /** "none", "busy" while the review is being made, or what went wrong. */
  state: string;
  /** Ask for the review. Left out where this game can't be given one from here. */
  onReview?: () => void;
  /** The move of the game that is on the board (its index), or null in a side line. */
  current: number | null;
  onGo: (ply: number) => void;
  /** "12." or "12…" for the move at an index. */
  moveLabel: (ply: number) => string;
  sans: string[];
  /** Between the counts and the key moments: the coach's pass over a game of your own. */
  beforeMoments?: ReactNode;
  /** After the key moments: where a game of your own left your repertoire. */
  after?: ReactNode;
  /** For a game of your own: enables direct "Fix this game's mistakes" training bridge. */
  gameId?: string;
  /** Optional direct link to practise this game's opening against Maia. */
  practiceHref?: string;
}) {
  const moverOf = (i: number): Color => ((i % 2 === 0) === whiteFirst ? "white" : "black");
  const tally = tallyOf(kinds, moverOf);
  const graded = kinds.filter(Boolean).length;
  const soFar = accuracySoFar(wins);
  const sideName = (c: Color) => (you ? (c === you ? "You" : names[c]) : names[c]);
  const myMistakes = you ? kinds.filter((k, i) => moverOf(i) === you && (k === "mistake" || k === "blunder")).length : 0;
  // Choosing a count goes to that side's next move of the kind after the one shown, then round again.
  const pick = (side: Color, kind: MoveKind) => {
    const at = kinds.flatMap((k, i) => (k === kind && moverOf(i) === side ? [i] : []));
    if (at.length) onGo(at.find((i) => i > (current ?? -1)) ?? at[0]);
  };

  if (!review)
    return (
      <div className="flex flex-col gap-5">
        {total > 0 && (
          <div className="rounded-panel border border-line bg-surface px-4 py-3">
            <p className="text-body font-semibold">{state === "busy" ? "Reviewing this game…" : "This game has not had its full review"}</p>
            <p className="mt-1 max-w-[58ch] text-small text-ink-soft">
              {state === "busy"
                ? "Stockfish is checking every move at full depth. This page updates on its own when the review finishes."
                : "Every move at full depth, accuracy, the key moments and the game in words. The game is kept with its review from then on."}
            </p>
            {onReview && (
              <div className="mt-3">
                <Button variant="primary" disabled={state === "busy"} onClick={onReview} icon={<ListChecks aria-hidden className="size-4" />}>
                  {state === "busy" ? "Reviewing…" : "Review this game"}
                </Button>
              </div>
            )}
            {state !== "none" && state !== "busy" && <p className="mt-2 text-small text-blunder">{state}</p>}
          </div>
        )}
        <div>
          <h2 className="flex flex-wrap items-center gap-2 text-small font-semibold text-ink-soft">
            The quick look{graded < total && total > 0 ? `, ${graded} of ${total} moves so far` : ""}
            <Why label="What the quick look is">The signs are worked out on this computer a few moves at a time, and not as deep as a review, so a move can be graded a little differently once the game has its full review.</Why>
          </h2>
          <div className="mt-2">
            <KindTally
              sides={[
                { side: "white", name: sideName("white"), accuracy: soFar.white === null ? null : Math.round(soFar.white), counts: tally.white },
                { side: "black", name: sideName("black"), accuracy: soFar.black === null ? null : Math.round(soFar.black), counts: tally.black },
              ]}
              onPick={pick}
            />
          </div>
        </div>
      </div>
    );

  return (
    <div className="flex flex-col gap-5">
      {/* The game in a few sentences, first: what happened before the numbers. */}
      <div>
        <h2 className={GROUP_HEAD}>The game in words</h2>
        <p className="mt-1 max-w-[62ch] text-body">
          <RichText text={review.story} />
        </p>
        {review.wentWell && (
          <p className="mt-2 flex max-w-[62ch] gap-2 text-small">
            <Sparkles aria-hidden className="mt-0.5 size-4 shrink-0 text-good" />
            <span>{review.wentWell}</span>
          </p>
        )}
      </div>
      {/* Direct post-review bridge back into targeted training. */}
      {gameId && you && (myMistakes > 0 || practiceHref) && (
        <div className="flex flex-wrap items-center gap-2 rounded-panel border border-line bg-surface px-3.5 py-2.5">
          {myMistakes > 0 && (
            <ButtonLink href={`/train/mistakes?game=${encodeURIComponent(gameId)}`} variant="primary" icon={<Target aria-hidden className="size-4" />}>
              Fix this game&apos;s {myMistakes} {myMistakes === 1 ? "mistake" : "mistakes"}
            </ButtonLink>
          )}
          {practiceHref && (
            <ButtonLink href={practiceHref} variant={myMistakes > 0 ? "secondary" : "primary"} icon={<Swords aria-hidden className="size-4" />}>
              Play this opening vs Maia
            </ButtonLink>
          )}
        </div>
      )}
      <KindTally
        sides={[
          { side: "white", name: sideName("white"), accuracy: review.accuracy.white, piecesLost: review.piecesLost?.white ?? null, counts: tally.white },
          { side: "black", name: sideName("black"), accuracy: review.accuracy.black, piecesLost: review.piecesLost?.black ?? null, counts: tally.black },
        ]}
        onPick={pick}
      />
      {review.moments.length > 0 && beforeMoments}
      {/* The heading keeps its place when there is nothing under it, so a clean game and a messy one are the same page. */}
      <div>
        <h2 className={GROUP_HEAD}>Key moments</h2>
        {review.moments.length === 0 ? (
          <p className="mt-1 max-w-[62ch] text-small text-ink-soft">None: no move {you ? "of yours" : "by either side"} cost enough to count as one.</p>
        ) : (
          <ol className="mt-1 flex flex-col">
            {review.moments.map((m) => (
              <li key={m.ply}>
                <button type="button" onClick={() => onGo(m.ply)} aria-current={current === m.ply ? "true" : undefined} className={`flex w-full items-center gap-3 rounded-control px-2 py-1.5 text-left text-small ${current === m.ply ? "bg-surface" : "hover:bg-surface-sunk"}`}>
                  <span className="tabular w-20 shrink-0 whitespace-nowrap font-semibold">
                    {moveLabel(m.ply)}
                    <MoveText san={sans[m.ply] ?? ""} />
                  </span>
                  <span className="min-w-0 flex-1">{m.title}</span>
                  <MoveBadge kind={m.kind} compact />
                </button>
                {m.like && (
                  <Link href={`/train/puzzles?like=${encodeURIComponent(m.like)}`} className="ml-[5.75rem] text-caption font-semibold text-brass-text underline-offset-2 hover:underline">
                    Five puzzles like this
                  </Link>
                )}
              </li>
            ))}
          </ol>
        )}
      </div>
      {after}
      {review.engine && <p className="text-caption text-ink-faint">Analyzed by {review.engine}</p>}
    </div>
  );
}

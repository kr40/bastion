"use client";

import { ChevronLeft, ChevronRight, CornerUpLeft, Play } from "lucide-react";
import Link from "next/link";
import { MoveText } from "@/components/board/MoveText";
import { Button } from "@/components/ui/Button";
import { RichText } from "@/components/ui/RichText";
import { playUci, sanToUci, uciToSan } from "@/lib/chess/position";
import type { MistakeWhy } from "@/server/training";
import { Move } from "@/components/ui/Text";

/** A line shown on the board, one move at a time. */
export interface Demo {
  kind: "punish" | "better";
  fens: string[];
  ucis: string[];
  sans: string[];
  /** How many of its moves are on the board. */
  at: number;
}

/** Plays a line out from a position, stopping at the first move that isn't legal. */
export function walkLine(kind: Demo["kind"], fen: string, ucis: string[]): Demo | null {
  const fens = [fen];
  const out: string[] = [];
  const sans: string[] = [];
  for (const u of ucis) {
    const san = uciToSan(fens.at(-1)!, u);
    const next = playUci(fens.at(-1)!, u);
    if (!san || !next) break;
    out.push(u);
    sans.push(san);
    fens.push(next);
  }
  return out.length ? { kind, fens, ucis: out, sans, at: 0 } : null;
}

/** The two lines behind a mistake card (PLAN-3 phase 21): what the game move allowed, and what the better move does. */
export function mistakeLines(fen: string, played: string, why: MistakeWhy): { punish: Demo | null; better: Demo | null } {
  const playedUci = sanToUci(fen, played);
  const after = playedUci ? playUci(fen, playedUci) : null;
  return {
    punish: after ? walkLine("punish", after, why.punish) : null,
    better: walkLine("better", fen, why.better),
  };
}

/**
 * Under the answer: the sentence that says what went wrong, then both lines,
 * each one a button that plays it out on the board.
 */
export function WhyPanel({
  fen,
  played,
  why,
  demo,
  onDemo,
}: {
  fen: string;
  played: string;
  why: MistakeWhy;
  demo: Demo | null;
  onDemo: (d: Demo | null) => void;
}) {
  const { punish, better } = mistakeLines(fen, played, why);
  if (!punish && !better && !why.explanation) return null;
  const row = (d: Demo | null, label: React.ReactNode) =>
    d && (
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
        {/* The name of the line is quiet and the line is what is read (PLAN-9); the moves already shown on the board are the strong ones. */}
        <span className="text-small text-ink-soft">{label}</span>
        <span className="text-small text-ink">
          {d.sans.map((s, k) => (
            <MoveText key={k} san={s} className={`mr-1.5 ${demo?.kind === d.kind && k < demo.at ? "font-semibold" : ""}`} />
          ))}
        </span>
        {demo?.kind !== d.kind && (
          // Quiet: the one brass thing in this panel is the link to the puzzles.
          <button type="button" className="inline-flex items-center gap-1 text-small text-ink-soft underline-offset-4 hover:text-ink hover:underline" onClick={() => onDemo({ ...d, at: 1 })}>
            <Play aria-hidden className="size-3.5" />
            Show on the board
          </button>
        )}
      </div>
    );

  return (
    <section aria-label="Why" className="mt-3 rounded-panel border border-line px-5 py-4">
      {why.explanation && (
        <p className="max-w-[60ch] text-body">
          <RichText text={why.explanation} />
        </p>
      )}
      <div className={`flex flex-col gap-2 ${why.explanation ? "mt-3" : ""}`}>
        {row(
          punish,
          <>
            What <Move san={played} /> allowed:
          </>,
        )}
        {row(
          better,
          <>
            What <Move san={better?.sans[0] ?? ""} /> does:
          </>,
        )}
      </div>
      {why.like && !demo && (
        <p className="mt-3 text-small">
          <Link href={`/train/puzzles?like=${encodeURIComponent(why.like)}`} className="font-semibold text-brass-text underline-offset-2 hover:underline">
            Five puzzles like this
          </Link>
        </p>
      )}
      {demo && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Button variant="secondary" className="h-9" disabled={demo.at === 0} onClick={() => onDemo({ ...demo, at: demo.at - 1 })} icon={<ChevronLeft aria-hidden className="size-4" />}>
            Back a move
          </Button>
          <Button variant="secondary" className="h-9" disabled={demo.at >= demo.ucis.length} onClick={() => onDemo({ ...demo, at: demo.at + 1 })} icon={<ChevronRight aria-hidden className="size-4" />}>
            Next move
          </Button>
          <span className="tabular text-small text-ink-soft">
            {demo.at} of {demo.ucis.length}
          </span>
          <Button variant="quiet" className="h-9" onClick={() => onDemo(null)} icon={<CornerUpLeft aria-hidden className="size-4" />}>
            Back to the card
          </Button>
        </div>
      )}
    </section>
  );
}

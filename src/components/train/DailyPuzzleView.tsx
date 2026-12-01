"use client";

import { ExternalLink } from "lucide-react";
import { ButtonLink } from "@/components/ui/Button";
import { pvToSan } from "@/lib/chess/position";
import type { DailyPuzzle } from "@/server/chesscom";
import { PuzzleModes } from "./PuzzleModes";
import { ExamplePlayer } from "./TacticLessonPlayer";

/**
 * Chess.com's puzzle of the day, solved on this app's own board. It has no rating there and changes
 * none here: one good position a day, with its page on Chess.com a click away.
 */
export function DailyPuzzleView({ puzzle }: { puzzle: DailyPuzzle }) {
  const day = new Date(`${puzzle.date}T00:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
  const solution = pvToSan(puzzle.fen, puzzle.line, puzzle.line.length).join(" ");
  const onSite = (
    <a href={puzzle.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-semibold text-brass-text underline-offset-2 hover:underline">
      See it on Chess.com
      <ExternalLink aria-hidden className="size-3.5" />
    </a>
  );
  return (
    <ExamplePlayer
      example={{ fen: puzzle.fen, line: puzzle.line, note: `The solution: ${solution}.`, claim: "wins" }}
      title={puzzle.title}
      step={`Chess.com's puzzle for ${day}`}
      back={{ href: "/train/puzzles/themes", label: "Puzzle themes" }}
      eyebrow={<PuzzleModes current="daily" />}
      screen="Daily puzzle"
      wrong="That isn't the move. Try again, or ask for it."
      about={
        <p className="max-w-[60ch] text-small text-ink-soft">
          A new puzzle every day, from Chess.com. It doesn&apos;t change your puzzle rating. {onSite}
        </p>
      }
      after={
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <ButtonLink href="/train/puzzles?mode=endless" variant="primary">
            More puzzles
          </ButtonLink>
          <span className="text-small">{onSite}</span>
        </div>
      }
    />
  );
}

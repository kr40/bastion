import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { BoardPageSkeleton } from "@/components/board/BoardPageSkeleton";
import { DailyPuzzleView } from "@/components/train/DailyPuzzleView";
import { BackLink } from "@/components/ui/BackLink";
import { ButtonLink } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { PuzzleModes } from "@/components/train/PuzzleModes";
import { PageHeader } from "@/components/ui/PageHeader";
import { chesscomDailyPuzzle, siteDataEnabled } from "@/server/chesscom";

export const metadata: Metadata = { title: "Daily puzzle" };

async function Daily() {
  await connection();
  const puzzle = await chesscomDailyPuzzle().catch(() => null);
  if (puzzle) return <DailyPuzzleView key={puzzle.date} puzzle={puzzle} />;
  const off = !(await siteDataEnabled().catch(() => true));
  return (
    <div className="page page-std">
      <PageHeader back={<BackLink href="/train/puzzles/themes" label="Puzzle themes" />} title="Daily puzzle" tabs={<PuzzleModes current="daily" />} />
      <div className="mt-8">
        <EmptyState
          title="Today's puzzle isn't here"
          body={
            off
              ? "The daily puzzle comes from Chess.com, and data from Chess.com is switched off in Settings. Switch it on to get the puzzle."
              : "The daily puzzle comes from Chess.com, and it didn't answer. It needs the internet; try again in a little while."
          }
          action={
            <ButtonLink href={off ? "/settings" : "/train/puzzles?mode=endless"} variant="primary">
              {off ? "Open Settings" : "Solve other puzzles"}
            </ButtonLink>
          }
        />
      </div>
    </div>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<BoardPageSkeleton title="Daily puzzle" back="Puzzles" />}>
      <Daily />
    </Suspense>
  );
}

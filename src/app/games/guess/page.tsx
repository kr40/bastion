import type { Metadata } from "next";
import { Suspense } from "react";
import { BoardPageSkeleton } from "@/components/board/BoardPageSkeleton";
import { GuessTheMove } from "@/components/games/GuessTheMove";
import { BackLink } from "@/components/ui/BackLink";
import { ButtonLink } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";

export const metadata: Metadata = { title: "Guess the move" };

async function Guess({ searchParams }: { searchParams: Promise<{ ref?: string; side?: string }> }) {
  const q = await searchParams;
  if (!q.ref || !/^\d+-\d+$/.test(q.ref))
    return (
      <div className="page page-read">
        <PageHeader back={<BackLink href="/games/masters" label="Guess the move" />} title="Guess the move" />
        <div className="mt-6">
          <EmptyState
            title="Pick a game first"
            body="Choose a master game to play through."
            action={
              <ButtonLink href="/games/masters" variant="primary">
                Choose a game
              </ButtonLink>
            }
          />
        </div>
      </div>
    );
  const side = q.side === "black" ? "black" : "white";
  return <GuessTheMove key={`${q.ref}-${side}`} gameRef={q.ref} side={side} />;
}

/** Guess the move through a game from your reference databases (PLAN-3 phase 26). */
export default function Page({ searchParams }: { searchParams: Promise<{ ref?: string; side?: string }> }) {
  return (
    <Suspense fallback={<BoardPageSkeleton />}>
      <Guess searchParams={searchParams} />
    </Suspense>
  );
}

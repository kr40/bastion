import type { Metadata } from "next";
import { Suspense } from "react";
import { BoardPageSkeleton } from "@/components/board/BoardPageSkeleton";
import { GamePage } from "@/components/game/GamePage";

export const metadata: Metadata = { title: "Game review" };

// The shell of the route is prerendered from one placeholder; the game itself is read per request.
export function generateStaticParams() {
  return [{ id: "none" }];
}

type Params = Promise<{ id: string }>;
type Search = Promise<{ ply?: string; from?: string }>;

/** A game of "Reviewed games" on the game page, at an address under Databases so the menu stays there (PLAN-8, step 1). */
async function Game({ params, searchParams }: { params: Params; searchParams: Search }) {
  const { id } = await params;
  const q = await searchParams;
  return <GamePage id={id} ply={q.ply} from={q.from} home={{ href: "/games/databases/mine/reviewed", label: "Reviewed games" }} />;
}

export default function Page({ params, searchParams }: { params: Params; searchParams: Search }) {
  return (
    <Suspense fallback={<BoardPageSkeleton />}>
      <Game params={params} searchParams={searchParams} />
    </Suspense>
  );
}

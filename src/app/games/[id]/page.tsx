import type { Metadata } from "next";
import { Suspense } from "react";
import { BoardPageSkeleton } from "@/components/board/BoardPageSkeleton";
import { GamePage } from "@/components/game/GamePage";
import { tuesdayGame } from "@/data/sample/games";

export function generateStaticParams() {
  return [{ id: tuesdayGame.id }];
}

export const metadata: Metadata = { title: "Game review" };

async function Game({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ply?: string; from?: string }> }) {
  const { id } = await params;
  const q = await searchParams;
  return <GamePage id={id} ply={q.ply} from={q.from} />;
}

export default function Page({ params, searchParams }: PageProps<"/games/[id]">) {
  return (
    <Suspense fallback={<BoardPageSkeleton />}>
      <Game params={params} searchParams={searchParams as Promise<{ ply?: string; from?: string }>} />
    </Suspense>
  );
}

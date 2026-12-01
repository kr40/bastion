import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { BoardPageSkeleton } from "@/components/board/BoardPageSkeleton";
import { GameStory } from "@/components/learn/GameStory";
import { FAMOUS_GAMES, famousGame } from "@/data/famous-games";
import { getProgress } from "@/server/lessons";

export function generateStaticParams() {
  return FAMOUS_GAMES.map((g) => ({ id: g.id }));
}

export async function generateMetadata({ params }: PageProps<"/learn/games/[id]">): Promise<Metadata> {
  const { id } = await params;
  return { title: famousGame(id)?.title ?? "A famous game" };
}

async function Game({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const game = famousGame(id);
  if (!game) notFound();
  await connection();
  const done = ((await getProgress().catch(() => ({}) as Record<string, string[]>))["famous-games"] ?? []).includes(id);
  // The game that follows it in time.
  const byYear = [...FAMOUS_GAMES].sort((a, b) => a.year - b.year);
  const next = byYear[byYear.findIndex((g) => g.id === id) + 1] ?? null;
  return <GameStory key={id} game={game} wasDone={done} next={next ? { id: next.id, title: next.title } : null} />;
}

/** One famous game, played through with every move explained (PLAN-7, "Games you must know"). */
export default function Page({ params }: PageProps<"/learn/games/[id]">) {
  return (
    <Suspense fallback={<BoardPageSkeleton />}>
      <Game params={params} />
    </Suspense>
  );
}

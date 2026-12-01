import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { BoardPageSkeleton } from "@/components/board/BoardPageSkeleton";
import { StrategyPlayer } from "@/components/train/StrategyPlayer";
import { STRATEGY_LESSONS, strategyLesson } from "@/data/strategy";

export function generateStaticParams() {
  return STRATEGY_LESSONS.map((l) => ({ id: l.id }));
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  return { title: strategyLesson(id)?.title ?? "Lesson" };
}

async function Lesson({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const lesson = strategyLesson(id);
  if (!lesson) notFound();
  const i = STRATEGY_LESSONS.indexOf(lesson);
  const next = STRATEGY_LESSONS[i + 1];
  return <StrategyPlayer key={id} lesson={lesson} next={next ? { id: next.id, title: next.title } : null} />;
}

/** One lesson of the middlegame and strategy course (PLAN-3 phase 25). */
export default function Page({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<BoardPageSkeleton />}>
      <Lesson params={params} />
    </Suspense>
  );
}

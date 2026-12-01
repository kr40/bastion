import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { BoardPageSkeleton } from "@/components/board/BoardPageSkeleton";
import { BasicsPlayer } from "@/components/train/BasicsPlayer";
import { courseItem, courseItems } from "@/data/endgames";

export function generateStaticParams() {
  return courseItems().map((x) => ({ id: x.item.id }));
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  return { title: courseItem(id)?.item.title ?? "Endgame" };
}

async function Exercise({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const x = courseItem(id);
  if (!x) notFound();
  const all = courseItems();
  const i = all.findIndex((y) => y.item.id === id);
  const next = all[i + 1];
  return (
    <BasicsPlayer
      key={id}
      item={x.item}
      section={x.section.title}
      slug="endgames"
      next={next ? { id: next.item.id, title: next.item.title, href: `/learn/endgames/${next.item.id}` } : null}
    />
  );
}

/** One exercise of the endgame course, played against the engine (PLAN-3 phase 24). */
export default function Page({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<BoardPageSkeleton />}>
      <Exercise params={params} />
    </Suspense>
  );
}

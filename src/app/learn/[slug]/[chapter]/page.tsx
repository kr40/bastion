import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { BoardPageSkeleton } from "@/components/board/BoardPageSkeleton";
import { ChapterPlayer } from "@/components/lesson/ChapterPlayer";
import { OPENINGS, openingBySlug } from "@/data/openings";

export function generateStaticParams() {
  return OPENINGS.flatMap((o) => o.chapters.map((c) => ({ slug: o.slug, chapter: c.id })));
}

export async function generateMetadata({ params }: PageProps<"/learn/[slug]/[chapter]">): Promise<Metadata> {
  const { slug, chapter } = await params;
  const o = openingBySlug(slug);
  const c = o?.chapters.find((x) => x.id === chapter);
  return { title: c && o ? `${c.title}, ${o.name}` : "Lesson" };
}

async function Lesson({ params }: { params: Promise<{ slug: string; chapter: string }> }) {
  const { slug, chapter } = await params;
  const o = openingBySlug(slug);
  const i = o?.chapters.findIndex((c) => c.id === chapter) ?? -1;
  if (!o || i < 0) notFound();
  return <ChapterPlayer key={`${slug}/${chapter}`} opening={o} chapter={o.chapters[i]} nextChapter={o.chapters[i + 1] ?? null} />;
}

export default function Page({ params }: PageProps<"/learn/[slug]/[chapter]">) {
  return (
    <Suspense fallback={<BoardPageSkeleton />}>
      <Lesson params={params} />
    </Suspense>
  );
}

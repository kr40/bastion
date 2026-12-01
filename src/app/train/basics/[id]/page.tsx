import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { BoardPageSkeleton } from "@/components/board/BoardPageSkeleton";
import { BasicsPlayer } from "@/components/train/BasicsPlayer";
import { BASICS_ITEMS, basicsItem, basicsSectionOf } from "@/data/basics";

export function generateStaticParams() {
  return BASICS_ITEMS.map((i) => ({ id: i.id }));
}

export async function generateMetadata({ params }: PageProps<"/train/basics/[id]">): Promise<Metadata> {
  const { id } = await params;
  return { title: basicsItem(id)?.title ?? "Basics" };
}

async function Item({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const item = basicsItem(id);
  const section = basicsSectionOf(id);
  if (!item || !section) notFound();
  const i = BASICS_ITEMS.indexOf(item);
  const next = BASICS_ITEMS[i + 1] ?? null;
  return <BasicsPlayer key={id} item={item} section={section.title} next={next ? { id: next.id, title: next.title } : null} />;
}

export default function Page({ params }: PageProps<"/train/basics/[id]">) {
  return (
    <Suspense fallback={<BoardPageSkeleton />}>
      <Item params={params} />
    </Suspense>
  );
}

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { BoardPageSkeleton } from "@/components/board/BoardPageSkeleton";
import { WarmUp } from "@/components/lesson/WarmUp";
import { OPENINGS, openingBySlug } from "@/data/openings";

export function generateStaticParams() {
  return OPENINGS.map((o) => ({ slug: o.slug }));
}

export async function generateMetadata({ params }: PageProps<"/learn/[slug]/warm-up">): Promise<Metadata> {
  const { slug } = await params;
  return { title: `Warm-up: ${openingBySlug(slug)?.name ?? "Opening"}` };
}

async function Run({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const o = openingBySlug(slug);
  if (!o) notFound();
  return <WarmUp opening={o} />;
}

export default function Page({ params }: PageProps<"/learn/[slug]/warm-up">) {
  return (
    <Suspense fallback={<BoardPageSkeleton />}>
      <Run params={params} />
    </Suspense>
  );
}

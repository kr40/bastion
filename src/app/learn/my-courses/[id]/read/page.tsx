import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { BoardPageSkeleton } from "@/components/board/BoardPageSkeleton";
import { BookReader } from "@/components/courses/BookReader";
import { bookSection } from "@/server/courses";

export const metadata: Metadata = { title: "Reading" };

export function generateStaticParams() {
  return [{ id: "none" }];
}

async function Read({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ s?: string }> }) {
  const [{ id }, { s }] = await Promise.all([params, searchParams]);
  await connection();
  const view = await bookSection(id, s ?? null);
  if (!view) notFound();
  // A new section is a new reader: its place in the text and on the board start again.
  return <BookReader key={view.section.id} view={view} />;
}

/** A book you own, read in the app with a board beside the text (PLAN-4 phase 35). */
export default function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ s?: string }> }) {
  return (
    <Suspense fallback={<BoardPageSkeleton />}>
      <Read params={params} searchParams={searchParams} />
    </Suspense>
  );
}

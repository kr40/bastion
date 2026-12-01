import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { ChapterLesson } from "@/components/courses/ChapterLesson";
import { chapterView } from "@/server/courses";

export const metadata: Metadata = { title: "My courses" };

// Courses are files on this computer, found at request time.
export function generateStaticParams() {
  return [{ id: "none", chapter: "none" }];
}

async function Chapter({ params }: { params: Promise<{ id: string; chapter: string }> }) {
  const { id, chapter } = await params;
  await connection();
  const view = await chapterView(id, chapter);
  if (!view) notFound();
  return <ChapterLesson view={view} />;
}

/** A chapter of one of your courses: its short lesson, then its exercises (PLAN-5). */
export default function Page({ params }: { params: Promise<{ id: string; chapter: string }> }) {
  return (
    <Suspense fallback={<div className="skeleton mx-auto h-96 w-full max-w-[900px]" />}>
      <Chapter params={params} />
    </Suspense>
  );
}

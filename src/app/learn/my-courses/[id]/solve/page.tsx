import type { Metadata } from "next";
import { Suspense } from "react";
import { BoardPageSkeleton } from "@/components/board/BoardPageSkeleton";
import { CourseSolver } from "@/components/courses/CourseSolver";

export const metadata: Metadata = { title: "Exercise" };

export function generateStaticParams() {
  return [{ id: "none" }];
}

async function Solve({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ n?: string }> }) {
  const [{ id }, { n }] = await Promise.all([params, searchParams]);
  const start = Number(n);
  return <CourseSolver courseId={id} start={Number.isInteger(start) && start > 0 ? start : 1} />;
}

/** Solving a course's exercises on the board (PLAN-4 phase 35). */
export default function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ n?: string }> }) {
  return (
    <Suspense fallback={<BoardPageSkeleton title="Exercise" back="My courses" />}>
      <Solve params={params} searchParams={searchParams} />
    </Suspense>
  );
}

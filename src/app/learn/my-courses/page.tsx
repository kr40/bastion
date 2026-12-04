import { AddPgnCourse } from "@/components/courses/AddPgnCourse";
import { ChevronRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { Why } from "@/components/ui/More";
import { PageHeader } from "@/components/ui/PageHeader";
import { ProgressBar } from "@/components/ui/Progress";
import { listCourses } from "@/server/courses";

export const metadata: Metadata = { title: "My courses" };

async function Body() {
  await connection();
  const courses = await listCourses();
  if (courses.length === 0) {
    return (
      <p className="mt-6 max-w-[65ch] text-body text-ink-soft">
        No courses added yet. Import a PGN course below, or drop a converted course into <span className="font-mono text-caption">data/courses</span> on the Bastion host.
      </p>
    );
  }
  return (
    <ul className="mt-6 divide-y divide-line overflow-hidden rounded-panel border border-line bg-surface">
      {courses.map((c) => (
        <li key={c.id}>
          {/* A row says what it is and how far you are: the name, who wrote it, and the progress drawn with its numbers. */}
          <Link href={`/learn/my-courses/${c.id}`} className="flex items-center gap-3 px-4 py-3.5 transition-colors hover:bg-surface-sunk sm:gap-4" title={`${c.authors}. ${c.publisher}.`}>
            <span className="flex min-w-0 flex-1 flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-body font-semibold">{c.title}</span>
                <span className="block truncate text-small text-ink-soft">{c.authors}</span>
              </span>
              {c.total > 0 ? (
                <ProgressBar done={c.solved} total={c.total} count label={`${c.solved} of ${c.total} exercises solved, ${c.clean} of them first try`} className="flex w-full max-w-[14rem] shrink-0 sm:w-56 sm:max-w-none" />
              ) : c.sections > 0 ? (
                <ProgressBar done={c.read} total={c.sections} count label={`${c.read} of ${c.sections} sections read`} className="flex w-full max-w-[14rem] shrink-0 sm:w-56 sm:max-w-none" />
              ) : null}
            </span>
            <ChevronRight aria-hidden className="size-5 shrink-0 text-ink-faint" />
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** My courses (PLAN-4 phase 35): material you bought, done inside the app. */
export default function Page() {
  return (
    <div className="page page-read">
      <PageHeader
        title="My courses"
        meta={
          <span className="flex flex-wrap items-center gap-2">
            Books and courses you own, as exercises to solve on the board.
            <Why label="About these courses">Each one was read from your own copy and is kept on the Bastion host only. Every answer was checked by the engine, and a chapter opens with a short lesson where the book has one.</Why>
          </span>
        }
      />
      <Suspense fallback={<div className="skeleton mt-6 h-48 w-full" />}>
        <Body />
      </Suspense>
      <div className="mt-8">
        <AddPgnCourse />
      </div>
    </div>
  );
}

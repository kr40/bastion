import { regionOrDefault } from "@/server/region";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { CourseList } from "@/components/path/CourseList";
import { BackLink } from "@/components/ui/BackLink";
import { ListSection } from "@/components/ui/LessonList";
import { More } from "@/components/ui/More";
import { PageHeader } from "@/components/ui/PageHeader";
import { ProgressBar } from "@/components/ui/Progress";
import { buildPath } from "@/server/path";

export const metadata: Metadata = { title: "Recommended courses" };

async function Body() {
  await connection();
  const [p, { country }] = await Promise.all([buildPath(), regionOrDefault()]);
  const all = p.levels.flatMap((l) => l.courses);
  const free = all.filter((c) => c.course.free).length;
  const owned = all.filter((c) => c.course.owned).length;
  return (
    <div className="mt-4 flex flex-col gap-8">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
        <ProgressBar done={all.filter((c) => c.done).length} total={all.length} count label={`${all.filter((c) => c.done).length} of ${all.length} ticked off`} className="flex min-w-48 max-w-sm flex-1" />
        <More label="What is listed">
          The best material outside the app for each milestone on your{" "}
          <Link href="/path" className="font-semibold text-brass-text underline-offset-2 hover:underline">
            road to 2000
          </Link>
          : {free} free video series, written courses and public-domain books{owned ? `, ${owned} you already own` : ""}, and {all.length - free - owned} books worth buying. Free ones are linked; books still under copyright show their price and aren&apos;t linked as files.
        </More>
      </div>
      {p.levels.map((l, i) => (
        <ListSection
          key={l.level.id}
          id={`c-${l.level.id}`}
          title={`${l.level.from} to ${l.level.to}: ${l.level.title}`}
          aside={i === p.current ? "your milestone now" : undefined}
          done={l.courses.filter((c) => c.done).length}
          total={l.courses.length}
        >
          <div className="mt-3">
            <CourseList courses={l.courses} country={country} />
          </div>
        </ListSection>
      ))}
    </div>
  );
}

/** Courses and books (PLAN-4 phase 33): outside material by milestone, free first. */
export default function Page() {
  return (
    <div className="page page-std">
      <PageHeader back={<BackLink href="/path" label="Road to 2000" />} title="Recommended courses" />
      <Suspense fallback={<div className="skeleton mt-6 h-96 w-full" />}>
        <Body />
      </Suspense>
    </div>
  );
}

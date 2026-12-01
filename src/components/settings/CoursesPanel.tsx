import { More } from "@/components/ui/More";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { coursesOnDisk } from "@/server/courses";
import { ROW_LINK } from "@/components/ui/Text";
import { CourseVideoFolder } from "./CourseVideoFolder";

async function List() {
  await connection();
  const info = await coursesOnDisk();
  return (
    <>
      {info.courses.length === 0 ? (
        <p className="text-small text-ink-soft">None yet.</p>
      ) : (
        <ul className="border-t border-line">
          {info.courses.map((c) => (
            <li key={c.id} className="border-b border-line py-2.5 text-small">
              <div className="flex flex-wrap items-baseline gap-x-4 gap-y-0.5">
                <Link href={`/learn/my-courses/${c.id}`} className={`min-w-0 flex-1 ${ROW_LINK}`}>
                  {c.title}
                </Link>
                <span className="tabular text-ink-soft">
                  {[c.sections ? `${c.sections} sections` : null, c.exercises ? `${c.exercises.toLocaleString("en-US")} exercises` : null, c.videos ? `${c.videos} videos` : null].filter(Boolean).join(", ")}
                </span>
                <span className="tabular w-20 text-right text-ink-soft">{c.megabytes} MB</span>
              </div>
              {c.videos > 0 && (
                <CourseVideoFolder courseId={c.id} initialDir={c.videoDir} initialFound={c.videoDirFound} initialOverride={c.videoDirOverride} />
              )}
            </li>
          ))}
        </ul>
      )}
      <dl className="mt-4 grid gap-3 text-small">
        <div>
          <dt className="text-ink-soft">Where they are kept</dt>
          <dd className="mt-0.5 break-all font-mono text-caption">{info.folder}</dd>
          <dd className="mt-0.5 max-w-[65ch] text-ink-soft">Kept on the Bastion host only, and never sent anywhere. Not in a backup file; your progress is.</dd>
          {info.workMegabytes > 0 && (
            <dd className="mt-0.5">
              <More label={`The unpacked pages: ${info.workMegabytes} MB`}>The pages used to build the courses are in the .work folder there. It can be deleted; a book is unpacked again if you re-import it.</More>
            </dd>
          )}
        </div>
        <div>
          <dt className="text-ink-soft">To add or rebuild one</dt>
          <dd className="mt-0.5 font-mono text-caption">npm run course:import -- list</dd>
          <dd className="mt-0.5 font-mono text-caption">npm run course:import -- &lt;book&gt; &quot;&lt;path to the PDF or course folder&gt;&quot;</dd>
          <dd className="mt-0.5 max-w-[65ch] text-ink-soft">Each book needs a short profile first (how its diagrams and solutions are printed); the ones listed by the first command are ready.</dd>
        </div>
      </dl>
    </>
  );
}

/** Settings: the courses that have been imported, where they live and how to add one (PLAN-4 phase 35). */
export function CoursesPanel() {
  return (
    <Suspense fallback={<div className="skeleton h-24 w-full" />}>
      <List />
    </Suspense>
  );
}

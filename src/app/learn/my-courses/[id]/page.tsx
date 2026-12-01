import { RemovePgnCourse } from "@/components/courses/RemovePgnCourse";
import { CheckCircle2, Circle } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { BackLink } from "@/components/ui/BackLink";
import { ButtonLink } from "@/components/ui/Button";
import { More, Why } from "@/components/ui/More";
import { PageHeader } from "@/components/ui/PageHeader";
import { ProgressBar } from "@/components/ui/Progress";
import { bookContents, courseOverview } from "@/server/courses";

export const metadata: Metadata = { title: "My courses" };

// Courses are files on this computer, found at request time.
export function generateStaticParams() {
  return [{ id: "none" }];
}

/** "187 to 216, 230, 295" from a sorted list of numbers. */
function ranges(numbers: number[]): string {
  const out: string[] = [];
  let start = numbers[0];
  let prev = numbers[0];
  for (const n of [...numbers.slice(1), Number.NaN]) {
    if (n === prev + 1) {
      prev = n;
      continue;
    }
    out.push(start === prev ? String(start) : prev === start + 1 ? `${start}, ${prev}` : `${start} to ${prev}`);
    start = n;
    prev = n;
  }
  return out.join(", ");
}

async function Course({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await connection();
  const o = await courseOverview(id);
  if (!o) notFound();
  const s = o.summary;
  const book = await bookContents(id);
  const reading = book?.find((b) => !b.read) ?? book?.[0];
  // A course whose lessons have no exercises of their own (videos, reading): the next one to open.
  // In a video course the lessons lead and the exercises follow; elsewhere only lessons without exercises count here.
  const video = s.videos > 0;
  const lessons = o.chapters.filter((c) => c.hasLesson && (video || c.total === 0));
  const nextLesson = lessons.find((c) => !c.read);
  const left = o.leftOut.reduce((n, l) => n + l.numbers.length, 0);
  return (
    <>
      <PageHeader back={<BackLink href="/learn/my-courses" label="My courses" />} title={s.title} meta={s.authors} />
      <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-3">
        {!book && video && nextLesson && (
          <ButtonLink href={`/learn/my-courses/${s.id}/chapter/${nextLesson.id}`} variant={video ? "primary" : "secondary"}>
            {lessons.some((c) => c.read) ? `Next lesson: ${nextLesson.title}` : "Start the lessons"}
          </ButtonLink>
        )}
        {s.total === 0 ? null : s.next !== null ? (
          <ButtonLink href={`/learn/my-courses/${s.id}/solve?n=${s.next}`} variant={video && nextLesson ? "secondary" : "primary"}>
            {s.solved === 0 ? (video ? "Start the exercises" : "Start") : `Continue at exercise ${s.next}`}
          </ButtonLink>
        ) : (
          <ButtonLink href={`/learn/my-courses/${s.id}/solve?n=1`} variant="primary">
            Go through it again
          </ButtonLink>
        )}
        {reading && (
          <ButtonLink href={`/learn/my-courses/${s.id}/read?s=${reading.id}`} variant={s.total === 0 ? "primary" : "secondary"}>
            {book!.some((b) => b.read) ? "Keep reading" : "Start reading"}
          </ButtonLink>
        )}
        {!book && !video && nextLesson && (
          <ButtonLink href={`/learn/my-courses/${s.id}/chapter/${nextLesson.id}`} variant={video ? "primary" : "secondary"}>
            {lessons.some((c) => c.read) ? `Next lesson: ${nextLesson.title}` : "Start the lessons"}
          </ButtonLink>
        )}
        {s.total > 0 && <ProgressBar done={s.solved} total={s.total} count label={`${s.solved} of ${s.total} exercises solved, ${s.clean} of them first try`} className="flex min-w-48 max-w-sm flex-1" />}
      </div>
      {o.chapters.length > 0 && <h2 className="mt-8 text-h3">Chapters</h2>}
      <ol className={o.chapters.length > 0 ? "mt-3 overflow-hidden rounded-panel border border-line bg-surface divide-y divide-line" : "hidden"}>
        {o.chapters.map((c, i) => {
          const done = c.total > 0 ? c.solved === c.total : c.hasLesson && c.read;
          const href = c.hasLesson ? `/learn/my-courses/${s.id}/chapter/${c.id}` : c.total > 0 ? `/learn/my-courses/${s.id}/solve?n=${c.next ?? c.first}` : null;
          const row = (
            <>
              {done ? <CheckCircle2 aria-label="Finished" className="size-4.5 shrink-0 text-good" /> : <Circle aria-label={c.solved > 0 ? "Started" : "Not started"} className={`size-4.5 shrink-0 ${c.solved > 0 ? "text-brass" : "text-ink-faint"}`} />}
              <span className="min-w-0 flex-1 truncate text-body font-semibold">
                {i + 1}. {c.title}
              </span>
              {c.total > 0 ? (
                <ProgressBar done={c.solved} total={c.total} count tone={done ? "good" : "brass"} label={`${c.solved} of ${c.total} solved`} className="flex w-32 shrink-0 sm:w-44" />
              ) : c.hasLesson ? (
                <span className="shrink-0 text-small text-ink-soft">{c.read ? "Opened" : "Lesson"}</span>
              ) : (
                <span className="shrink-0 text-small text-ink-soft">Not in the app</span>
              )}
            </>
          );
          const part = c.part && c.part !== o.chapters[i - 1]?.part ? c.part : null;
          return (
            <li key={c.id} title={c.goal}>
              {part && (
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 border-b border-line bg-surface-sunk/60 px-3.5 py-2 text-caption font-semibold text-ink-soft">
                  {part}
                  {o.parts[part]?.length > 0 && (
                    <Why label={`About ${part}`}>
                      {o.parts[part].map((t, k) => (
                        <span key={k} className="mb-1 block font-normal">
                          {t}
                        </span>
                      ))}
                    </Why>
                  )}
                </div>
              )}
              {href ? (
                <Link href={href} className="flex items-center gap-3 px-3.5 py-2.5 transition-colors hover:bg-surface-sunk">
                  {row}
                </Link>
              ) : (
                <div className="flex items-center gap-3 px-3.5 py-2.5 text-ink-soft">{row}</div>
              )}
            </li>
          );
        })}
      </ol>
      {book && (
        <>
          <h2 className="mt-8 text-h3">The guidebook</h2>
          <ol className="mt-3 divide-y divide-line overflow-hidden rounded-panel border border-line bg-surface">
            {book.map((b) => (
              <li key={b.id}>
                <Link href={`/learn/my-courses/${s.id}/read?s=${b.id}`} className="flex items-center gap-3 px-3.5 py-2.5 transition-colors hover:bg-surface-sunk">
                  {b.read ? <CheckCircle2 aria-label="Read" className="size-4.5 shrink-0 text-good" /> : <Circle aria-label="Not read yet" className="size-4.5 shrink-0 text-ink-faint" />}
                  <span className="min-w-0 flex-1 truncate text-body font-semibold">{b.title}</span>
                  {b.exercises > 0 && <ProgressBar done={b.solved} total={b.exercises} count label={`${b.solved} of ${b.exercises} exercises solved`} className="flex w-32 shrink-0 sm:w-44" />}
                </Link>
              </li>
            ))}
          </ol>
        </>
      )}
      {left > 0 && (
        <More label={`Not in the app: ${left} ${left === 1 ? "exercise" : "exercises"}`} className="mt-6">
          <ul className="flex flex-col gap-1.5">
            {o.leftOut.map((l) => (
              <li key={l.why}>
                <span className="tabular text-ink">{ranges(l.numbers)}</span>: {l.why.replace(/^These/, "these").replace(/\.$/, "")}.
              </li>
            ))}
          </ul>
        </More>
      )}
      {s.id.startsWith("pgn-") && (
        <p className="mt-10">
          <RemovePgnCourse id={s.id} />
        </p>
      )}
    </>
  );
}

/** One course you own: its chapters and where you are (PLAN-4 phase 35). */
export default function Page({ params }: { params: Promise<{ id: string }> }) {
  return (
    <div className="page page-read">
      <Suspense
        fallback={
          <>
            <BackLink href="/learn/my-courses" label="My courses" />
            <div className="skeleton mt-4 h-96 w-full" />
          </>
        }
      >
        <Course params={params} />
      </Suspense>
    </div>
  );
}

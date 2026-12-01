import { regionOrDefault } from "@/server/region";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { Check, Circle } from "lucide-react";
import { CourseList } from "@/components/path/CourseList";
import { Disclosure } from "@/components/ui/Disclosure";
import { RowTag } from "@/components/ui/LessonList";
import { More, Why } from "@/components/ui/More";
import { PageHeader } from "@/components/ui/PageHeader";
import { Pips, ProgressBar, ProgressRing } from "@/components/ui/Progress";
import { LEVELS, MILESTONES } from "@/data/path";
import { type LevelState, type PathRating, buildPath } from "@/server/path";

export const metadata: Metadata = { title: "Road to 2000" };

const START = LEVELS[0].from;
const END = LEVELS.at(-1)!.to;
const at = (rating: number) => Math.max(0, Math.min(100, ((rating - START) / (END - START)) * 100));

/** The road itself: 700 to 2000 with each milestone marked and your rating placed on it. */
function Road({ rating, levels, current }: { rating: PathRating; levels: LevelState[]; current: number }) {
  const marks = [START, ...LEVELS.map((l) => l.to)];
  const now = rating.now;
  return (
    <div
      role="img"
      aria-label={
        now === null
          ? `The road runs from ${START} to ${END}. No rated games yet, so your rating isn't on it.`
          : `Your ${rating.speed} rating is ${now}, on a road from ${START} to ${END}. You're on milestone ${current + 1}, ${levels[current].level.from} to ${levels[current].level.to}.`
      }
      className="relative mt-6 pb-8 pt-9"
    >
      <div className="relative h-2 rounded-full bg-surface-sunk">
        {/* Milestones behind you, then the stretch your rating has covered. */}
        {now !== null && <div className="absolute inset-y-0 left-0 rounded-full bg-brass" style={{ width: `${at(now)}%` }} />}
        {marks.map((m) => (
          <span key={m} aria-hidden className={`absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-paper ${now !== null && now >= m ? "bg-brass" : "bg-line-strong"}`} style={{ left: `${at(m)}%` }} />
        ))}
        {now !== null && (
          <span aria-hidden className="absolute bottom-full mb-2 -translate-x-1/2 whitespace-nowrap rounded-control bg-ink px-2 py-0.5 text-caption font-semibold text-paper" style={{ left: `${Math.max(4, Math.min(96, at(now)))}%` }}>
            You: {now}
          </span>
        )}
      </div>
      <div aria-hidden className="relative mt-2 h-5">
        {marks.map((m, i) => (
          <span key={m} className={`tabular absolute -translate-x-1/2 text-caption ${i === 0 ? "translate-x-0" : ""} ${i === marks.length - 1 ? "-translate-x-full" : ""} ${m === levels[current].level.to ? "font-semibold text-ink" : "text-ink-soft"}`} style={{ left: `${at(m)}%` }}>
            {m}
          </span>
        ))}
      </div>
    </div>
  );
}

function Checklist({ l }: { l: LevelState }) {
  return (
    <ul className="mt-2 border-t border-line">
      {l.items.map(({ item, done, need, complete }) => (
        <li key={item.label} className="flex items-center gap-3 border-b border-line py-2 text-small">
          {complete ? <Check aria-hidden className="size-4 shrink-0 text-good" /> : <Circle aria-hidden className="size-3.5 shrink-0 text-ink-faint" />}
          <Link href={item.href} className={`min-w-0 flex-1 underline-offset-2 hover:underline ${complete ? "text-ink-soft" : "font-semibold"}`}>
            {item.label}
            <span className="sr-only">{complete ? ", done" : ""}</span>
          </Link>
          <ProgressBar done={Math.min(done, need)} total={need} count tone={complete ? "good" : "brass"} label={`${done} of ${need}`} className="flex w-32 shrink-0 sm:w-40" />
        </li>
      ))}
    </ul>
  );
}

function Tests({ l }: { l: LevelState }) {
  return (
    <ul className="mt-2 border-t border-line">
      {l.tests.map((t) => (
        <li key={t.test.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-line py-2 text-small">
          {t.passed ? <Check aria-hidden className="size-4 shrink-0 text-good" /> : <Circle aria-hidden className="size-3.5 shrink-0 text-ink-faint" />}
          <span className={`min-w-0 flex-1 basis-40 ${t.passed ? "text-ink-soft" : "font-semibold"}`} title={t.status ?? "Not tried yet."}>
            {t.test.title}
            <span className="sr-only">{t.passed ? ", passed" : ", not passed yet"}</span>
          </span>
          <Link href={t.href} className="shrink-0 font-semibold text-brass-text underline-offset-2 hover:underline">
            {["mate", "safety", "repertoire"].includes(t.test.kind) ? (t.passed ? "Take it again" : "Take the test") : t.passed ? "See the record" : "Where it's earned"}
          </Link>
          <Why label={`About the test: ${t.test.title}`}>
            {t.test.detail} {t.status ?? "Not tried yet."}
          </Why>
        </li>
      ))}
    </ul>
  );
}

/** Where a milestone stands, in one sentence: study and rating are told apart. It is what the drawn version says to a screen reader, and its tooltip. */
function standing(l: LevelState, rating: number | null): string {
  if (l.reached) return "Reached: you know it and your rating is there.";
  if (l.studied) return `You've done the study. Your rating needs ${l.level.to - (rating ?? 0)} more points to get to ${l.level.to}.`;
  if (l.ratingReached) return `Your rating is past ${l.level.to}, ahead of the study: ${l.checklist}% of the checklist and ${l.tests.filter((t) => t.passed).length} of ${l.tests.length} tests are done. Fill the gaps so the rating holds.`;
  return `${l.checklist}% of the checklist, ${l.tests.filter((t) => t.passed).length} of ${l.tests.length} tests${rating !== null ? `, and ${Math.max(0, l.level.to - rating)} rating points to go` : ""}.`;
}

/** The same, drawn: a ring for the checklist, pips for the skill tests, and the rating points still to go. */
function Standing({ l, rating, small = false }: { l: LevelState; rating: number | null; small?: boolean }) {
  const passed = l.tests.filter((t) => t.passed).length;
  return (
    <span className="flex flex-wrap items-center gap-x-5 gap-y-2 text-small text-ink-soft" title={standing(l, rating)}>
      {l.reached && <RowTag tone="good">Reached</RowTag>}
      <span className="flex items-center gap-2">
        <ProgressRing percent={l.checklist} size={small ? 34 : 44} tone={l.checklist >= 100 ? "good" : "brass"} label={`${l.checklist}% of the checklist done`} />
        {!small && "Checklist"}
      </span>
      {l.tests.length > 0 && (
        <span className="flex items-center gap-2">
          <Pips on={passed} total={l.tests.length} label={`${passed} of ${l.tests.length} skill tests passed`} />
          {!small && "Skill tests"}
        </span>
      )}
      {!l.level.beyond && rating !== null && !l.ratingReached && <span className="tabular">{l.level.to - rating} points to go</span>}
      {!l.reached && l.ratingReached && !l.level.beyond && <span>Rating there</span>}
    </span>
  );
}

function Milestone({ l, index, rating, open, country }: { l: LevelState; index: number; rating: number | null; open: boolean; country: string }) {
  const know = (
    <ul className="flex list-disc flex-col gap-1.5 pl-5 text-small text-ink">
      {l.level.know.map((k) => (
        <li key={k}>{k}</li>
      ))}
    </ul>
  );
  const body = (
    <>
      <div className="mt-5 grid gap-x-10 gap-y-6 lg:grid-cols-2">
        <section aria-labelledby={`${l.level.id}-list`}>
          <h3 id={`${l.level.id}-list`} className="text-body font-semibold">
            In the app
          </h3>
          <Checklist l={l} />
        </section>
        <section aria-labelledby={`${l.level.id}-tests`}>
          <h3 id={`${l.level.id}-tests`} className="text-body font-semibold">
            Skill tests
          </h3>
          <Tests l={l} />
        </section>
      </div>
      <div className="mt-5 flex flex-col gap-2">
        <More label={l.level.beyond ? "What to work on" : `What to know by ${l.level.to}`}>{know}</More>
        <More label={`Courses and books for this level (${l.courses.length})`}>
          <div className="mt-1 max-w-none">
            <CourseList courses={l.courses} country={country} />
          </div>
        </More>
      </div>
    </>
  );
  if (open)
    return (
      <section aria-labelledby={`${l.level.id}-heading`} className="rounded-panel border border-line-strong bg-surface px-6 py-5">
        <p className="text-small text-ink-soft">{l.level.beyond ? `After the road: ${l.level.from} and up` : `Milestone ${index + 1} of ${MILESTONES}: ${l.level.from} to ${l.level.to}`}</p>
        <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1">
          <h2 id={`${l.level.id}-heading`} className="font-display text-h2 leading-tight">
            {l.level.title}
          </h2>
          <Why label="Why this milestone">{l.level.why}</Why>
        </div>
        <div className="mt-3">
          <Standing l={l} rating={rating} />
        </div>
        {body}
      </section>
    );
  return (
    <Disclosure
      title={l.level.beyond ? l.level.title : `${l.level.from} to ${l.level.to}: ${l.level.title}`}
      meta={<Standing l={l} rating={rating} small />}
    >
      <p className="max-w-[72ch] text-small text-ink-soft">{l.level.why}</p>
      {body}
    </Disclosure>
  );
}

async function Body() {
  await connection();
  const [p, { country }] = await Promise.all([buildPath(), regionOrDefault()]);
  const cur = p.levels[p.current];
  const now = p.rating.now;
  return (
    <div className="mt-6 flex flex-col gap-8">
      <div className="rounded-panel border border-line bg-surface px-5 pb-4 pt-2">
        <Road rating={p.rating} levels={p.levels} current={p.current} />
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-body">
          {p.next ? (
            <>
              Next:
              <Link href={p.next.href} className="font-semibold text-brass-text underline-offset-2 hover:underline">
                {p.next.label}
              </Link>
            </>
          ) : (
            <span className="text-small text-ink-soft">{now === null ? "Import your Chess.com games and your rating appears on the road." : "How the road is measured"}</span>
          )}
          <Why label="How the road is measured">
            {now === null
              ? "Import your Chess.com games and your rating appears on the road."
              : `Measured by your Chess.com ${p.rating.speed?.toLowerCase()} rating, from your latest game${p.rating.others.length ? ` (${p.rating.others.map((o) => `${o.speed.toLowerCase()} ${o.rating}`).join(", ")})` : ""}.`}{" "}
            A milestone is reached when you&apos;ve done its study and your rating has got there. Either can run ahead of the other.
          </Why>
        </div>
      </div>

      <Milestone l={cur} index={p.current} rating={now} open country={country} />

      <section aria-labelledby="all-heading">
        <h2 id="all-heading" className="text-h3">
          The other milestones
        </h2>
        <div className="mt-3 flex flex-col gap-3">{p.levels.map((l, i) => (i === p.current ? null : <Milestone key={l.level.id} l={l} index={i} rating={now} open={false} country={country} />))}</div>
      </section>
    </div>
  );
}

/** The road to 2000 (PLAN-4 phase 33): five milestones tied to your Chess.com rating, each with what to know, a checklist, skill tests and outside courses. */
export default function Page() {
  return (
    <div className="page page-std">
      <PageHeader title="Road to 2000" />
      <Suspense fallback={<div className="skeleton mt-6 h-96 w-full" />}>
        <Body />
      </Suspense>
    </div>
  );
}

import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { ButtonLink } from "@/components/ui/Button";
import { ListRow, ListRows, ListSection, ListTop, RowTag } from "@/components/ui/LessonList";
import { SectionTabs } from "@/components/ui/SectionTabs";
import { PageHeader } from "@/components/ui/PageHeader";
import { LESSON_FOR_KIND, STRATEGY_GROUPS, STRATEGY_LESSONS } from "@/data/strategy";
import { buildInsights } from "@/server/insights";
import { getProgress } from "@/server/lessons";

export const metadata: Metadata = { title: "Middlegame and strategy" };

/** The lessons, with the one that fits your commonest kind of mistake marked (PLAN-3 phase 25). */
async function Lessons() {
  await connection();
  const [progress, insights] = await Promise.all([getProgress(), buildInsights().catch(() => null)]);
  const done = new Set(progress["strategy"] ?? []);
  const worst = insights?.mistakes.find((m) => LESSON_FOR_KIND[m.kind]);
  const forYou = worst ? LESSON_FOR_KIND[worst.kind] : null;
  // What to open next: the lesson for your commonest mistake if it is not done, otherwise the first one left.
  const next = STRATEGY_LESSONS.find((l) => l.id === forYou && !done.has(l.id)) ?? STRATEGY_LESSONS.find((l) => !done.has(l.id));
  return (
    <>
      <ListTop next={next ? { href: `/learn/strategy/${next.id}`, label: `Continue: ${next.title}`, title: next.summary } : null} done={done.size} total={STRATEGY_LESSONS.length} />
      {STRATEGY_GROUPS.map((g) => {
        const lessons = STRATEGY_LESSONS.filter((l) => l.group === g.id);
        if (lessons.length === 0) return null;
        return (
          <ListSection key={g.id} id={`strategy-${g.id}`} title={g.title} done={lessons.filter((l) => done.has(l.id)).length} total={lessons.length} about={g.blurb} className="mt-8">
            <ListRows>
              {lessons.map((l) => (
                <ListRow
                  key={l.id}
                  href={`/learn/strategy/${l.id}`}
                  state={done.has(l.id) ? "done" : "new"}
                  title={l.title}
                  tag={l.id === forYou ? <RowTag title="The lesson for the kind of mistake you make most often, from Insights">For your games</RowTag> : undefined}
                  meta={`${l.steps.length} ${l.steps.length === 1 ? "step" : "steps"}`}
                  minutes={l.minutes}
                  about={l.id === forYou ? `${l.summary} This is the lesson for the kind of mistake you make most often, from Insights.` : l.summary}
                />
              ))}
            </ListRows>
          </ListSection>
        );
      })}
    </>
  );
}

export default function Page() {
  return (
    <div className="page page-std">
      <PageHeader
        title="Lessons"
        tabs={<SectionTabs of="/learn/everything" />}
        actions={
          <ButtonLink href="/train/concepts" variant="secondary">
            Key positions
          </ButtonLink>
        }
      />
      <Suspense fallback={<div className="skeleton mt-8 h-96 w-full" />}>
        <Lessons />
      </Suspense>
    </div>
  );
}

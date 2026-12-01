import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { ListRow, ListRows, ListSection, ListTop, type RowState } from "@/components/ui/LessonList";
import { Disclosure } from "@/components/ui/Disclosure";
import { SectionTabs } from "@/components/ui/SectionTabs";
import { PageHeader } from "@/components/ui/PageHeader";
import { GAMES_TO_COME, SYLLABUS_LEVELS, SYLLABUS_SUBJECTS, TO_COME, type SyllabusItem, syllabus } from "@/data/syllabus";
import { getProgress } from "@/server/lessons";

export const metadata: Metadata = { title: "Everything to learn" };

/** What each level means, in the ratings the Road to 2000 uses. */
const ABOUT: Record<(typeof SYLLABUS_LEVELS)[number], string> = {
  Beginner: "Up to about 1200.",
  Intermediate: "About 1200 to 1500.",
  Advanced: "About 1500 to 1800.",
  Master: "Above 1800.",
};

/** Every lesson in the app on one page, by level, with what is done drawn on each group (PLAN-7, part F). */
async function Everything() {
  await connection();
  const progress = await getProgress().catch(() => ({}) as Record<string, string[]>);
  const items = syllabus();
  // A famous game read to its last move is kept under "famous-games" (GameStory), the same mark the list of games shows.
  const doneIds = (slug: string) => new Set([...(progress[slug === "games" ? "famous-games" : slug] ?? []), ...(slug === "endgames" ? (progress["basics"] ?? []) : [])]);
  const state = (i: SyllabusItem): RowState => {
    const done = doneIds(i.slug);
    const n = i.ids.filter((id) => done.has(id)).length;
    return n === i.ids.length && n > 0 ? "done" : n > 0 ? "started" : "new";
  };
  // The famous games are read, not passed: a game you have read is ticked here as on its own list,
  // but the count at the top and "Continue" are about the lessons.
  const counted = items.filter((i) => i.subject !== "Games");
  const finished = counted.filter((i) => state(i) === "done").length;
  const next = counted.find((i) => state(i) !== "done");
  const toCome = TO_COME.filter((t) => t.names.length > 0);

  return (
    <>
      <ListTop next={next ? { href: next.href, label: `Continue: ${next.name}` } : null} done={finished} total={counted.length} unit="lessons" />
      <div className="mt-8 flex flex-col gap-6">
        {SYLLABUS_LEVELS.map((level) => {
          const atLevel = items.filter((i) => i.level === level);
          if (atLevel.length === 0) return null;
          const levelDone = atLevel.filter((i) => state(i) === "done").length;
          const content = (
            <div className="flex flex-col gap-8">
              {SYLLABUS_SUBJECTS.map((subject) => {
                const rows = atLevel.filter((i) => i.subject === subject);
                if (rows.length === 0) return null;
                return (
                  <ListSection key={subject} id={`all-${level}-${subject}`.toLowerCase().replace(/\s+/g, "-")} title={subject === "Games" ? "Famous games" : subject} done={rows.filter((i) => state(i) === "done").length} total={rows.length}>
                    <ListRows>
                      {rows.map((i) => (
                        <ListRow key={i.href} href={i.href} state={state(i)} title={i.name} />
                      ))}
                    </ListRows>
                  </ListSection>
                );
              })}
            </div>
          );
          if (level === "Beginner") {
            return (
              <div key={level} className="mt-2">
                <h2 className="text-h2">{level}</h2>
                <p className="mt-1 text-small text-ink-soft">{ABOUT[level]}</p>
                <div className="mt-5">{content}</div>
              </div>
            );
          }
          return (
            <Disclosure
              key={level}
              title={
                <span>
                  {level} <span className="ml-1.5 font-sans text-small font-normal text-ink-soft">{ABOUT[level]}</span>
                </span>
              }
              meta={`${atLevel.length} items${levelDone > 0 ? ` · ${levelDone} done` : ""}`}
            >
              {content}
            </Disclosure>
          );
        })}
      </div>

      {(toCome.length > 0 || GAMES_TO_COME > 0) && (
        <div className="mt-12">
          <h2 className="text-h2">Not in the app yet</h2>
          <p className="mt-1 max-w-[65ch] text-small text-ink-soft">
            Asked for in the plan and still to be written. Nothing here is hidden: when a lesson is added it leaves this list.
          </p>
          <div className="mt-5 flex flex-col gap-6">
            {toCome.map((t) => (
              <section key={t.subject} aria-label={`${t.subject}, still to come`}>
                <h3 className="text-h3">
                  {t.subject} <span className="tabular text-small font-normal text-ink-soft">{t.names.length}</span>
                </h3>
                <p className="mt-1.5 max-w-[80ch] text-small text-ink-soft">{t.names.join("; ")}.</p>
              </section>
            ))}
            {GAMES_TO_COME > 0 && (
              <section aria-label="Games, still to come">
                <h3 className="text-h3">
                  Famous games <span className="tabular text-small font-normal text-ink-soft">{GAMES_TO_COME}</span>
                </h3>
                <p className="mt-1.5 max-w-[80ch] text-small text-ink-soft">From the two lists of famous games the app is working through. The full list is in docs/FAMOUS-GAMES-LISTS.md.</p>
              </section>
            )}
          </div>
        </div>
      )}
    </>
  );
}

export default function Page() {
  return (
    <div className="page page-std">
      <PageHeader title="Lessons" tabs={<SectionTabs of="/learn/everything" />} />
      <Suspense
        fallback={
          <div className="mt-8 flex flex-col gap-3" aria-busy aria-label="Loading lessons">
            {Array.from({ length: 8 }, (_, i) => (
              <div key={i} className="skeleton h-12 w-full" />
            ))}
          </div>
        }
      >
        <Everything />
      </Suspense>
    </div>
  );
}

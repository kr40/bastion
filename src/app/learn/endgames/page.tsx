import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { ButtonLink } from "@/components/ui/Button";
import { ListRow, ListRows, ListSection, ListTop, RowTag, roundMinutes } from "@/components/ui/LessonList";
import { SectionTabs } from "@/components/ui/SectionTabs";
import { PageHeader } from "@/components/ui/PageHeader";
import { courseItems } from "@/data/endgames";
import { KIND_LABEL, courseProgress, endingsFromYourOpenings, orderSections } from "@/server/endgame-course";
import { deckCounts } from "@/server/training";
import { ROW_LINK } from "@/components/ui/Text";

export const metadata: Metadata = { title: "Endgames" };

/** What you have to do in an exercise, in a word and a colour. */
const GOAL = {
  mate: { label: "Mate", tone: "warn" },
  promote: { label: "Make a queen", tone: "plain" },
  win: { label: "Win", tone: "good" },
  draw: { label: "Hold the draw", tone: "bad" },
} as const;

/** The course, in the order your openings make most useful, with which endings they lead to (PLAN-3 phase 24). */
async function Course() {
  await connection();
  const [ends, done, concepts] = await Promise.all([endingsFromYourOpenings(), courseProgress(), deckCounts("concept")]);
  const sections = orderSections(ends.openings);
  const items = new Map(courseItems().map((x) => [x.item.id, x.item]));
  const total = items.size;
  // The first exercise not done, in the order the course is shown.
  const nextId = sections.flatMap((x) => x.items).find((id) => !done.has(id));

  return (
    <>
      <ListTop next={nextId ? { href: `/learn/endgames/${nextId}`, label: `Continue: ${items.get(nextId)!.title}` } : null} done={done.size} total={total} unit="exercises">
        {concepts.total > 0 && concepts.due + concepts.newAvailable > 0 && (
          <Link href="/train/concepts" className="inline-flex min-h-6 items-center text-small font-semibold text-brass-text underline-offset-2 hover:underline">
            {concepts.due + concepts.newAvailable} key positions to review
          </Link>
        )}
      </ListTop>

      <ListSection
        id="yours-heading"
        title="From your openings"
        className="mt-8"
        about="For the openings you play most: the strongest games in your databases that reach the same position after four moves, and which endgame they ended in, among those that ended in one. The course below is in the order these make most useful. Each ending opens a model game."
      >
        {!ends.available ? (
          <p className="mt-2 max-w-[65ch] text-small text-ink-soft">Add a reference database to see which endings your openings turn into.</p>
        ) : ends.openings.length === 0 ? (
          <p className="mt-2 max-w-[65ch] text-small text-ink-soft">Import your games to see which endings your openings turn into.</p>
        ) : (
          <ul className="mt-3 border-t border-line">
            {ends.openings.map((o) => (
              <li
                key={`${o.as}|${o.name}`}
                // The same columns in every row: the opening, then its three commonest endings, each cut short if it must be.
                className="grid items-center gap-x-5 gap-y-1 border-b border-line px-1 py-2.5 sm:grid-cols-[minmax(9rem,1.2fr)_minmax(0,3fr)]"
                title={o.endgames === 0 ? undefined : `${o.yours} of your games. From ${o.endgames.toLocaleString("en-GB")} endgames among ${o.games.toLocaleString("en-GB")} games${o.exact ? "" : ", the strongest first"}.`}
              >
                <span className="min-w-0 text-body leading-snug">
                  <span className="font-semibold">{o.name}</span>
                  <span className="whitespace-nowrap text-small text-ink-soft"> as {o.as === "white" ? "White" : "Black"}</span>
                </span>
                {o.endgames === 0 ? (
                  <span className="text-small text-ink-soft">No endgames found</span>
                ) : (
                  <span className="flex min-w-0 flex-wrap gap-x-4 gap-y-1 text-small">
                    {o.kinds.slice(0, 3).map((k) => {
                      const label = (
                        <>
                          {KIND_LABEL[k.kind].replace(/^./, (c) => c.toUpperCase())} <span className="tabular text-ink-soft">{Math.round(k.share * 100)}%</span>
                        </>
                      );
                      return k.examples[0] ? (
                        <Link
                          key={k.kind}
                          href={`/analysis?ref=${k.examples[0].db}-${k.examples[0].id}`}
                          className={`whitespace-nowrap ${ROW_LINK}`}
                          title={`${KIND_LABEL[k.kind]}, ${Math.round(k.share * 100)}%. A model game: ${k.examples[0].white} vs ${k.examples[0].black}${k.examples[0].year ? `, ${k.examples[0].year}` : ""}`}
                        >
                          {label}
                        </Link>
                      ) : (
                        <span key={k.kind} className="whitespace-nowrap">
                          {label}
                        </span>
                      );
                    })}
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
      </ListSection>

      <div className="mt-10 flex flex-col gap-10">
        {sections.map((s) => (
          <ListSection key={s.id} id={`eg-${s.id}`} title={s.title} done={s.items.filter((id) => done.has(id)).length} total={s.items.length} about={s.blurb}>
            <ListRows>
              {s.items.map((id) => {
                const item = items.get(id)!;
                return (
                  <ListRow
                    key={id}
                    href={`/learn/endgames/${id}`}
                    state={done.has(id) ? "done" : "new"}
                    title={item.title}
                    tag={<RowTag tone={GOAL[item.goal].tone}>{GOAL[item.goal].label}</RowTag>}
                    meta={`Within ${item.moves} moves`}
                    minutes={roundMinutes(Math.max(3, item.moves / 5))}
                    about={item.intro}
                  />
                );
              })}
            </ListRows>
          </ListSection>
        ))}
      </div>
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
        <Course />
      </Suspense>
    </div>
  );
}

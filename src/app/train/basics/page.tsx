import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { ListRow, ListRows, ListSection, ListTop, RowTag, roundMinutes } from "@/components/ui/LessonList";
import { SectionTabs } from "@/components/ui/SectionTabs";
import { PageHeader } from "@/components/ui/PageHeader";
import { BASICS, BASICS_ITEMS, type BasicsItem } from "@/data/basics";
import { TACTIC_LESSONS, type TacticLesson, tacticTitle } from "@/data/tactics";
import THEMES from "@/lib/training/themes.json";
import { getProgress } from "@/server/lessons";

export const metadata: Metadata = { title: "Checkmates and tactics" };

async function Sections() {
  await connection();
  const progress = await getProgress().catch(() => ({}) as Record<string, string[]>);
  return <SectionList done={progress["basics"] ?? []} tactics={progress["tactics"] ?? []} />;
}

const TACTIC_GROUPS = [
  { id: "tactic", title: "Tactics by theme", blurb: "What each tactic is, how to spot it in your own games, an example or two to play, then its puzzles." },
  { id: "idea", title: "Named ideas and methods", blurb: "The tactics with names of their own, from overloading to the windmill, and how to calculate. Easiest first." },
  { id: "mate", title: "Mates in one, two and three", blurb: "How to look for a mate, before the puzzles." },
  { id: "endgame", title: "Endgame themes", blurb: "The few rules that matter in each kind of ending. The endgame course has the exercises." },
] as const;

/** What kind of exercise a row is, in a word and a colour: the same colour means the same kind down the whole page. */
const KIND = {
  mate: { label: "Checkmate", tone: "warn" },
  endgame: { label: "Endgame", tone: "good" },
  safety: { label: "Safety", tone: "bad" },
} as const;

/** About how long each takes: a mate or a safety question a couple of minutes, an ending by its length, a lesson by its examples. */
const itemMinutes = (i: BasicsItem) => (i.kind === "endgame" ? roundMinutes(Math.max(3, i.moves / 5)) : i.kind === "mate" ? (i.again ? 3 : 2) : 2);
const lessonMinutes = (l: TacticLesson) => roundMinutes(4 + l.examples.length * 2);

/** The tactic lessons, grouped the way the puzzle list groups its themes. */
function TacticList({ done }: { done: string[] }) {
  return (
    <>
      {TACTIC_GROUPS.map((g, n) => {
        // A lesson with a name of its own is not a puzzle theme: those make a group of their own.
        const lessons = TACTIC_LESSONS.filter((l) => (l.title ? "idea" : THEMES.find((t) => t.key === l.theme)?.group) === g.id);
        return (
          <ListSection key={g.id} id={`tactics-${g.id}`} title={g.title} done={lessons.filter((l) => done.includes(l.theme)).length} total={lessons.length} about={g.blurb} className="scroll-mt-6">
            {/* The first group carries the anchor other pages link to. */}
            {n === 0 && <span id="tactics" />}
            <ListRows>
              {lessons.map((l) => (
                <ListRow
                  key={l.theme}
                  href={`/train/tactics/${l.theme}`}
                  state={done.includes(l.theme) ? "done" : "new"}
                  title={tacticTitle(l.theme)}
                  meta={`${l.level ? `${l.level}, ` : ""}${l.examples.length === 0 ? "to read" : `${l.examples.length} ${l.examples.length === 1 ? "example" : "examples"}`}`}
                  minutes={lessonMinutes(l)}
                  about={l.what}
                />
              ))}
            </ListRows>
          </ListSection>
        );
      })}
    </>
  );
}

function SectionList({ done, tactics }: { done: string[]; tactics: string[] }) {
  const nextItem = BASICS_ITEMS.find((i) => !done.includes(i.id));
  const nextLesson = TACTIC_LESSONS.find((l) => !tactics.includes(l.theme));
  const next = nextItem ? { href: `/train/basics/${nextItem.id}`, label: `Continue: ${nextItem.title}` } : nextLesson ? { href: `/train/tactics/${nextLesson.theme}`, label: `Continue: ${tacticTitle(nextLesson.theme)}` } : null;
  return (
    <>
      <ListTop
        next={next}
        done={BASICS_ITEMS.filter((i) => done.includes(i.id)).length + TACTIC_LESSONS.filter((l) => tactics.includes(l.theme)).length}
        total={BASICS_ITEMS.length + TACTIC_LESSONS.length}
        unit="exercises and lessons"
      />
      <div className="mt-8 flex flex-col gap-10">
        {BASICS.map((s) => {
          // The kind is tagged only where a section mixes kinds: a tag that is the same on every row says nothing.
          const mixed = new Set(s.items.map((i) => i.kind)).size > 1;
          return (
          <ListSection key={s.id} id={`basics-${s.id}`} title={s.title} done={s.items.filter((i) => done.includes(i.id)).length} total={s.items.length} about={s.blurb} className="scroll-mt-6">
            <ListRows>
              {s.items.map((i) => (
                <ListRow
                  key={i.id}
                  href={`/train/basics/${i.id}`}
                  state={done.includes(i.id) ? "done" : "new"}
                  title={i.title}
                  tag={mixed ? <RowTag tone={KIND[i.kind].tone}>{KIND[i.kind].label}</RowTag> : undefined}
                  meta={i.kind === "mate" ? `Mate in ${i.mateIn}` : i.kind === "endgame" ? { mate: "Mate", promote: "Make a queen", win: "Win", draw: "Hold the draw" }[i.goal] : i.ask === "yours" ? "What is loose?" : "What can you take?"}
                  minutes={itemMinutes(i)}
                  about={i.intro}
                />
              ))}
            </ListRows>
          </ListSection>
          );
        })}
        <TacticList done={tactics} />
      </div>
    </>
  );
}

/** Checkmates and tactics (PLAN-6, item 11): the same top, sections and rows as the other lists of lessons. */
export default function Page() {
  return (
    <div className="page page-std">
      <PageHeader title="Lessons" tabs={<SectionTabs of="/learn/everything" />} />
      <Suspense fallback={<SectionList done={[]} tactics={[]} />}>
        <Sections />
      </Suspense>
    </div>
  );
}

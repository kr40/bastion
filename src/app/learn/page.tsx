import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { Figurine } from "@/components/board/MoveText";
import { ListRow, ListRows, ListSection, ListTop, RowTag, roundMinutes } from "@/components/ui/LessonList";
import { Disclosure } from "@/components/ui/Disclosure";
import { SectionTabs } from "@/components/ui/SectionTabs";
import { PageHeader } from "@/components/ui/PageHeader";
import { ProgressBar } from "@/components/ui/Progress";
import { RememberList } from "@/components/ui/RememberList";
import { OPENINGS } from "@/data/openings";
import type { Category, Opening } from "@/lib/openings/types";
import { continueLearning, getProgress, type Progress } from "@/server/lessons";

export const metadata: Metadata = { title: "Openings" };

const RISK_TONE = { Sound: "good", Playable: "warn", Risky: "bad" } as const;
const THEORY_TONE = { Light: "text-good", Medium: "text-inaccuracy", Heavy: "text-blunder" } as const;

/** The three shelves (the owner: "so that I don't start learning what is way above my level"). */
const LEVELS = [
  { level: 1, title: "Beginner", about: "Short, natural lines with little to remember. Start here: any one of these is enough to build your games around." },
  { level: 2, title: "Intermediate", about: "More moves to know and sharper positions. Worth it once a beginner opening feels easy." },
  { level: 3, title: "Master", about: "Long lines where one slip costs the game, or positions that take experience to handle. Leave these for later." },
] as const;

/** What an opening is for: the filter above the list. */
const FOR: { id: Category; label: string }[] = [
  { id: "white", label: "As White" },
  { id: "vs-e4", label: "Against 1.e4" },
  { id: "vs-d4", label: "Against 1.d4" },
  { id: "vs-other", label: "Other first moves" },
  { id: "gambit", label: "Gambits" },
  { id: "trap", label: "Traps" },
];
const ORDER = FOR.map((f) => f.id);

/** About how long an opening takes: its moves and its lessons. */
const minutesOf = (o: Opening) => roundMinutes(o.chapters.reduce((n, c) => n + c.line.length, 0) / 4 + o.chapters.length);

function Catalogue({ progress, only }: { progress: Progress; only: Category | null }) {
  const pill = (current: boolean) =>
    `inline-flex h-9 items-center whitespace-nowrap rounded-full px-3.5 text-small font-semibold transition-colors sm:rounded-[5px] sm:px-3 ${
      current
        ? "border border-brass/60 bg-brass-wash text-ink sm:border-line-strong/80 sm:bg-surface sm:shadow-[var(--shadow-xs)]"
        : "border border-line bg-surface text-ink-soft sm:border-transparent sm:bg-transparent sm:hover:text-ink"
    }`;
  return (
    <>
      <nav aria-label="What the opening is for" className="mt-5">
        <ul className="no-scrollbar -mx-4 flex flex-nowrap gap-1.5 overflow-x-auto px-4 py-0.5 sm:mx-0 sm:inline-flex sm:max-w-full sm:flex-wrap sm:gap-0 sm:rounded-control sm:border sm:border-line sm:bg-surface-sunk sm:p-0.5">
          <li className="shrink-0">
            <Link href="/learn" aria-current={only === null ? "true" : undefined} className={pill(only === null)}>
              All
            </Link>
          </li>
          {FOR.filter((f) => OPENINGS.some((o) => o.category === f.id)).map((f) => (
            <li key={f.id} className="shrink-0">
              <Link href={`/learn?for=${f.id}`} aria-current={only === f.id ? "true" : undefined} className={pill(only === f.id)}>
                {f.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      <div className="mt-8 flex flex-col gap-8">
        {LEVELS.map((lv) => {
          const items = OPENINGS.filter((o) => o.difficulty === lv.level && (only === null || o.category === only)).sort((a, b) => ORDER.indexOf(a.category) - ORDER.indexOf(b.category));
          if (items.length === 0) return null;
          const finished = items.filter((o) => (progress[o.slug]?.length ?? 0) >= o.chapters.length).length;
          const rows = (
            <ListRows>
              {items.map((o) => {
                const done = progress[o.slug]?.length ?? 0;
                const total = o.chapters.length;
                const kind = o.category === "gambit" ? "gambit" : o.category === "trap" ? "trap" : null;
                return (
                  <ListRow
                    key={o.slug}
                    href={`/learn/${o.slug}`}
                    lead={
                      <span
                        title={o.side === "white" ? "You play White" : "You play Black"}
                        className="grid size-7 shrink-0 place-items-center rounded-[3px] text-[20px] leading-none"
                        style={{ background: o.side === "white" ? "var(--square-dark)" : "var(--square-light)" }}
                      >
                        <Figurine role="pawn" color={o.side} />
                      </span>
                    }
                    title={o.name}
                    tag={
                      o.risk ? (
                        <RowTag tone={RISK_TONE[o.risk]} title={`A ${kind ?? "line"} that is ${o.risk.toLowerCase()}: ${o.risk === "Sound" ? "it holds up against good play" : o.risk === "Playable" ? "fine at club level, though a prepared opponent can get the better of it" : "it works when they fall for it and costs something when they don't"}`}>
                          {o.risk}
                          {kind && only === null ? ` ${kind}` : ""}
                        </RowTag>
                      ) : undefined
                    }
                    meta={<span className={`font-semibold ${THEORY_TONE[o.theory]}`}>{o.theory} theory</span>}
                    minutes={minutesOf(o)}
                    right={<ProgressBar done={done} total={total} count tone={done === total ? "good" : "brass"} label={`${done} of ${total} lessons done`} className="flex w-24 sm:w-36" />}
                    about={`${o.style} ${o.theory} theory.`}
                  />
                );
              })}
            </ListRows>
          );
          if (lv.level === 1 || only !== null) {
            return (
              <ListSection key={lv.level} id={`level-${lv.level}`} title={lv.title} done={finished} total={items.length} about={lv.about}>
                {rows}
              </ListSection>
            );
          }
          return (
            <Disclosure
              key={lv.level}
              title={lv.title}
              meta={`${items.length} openings${finished > 0 ? ` · ${finished} done` : ""}`}
            >
              <p className="mb-3 text-small text-ink-soft">{lv.about}</p>
              {rows}
            </Disclosure>
          );
        })}
      </div>
    </>
  );
}

const categoryOf = (v: unknown): Category | null => (typeof v === "string" && ORDER.includes(v as Category) ? (v as Category) : null);
const CHAPTERS = OPENINGS.reduce((n, o) => n + o.chapters.length, 0);

async function WithProgress({ searchParams }: { searchParams: Promise<{ for?: string }> }) {
  await connection();
  const [progress, cont, q] = await Promise.all([getProgress().catch(() => ({}) as Progress), continueLearning().catch(() => null), searchParams]);
  const done = OPENINGS.reduce((n, o) => n + Math.min(o.chapters.length, progress[o.slug]?.length ?? 0), 0);
  return (
    <>
      <ListTop next={cont ? { href: `/learn/${cont.opening.slug}/${cont.next.id}`, label: `Continue the ${cont.opening.name}`, title: `Next: ${cont.next.title}` } : null} done={done} total={CHAPTERS} />
      <Catalogue progress={progress} only={categoryOf(q.for)} />
    </>
  );
}

/** Openings (PLAN-6, item 11): three shelves by level, each row with its side, its risk, how much theory it needs, how long it takes and how far you are. */
export default function LearnPage({ searchParams }: { searchParams: Promise<{ for?: string }> }) {
  return (
    <div className="page page-std">
      <PageHeader title="Lessons" tabs={<SectionTabs of="/learn/everything" />} />
      <Suspense fallback={null}>
        <RememberList name="learn" />
      </Suspense>
      <Suspense
        fallback={
          <div className="mt-6 flex flex-col gap-3" aria-busy aria-label="Loading openings">
            <div className="skeleton h-10 w-80 max-w-full" />
            {Array.from({ length: 8 }, (_, i) => (
              <div key={i} className="skeleton h-12 w-full" />
            ))}
          </div>
        }
      >
        <WithProgress searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { StateMark } from "@/components/ui/LessonList";
import { PageHeader } from "@/components/ui/PageHeader";
import { SectionTabs } from "@/components/ui/SectionTabs";
import { ShareBar } from "@/components/ui/Progress";
import { getDrills } from "@/server/habits";

export const metadata: Metadata = { title: "Drills" };

/** The five short drills in one place (PLAN-6 part A), each with your last result. */
async function List() {
  await connection();
  const d = await getDrills();
  const check = d.blunderCheck.at(-1);
  const calc = d.calculation.at(-1);
  const spot = d.spotMistake.at(-1);
  const pair = d.twoMoves.at(-1);
  const best = d.coords["find-white"] ?? 0;
  const coreRows = [
    { href: "/train/blunder-check", name: "Blunder check", about: "Find every capture and check before a piece gets left hanging.", last: check ? { part: check.perfect, whole: check.positions, says: "with everything found" } : null },
    { href: "/train/spot-the-mistake", name: "Spot the mistake", about: "Five moves from one of your games — find the one that went wrong.", last: spot ? { part: spot.right, whole: spot.asked, says: "found" } : null },
  ];
  const deeperRows = [
    { href: "/train/calculation", name: "Calculation", about: "Follow a line in your head and say where the pieces end up.", last: calc ? { part: calc.right, whole: calc.asked, says: "right" } : null },
    { href: "/train/two-moves", name: "Which move is better", about: "Compare two candidate moves in a position from your games.", last: pair ? { part: pair.right, whole: pair.asked, says: "right" } : null },
  ];
  const renderRow = (r: (typeof coreRows)[number]) => (
    <li key={r.href}>
      <Link href={r.href} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 transition-colors hover:bg-surface-sunk sm:flex-nowrap">
        <StateMark state={r.last ? "done" : "new"} />
        <span className="min-w-0 flex-1">
          <span className="block text-body font-semibold">{r.name}</span>
          <span className="block text-caption text-ink-soft">{r.about}</span>
        </span>
        {r.last ? <ShareBar part={r.last.part} whole={r.last.whole} count tone="good" label={`Last time: ${r.last.part} of ${r.last.whole} ${r.last.says}`} className="w-36 shrink-0" /> : <span className="shrink-0 text-small text-ink-soft">Not tried yet</span>}
      </Link>
    </li>
  );
  return (
    <div className="mt-6 flex flex-col gap-8">
      <section aria-labelledby="core-drills-heading">
        <h2 id="core-drills-heading" className="text-h3">
          Core habits
        </h2>
        <p className="mt-0.5 text-small text-ink-soft">The three quickest ways to cut out one-move blunders and see the board faster.</p>
        <ul className="mt-3 divide-y divide-line overflow-hidden rounded-panel border border-line bg-surface">
          {coreRows.map(renderRow)}
          <li>
            <Link href="/train/vision" className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 transition-colors hover:bg-surface-sunk sm:flex-nowrap">
              <StateMark state={Object.keys(d.coords).length ? "done" : "new"} />
              <span className="min-w-0 flex-1">
                <span className="block text-body font-semibold">Board vision</span>
                <span className="block text-caption text-ink-soft">Find squares by name in 30 seconds.</span>
              </span>
              <span className="tabular shrink-0 text-small text-ink-soft">{Object.keys(d.coords).length ? `Best: ${best} ${best === 1 ? "square" : "squares"}` : "Not tried yet"}</span>
            </Link>
          </li>
        </ul>
      </section>
      <section aria-labelledby="deeper-drills-heading">
        <h2 id="deeper-drills-heading" className="text-h3">
          Deeper thinking (1200+)
        </h2>
        <p className="mt-0.5 text-small text-ink-soft">Visualizing lines in your head and comparing two close moves.</p>
        <ul className="mt-3 divide-y divide-line overflow-hidden rounded-panel border border-line bg-surface">{deeperRows.map(renderRow)}</ul>
      </section>
    </div>
  );
}

export default function Page() {
  return (
    <div className="page page-read">
      <PageHeader title="Drills" tabs={<SectionTabs of="/train/drills" />} />
      <Suspense fallback={<div className="skeleton mt-6 h-64 w-full" />}>
        <List />
      </Suspense>
    </div>
  );
}

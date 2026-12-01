import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { Disclosure } from "@/components/ui/Disclosure";
import { StateMark } from "@/components/ui/LessonList";
import { Why } from "@/components/ui/More";
import { PageHeader } from "@/components/ui/PageHeader";
import { ShareBar } from "@/components/ui/Progress";
import { type SparPosition, fromLessons, fromYourGames, library } from "@/server/sparring";
import { ROW_LINK } from "@/components/ui/Text";

export const metadata: Metadata = { title: "Play it out" };

const GOAL = { win: "Win it", draw: "Save it", good: "Get a good game" } as const;

function playHref(p: SparPosition) {
  const q = new URLSearchParams({ fen: p.fen, side: p.side, spar: p.source, goal: p.goal, title: p.title });
  return `/train/practice?${q}`;
}

/** The first few are shown; the rest open in place, so a long history doesn't bury the next section. */
const SHOWN = 6;

function Row({ p }: { p: SparPosition }) {
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-line px-3.5 py-2.5 text-small transition-colors last:border-b-0 hover:bg-surface-sunk" title={p.chances !== undefined ? `Your chances at this point: ${p.chances}%` : undefined}>
      <StateMark state={p.successes > 0 ? "done" : p.plays ? "started" : "new"} />
      <span className="min-w-0 flex-1 basis-56 truncate">
        <span className="font-semibold">{p.title}</span>
        <span className="text-ink-soft"> as {p.side === "white" ? "White" : "Black"}</span>
      </span>
      {p.plays > 0 && <ShareBar part={p.successes} whole={p.plays} count tone="good" label={`${p.goal === "win" ? "Won" : "Held"} ${p.successes} of ${p.plays}`} className="w-28 shrink-0" />}
      <Link href={playHref(p)} className={ROW_LINK}>
        {GOAL[p.goal]}
      </Link>
    </li>
  );
}

function List({ items, empty }: { items: SparPosition[]; empty: string }) {
  if (items.length === 0) return <p className="mt-2 text-small text-ink-soft">{empty}</p>;
  return (
    <>
      <ul className="mt-2 overflow-hidden rounded-panel border border-line bg-surface">
        {items.slice(0, SHOWN).map((p) => (
          <Row key={p.source} p={p} />
        ))}
      </ul>
      {items.length > SHOWN && (
        <Disclosure title={`Show all ${items.length} positions`} variant="quiet" className="mt-2">
          <ul className="overflow-hidden rounded-panel border border-line bg-surface">
            {items.slice(SHOWN).map((p) => (
              <Row key={p.source} p={p} />
            ))}
          </ul>
        </Disclosure>
      )}
    </>
  );
}

async function Positions() {
  await connection();
  const [{ winIt, saveIt }, lessons, saved] = await Promise.all([fromYourGames(), fromLessons(), library()]);
  return (
    <div className="mt-6 flex flex-col gap-10">
      <section aria-labelledby="win-heading">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
          <h2 id="win-heading" className="text-h3">
            Win it
          </h2>
          <Why label="About Win it">From your games: the first moment you were clearly winning (90% or more) in a game you didn&apos;t win. Play it out against the engine at full strength until you convert it: full strength on purpose, so that winning it means something.</Why>
        </div>
        <List items={winIt} empty="None: you won every game where you were clearly winning." />
      </section>
      <section aria-labelledby="save-heading">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
          <h2 id="save-heading" className="text-h3">
            Save it
          </h2>
          <Why label="About Save it">From your games: the moment each one turned clearly lost (10% or less). Defend against the engine and see whether you can hold it.</Why>
        </div>
        <List items={saveIt} empty="None in your analyzed games." />
      </section>
      <section aria-labelledby="lessons-heading">
        <h2 id="lessons-heading" className="text-h3">
          From the endgame course
        </h2>
        <List items={lessons} empty="No lessons yet." />
      </section>
      <section aria-labelledby="saved-heading">
        <h2 id="saved-heading" className="text-h3">
          Your positions
        </h2>
        <List items={saved} empty="Positions you save from a review or the analysis board collect here." />
      </section>
    </div>
  );
}

/** Play it out (PLAN-3 phase 28): positions to play against the engine, each with its record. */
export default function Page() {
  return (
    <div className="page page-std">
      <PageHeader
        title="Play it out"
        meta="Positions to play against the engine: ones you were winning and didn't win, ones that turned against you, endings from the course, and any you saved."
      />
      <Suspense fallback={<div className="skeleton mt-6 h-96 w-full" />}>
        <Positions />
      </Suspense>
    </div>
  );
}

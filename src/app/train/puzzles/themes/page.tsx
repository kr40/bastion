import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { PuzzleModeButtons } from "@/components/train/PuzzleModes";
import { PageHeader } from "@/components/ui/PageHeader";
import { SectionTabs } from "@/components/ui/SectionTabs";
import { BASICS_ITEMS } from "@/data/basics";
import { tacticLesson } from "@/data/tactics";
import { PUZZLE_SECTIONS } from "@/lib/training/sections";
import THEMES from "@/lib/training/themes.json";
import { puzzleOpenings, puzzleStats, themeCounts } from "@/server/puzzles";
import { ROW_ACTION } from "@/components/ui/Text";

export const metadata: Metadata = { title: "Puzzle themes" };

/** The lesson that teaches a theme: a tactic lesson, or for a named mate its lesson in the basics track. */
function lessonFor(key: string): string | null {
  if (tacticLesson(key)) return `/train/tactics/${key}`;
  const mate = BASICS_ITEMS.find((i) => i.kind === "mate" && i.theme === key);
  return mate ? `/train/basics/${mate.id}` : null;
}

/**
 * Every puzzle theme in one place (PLAN-7), in the sections Lichess uses for the same themes: the
 * puzzles are theirs (the Lichess puzzle database, CC0), kept on this computer. Each theme says how
 * many puzzles the app holds, your rating on it once you have tried it, and has the way to its lesson;
 * the lesson has the way back.
 */
async function Themes() {
  await connection();
  const [counts, stats, openings] = await Promise.all([themeCounts(), puzzleStats(), puzzleOpenings().catch(() => [])]);
  const mine = new Map(stats.themes.map((t) => [t.key, t]));
  const yours = openings.filter((o) => o.yours).slice(0, 8);
  return (
    <>
      <p className="mt-3 max-w-[70ch] text-small text-ink-soft">
        <span className="tabular font-semibold text-ink">{stats.available.toLocaleString("en-US")}</span> puzzles from real games: the whole Lichess puzzle database, stored locally on the Bastion host.
        {stats.played > 0 && (
          <>
            {" "}
            Your rating: <span className="tabular font-semibold text-ink">{stats.rating}</span>
            {stats.provisional ? " (settling)" : ""}.
          </>
        )}
      </p>
      <PuzzleModeButtons />

      {yours.length > 0 && (
        <section aria-labelledby="sec-openings" className="mt-10">
          <h2 id="sec-openings" className="text-h3">
            From the openings you play
          </h2>
          <p className="mt-1 text-small text-ink-soft">
            Tactics that came up in games that began the way yours do.{" "}
            <Link href="/train/puzzles/openings" className="font-semibold text-brass-text underline-offset-2 hover:underline">
              Every opening
            </Link>
          </p>
          <ul className="mt-3 grid gap-x-10 border-t border-line sm:grid-cols-2">
            {yours.map((o) => (
              <li key={o.tag} className="flex items-center gap-3 border-b border-line py-2">
                <Link href={`/train/puzzles?opening=${encodeURIComponent(o.tag)}`} className="min-w-0 flex-1 truncate text-body font-semibold underline-offset-2 hover:underline">
                  {o.label}
                </Link>
                <span className="tabular shrink-0 text-small text-ink-soft">{o.puzzles.toLocaleString("en-US")}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {PUZZLE_SECTIONS.map((s) => (
        <section key={s.id} aria-labelledby={`sec-${s.id}`} className="mt-10">
          <h2 id={`sec-${s.id}`} className="text-h3">
            {s.label}
          </h2>
          <p className="mt-1 text-small text-ink-soft">{s.about}</p>
          <ul className="mt-3 grid gap-x-10 border-t border-line sm:grid-cols-2">
            {s.keys.map((key) => {
              const t = THEMES.find((x) => x.key === key);
              if (!t) return null;
              const lesson = lessonFor(key);
              const you = mine.get(key);
              return (
                <li key={key} className="flex items-center gap-3 border-b border-line py-2">
                  {/* The name is the way in; what the theme is, in a sentence, is its tooltip. */}
                  <Link href={`/train/puzzles?theme=${key}`} title={t.blurb} className="min-w-0 flex-1 truncate text-body font-semibold underline-offset-2 hover:underline">
                    {t.label}
                  </Link>
                  {you && (
                    <span className="tabular shrink-0 text-small font-semibold" title={`Your rating on this theme, over ${you.games} ${you.games === 1 ? "puzzle" : "puzzles"}`}>
                      {you.rating}
                    </span>
                  )}
                  <span className="tabular w-16 shrink-0 text-right text-small text-ink-soft" title="Puzzles of this theme in the app">
                    {(counts[key] ?? 0).toLocaleString("en-US")}
                  </span>
                  <span className="w-14 shrink-0 text-right text-small">
                    {lesson && (
                      <Link href={lesson} className={ROW_ACTION}>
                        Lesson
                      </Link>
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </>
  );
}

export default function Page() {
  return (
    <div className="page page-std">
      <PageHeader title="Puzzles" tabs={<SectionTabs of="/train/puzzles/themes" />} />
      <Suspense fallback={<div className="skeleton mt-6 h-96 w-full" />}>
        <Themes />
      </Suspense>
    </div>
  );
}

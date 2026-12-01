import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { OpeningPuzzleList } from "@/components/train/OpeningPuzzleList";
import { PuzzleModeButtons } from "@/components/train/PuzzleModes";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";
import { SectionTabs } from "@/components/ui/SectionTabs";
import { puzzleOpeningTree } from "@/server/puzzles";

export const metadata: Metadata = { title: "Puzzles by opening" };

/**
 * Puzzles by the opening they came out of: a page of its own, beside Themes, because there are
 * some hundred and fifty families and over a thousand variations. Lichess tags a puzzle with its
 * opening when the tactic comes in the first moves of the game, which is about one puzzle in five.
 */
async function Openings() {
  await connection();
  const openings = await puzzleOpeningTree().catch(() => []);
  if (openings.length === 0) {
    return (
      <div className="mt-8">
        <EmptyState title="No puzzles yet" body="The puzzle collection hasn't been imported yet. Import it from Settings -> Updates or run npm run puzzles:import." />
      </div>
    );
  }
  const total = openings.reduce((n, o) => n + o.puzzles, 0);
  return (
    <>
      <p className="mt-3 max-w-[70ch] text-small text-ink-soft">
        <span className="tabular font-semibold text-ink">{total.toLocaleString("en-US")}</span> puzzles that came out of a known opening, in {openings.length} openings. They are the tactics that opening really leads to, so the
        ones from your own openings are worth the most.
      </p>
      <PuzzleModeButtons />
      <OpeningPuzzleList openings={openings.map((o) => ({ ...o, count: o.puzzles.toLocaleString("en-US"), variations: o.variations.map((v) => ({ ...v, count: v.puzzles.toLocaleString("en-US") })) }))} />
    </>
  );
}

export default function Page() {
  return (
    <div className="page page-std">
      <PageHeader title="Puzzles" tabs={<SectionTabs of="/train/puzzles/themes" />} />
      <Suspense fallback={<div className="skeleton mt-6 h-96 w-full" />}>
        <Openings />
      </Suspense>
    </div>
  );
}

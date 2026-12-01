import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { PuzzleWaiting, PuzzleWaitingByAddress } from "@/components/train/PuzzleModes";
import { PuzzleRun } from "@/components/train/PuzzleRun";
import { PuzzleTrainer } from "@/components/train/PuzzleTrainer";
import THEMES from "@/lib/training/themes.json";
import { puzzleOpening, puzzleOpenings } from "@/server/puzzles";

export const metadata: Metadata = { title: "Puzzles" };

type Search = { theme?: string; opening?: string; mode?: string; min?: string; like?: string };

async function Trainer({ searchParams }: { searchParams: Promise<Search> }) {
  const q = await searchParams;
  // Streak and timed runs (PLAN-3 phase 23).
  if (q.mode === "streak") return <PuzzleRun key="streak" mode={{ kind: "streak" }} />;
  if (q.mode === "timed") {
    const minutes = q.min === "5" ? 5 : 3;
    return <PuzzleRun key={`timed${minutes}`} mode={{ kind: "timed", minutes }} />;
  }
  // Five puzzles like one of your mistakes.
  if (q.like && /^game:[A-Za-z0-9_-]+:\d+$/.test(q.like)) return <PuzzleTrainer key={q.like} theme={null} like={q.like} />;
  await connection();
  // The openings you play are in the list beside the themes; every other is on the Openings page.
  const openings = (await puzzleOpenings().catch(() => [])).filter((o) => o.yours);
  // Any puzzle of the whole collection, one after another.
  // "Puzzles" in the menu opens this: its plain address is Endless.
  if (q.mode === "endless" || (!q.mode && !q.theme && !q.opening && !q.like)) return <PuzzleTrainer key="endless" theme={null} endless openings={openings} />;
  // Puzzles that came out of one opening: a family ("Italian_Game") or one variation of it.
  const opening = q.opening && /^[A-Za-z0-9_'-]{2,120}$/.test(q.opening) ? await puzzleOpening(q.opening).catch(() => null) : null;
  if (opening) return <PuzzleTrainer key={`opening:${opening.tag}`} theme={null} opening={opening} openings={openings} />;
  // The mix ("?mode=mix"), and a theme the app doesn't have (an old or mistyped link), which gets the mix too.
  const theme = THEMES.some((t) => t.key === q.theme) ? q.theme : undefined;
  return <PuzzleTrainer key={theme ?? "mix"} theme={theme ?? null} openings={openings} />;
}

export default function Page({ searchParams }: PageProps<"/train/puzzles">) {
  return (
    <Suspense
      fallback={
        // Reading the address needs its own boundary; until it is read, the frame without a tab marked.
        <Suspense fallback={<PuzzleWaiting current={null} />}>
          <PuzzleWaitingByAddress />
        </Suspense>
      }
    >
      <Trainer searchParams={searchParams as Promise<Search>} />
    </Suspense>
  );
}

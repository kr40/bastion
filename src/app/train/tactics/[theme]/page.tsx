import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { BoardPageSkeleton } from "@/components/board/BoardPageSkeleton";
import { TacticLessonPlayer } from "@/components/train/TacticLessonPlayer";
import { BASICS_ITEMS } from "@/data/basics";
import { TACTIC_LESSONS, type TacticLesson, tacticLesson, tacticTitle } from "@/data/tactics";
import THEMES from "@/lib/training/themes.json";
import { themeLabel } from "@/lib/training/takeaway";
import { getProgress } from "@/server/lessons";
import { lessonPuzzles, themeCounts } from "@/server/puzzles";

/**
 * A named mate has its lesson in the basics track (the shape, then how it comes about). Here it gets
 * the examples from real games: the same page a tactic has, with a way back to the lesson itself.
 */
function mateStandIn(theme: string): TacticLesson | null {
  const t = THEMES.find((x) => x.key === theme && x.group === "mate");
  const item = BASICS_ITEMS.find((i) => i.kind === "mate" && i.theme === theme);
  if (!t || !item) return null;
  return { theme, what: t.blurb, spot: [], examples: [], more: { label: `The lesson: ${item.title}`, href: `/train/basics/${item.id}` } };
}

export function generateStaticParams() {
  return TACTIC_LESSONS.map((l) => ({ theme: l.theme }));
}

export async function generateMetadata({ params }: PageProps<"/train/tactics/[theme]">): Promise<Metadata> {
  const { theme } = await params;
  return { title: tacticLesson(theme) || mateStandIn(theme) ? tacticTitle(theme) : "Tactic lesson" };
}

async function Lesson({ params }: { params: Promise<{ theme: string }> }) {
  const { theme } = await params;
  const lesson = tacticLesson(theme) ?? mateStandIn(theme);
  if (!lesson) notFound();
  await connection();
  // A lesson that is not a puzzle theme has no examples in the collection: only the count of the nearest theme, for the link.
  const own = !lesson.puzzles;
  const [progress, practice, counts] = await Promise.all([getProgress().catch(() => ({}) as Record<string, string[]>), own ? lessonPuzzles(theme).catch(() => []) : [], themeCounts().catch(() => ({}) as Record<string, number>)]);
  const puzzleTheme = lesson.puzzles ?? theme;
  const done = (progress["tactics"] ?? []).includes(theme);
  return (
    <TacticLessonPlayer
      key={theme}
      lesson={lesson}
      title={tacticTitle(theme)}
      puzzleLabel={lesson.puzzles ? themeLabel(lesson.puzzles) : undefined}
      wasDone={done}
      // From the puzzle collection: positions from real games, easiest first.
      practice={practice.map((p) => ({ fen: p.fen, line: p.line, note: `From a game played on Lichess (a puzzle rated ${p.rating}).`, claim: "wins" as const }))}
      // Written out here: the server and the browser may group digits differently.
      puzzles={counts[puzzleTheme] ? counts[puzzleTheme].toLocaleString("en-US") : ""}
    />
  );
}

/** One tactic lesson: what it is, how to spot it, an example or two, then its puzzles (PLAN-4 phase 35). */
export default function Page({ params }: PageProps<"/train/tactics/[theme]">) {
  return (
    <Suspense fallback={<BoardPageSkeleton />}>
      <Lesson params={params} />
    </Suspense>
  );
}

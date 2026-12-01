import "server-only";
import { desc, sql } from "drizzle-orm";
import { db } from "@/db/client";
import { lessonProgress } from "@/db/schema";
import { OPENINGS } from "@/data/openings";
import { NON_OPENING_SLUGS, isKnownLesson } from "@/lib/lessons/known";

export { NON_OPENING_SLUGS };

export type Progress = Record<string, string[]>; // slug -> finished chapter ids

export async function getProgress(): Promise<Progress> {
  const rows = await db.select({ slug: lessonProgress.slug, chapter: lessonProgress.chapter }).from(lessonProgress);
  const out: Progress = {};
  for (const r of rows) (out[r.slug] ??= []).push(r.chapter);
  return out;
}

export async function recordCompletion(slug: string, chapter: string, mistakes: number) {
  // Which names and chapters exist is decided in one place (src/lib/lessons/known.ts).
  if (!isKnownLesson(slug, chapter)) {
    throw new Error("Unknown lesson");
  }
  await db
    .insert(lessonProgress)
    .values({ slug, chapter, mistakes, completedAt: new Date() })
    .onConflictDoUpdate({
      target: [lessonProgress.slug, lessonProgress.chapter],
      set: { mistakes, completedAt: new Date(), timesCompleted: sql`${lessonProgress.timesCompleted} + 1` },
    });
}

/** The opening you worked on most recently that still has chapters left, for Today. */
export async function continueLearning() {
  const recent = await db.select().from(lessonProgress).orderBy(desc(lessonProgress.completedAt)).limit(50);
  const progress = await getProgress();
  for (const r of recent) {
    const o = OPENINGS.find((x) => x.slug === r.slug);
    if (!o) continue;
    const done = progress[o.slug] ?? [];
    const next = o.chapters.find((c) => !done.includes(c.id));
    if (next) return { opening: o, next, done: done.length };
  }
  return null;
}

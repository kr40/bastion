import "server-only";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db/client";
import { courseProgress } from "@/db/schema";
import { courseFromPgn, pgnCourseId } from "@/lib/courses/from-pgn";
import type { BookBlock, BookSection, CourseChapter, CourseExercise, CourseFile } from "@/lib/courses/types";

/**
 * My courses (PLAN-4 phase 35): material you bought, turned into things you
 * do in the app. Each course is a file in data/courses, made from your own
 * copy by scripts/courses and checked by the engine. The files stay on this
 * computer and aren't part of the repository.
 */

import { dataPath } from "./paths";
import { getSetting, setSetting } from "./settings";

const dir = () => dataPath("courses");

const cache = ((globalThis as unknown as { __outpostCourses?: Map<string, { at: number; course: CourseFile; byN: Map<number, number> }> }).__outpostCourses ??= new Map());

function isCourse(v: unknown): v is CourseFile {
  const c = v as CourseFile;
  return !!c && typeof c.id === "string" && typeof c.title === "string" && Array.isArray(c.chapters) && Array.isArray(c.exercises);
}

/** Every course file, read once and again only when it changes. */
function load(): { course: CourseFile; byN: Map<number, number> }[] {
  if (!existsSync(dir())) return [];
  const out: { course: CourseFile; byN: Map<number, number> }[] = [];
  for (const f of readdirSync(dir()).filter((x) => x.endsWith(".json")).sort()) {
    const full = path.join(dir(), f);
    const at = statSync(full).mtimeMs;
    let hit = cache.get(f);
    if (!hit || hit.at !== at) {
      try {
        const parsed = JSON.parse(readFileSync(full, "utf8")) as unknown;
        if (!isCourse(parsed)) continue;
        hit = { at, course: parsed, byN: new Map(parsed.exercises.map((e, i) => [e.n, i])) };
        cache.set(f, hit);
      } catch {
        continue;
      }
    }
    out.push(hit);
  }
  return out;
}

const find = (id: string) => load().find((c) => c.course.id === id) ?? null;

export interface Progress {
  solves: number;
  firstMistakes: number;
  shown: boolean;
}

async function progressOf(course: string): Promise<Map<string, Progress>> {
  const rows = await db.select().from(courseProgress).where(eq(courseProgress.course, course));
  return new Map(rows.filter((r) => r.solves > 0).map((r) => [r.item, { solves: r.solves, firstMistakes: r.firstMistakes, shown: r.shown }]));
}

export interface CourseSummary {
  id: string;
  title: string;
  authors: string;
  publisher: string;
  /** Video lessons, and sections of text, for the course's one-line description. */
  videos: number;
  sections: number;
  /** Sections of the book marked as read. */
  read: number;
  total: number;
  solved: number;
  /** Solved without a wrong move or a look at the answer. */
  clean: number;
  /** The exercise to do next: the first one not yet solved. */
  next: number | null;
}

function summarise(course: CourseFile, done: Map<string, Progress>): CourseSummary {
  const solved = course.exercises.filter((e) => done.has(String(e.n)));
  return {
    id: course.id,
    title: course.title,
    authors: course.authors,
    publisher: course.publisher,
    videos: course.lessons?.length ?? 0,
    sections: course.book?.sections.length ?? 0,
    read: course.book ? course.book.sections.filter((x) => done.has(`read:${x.id}`)).length : course.chapters.filter((c) => c.lesson?.length && done.has(`read:${c.id}`)).length,
    total: course.exercises.length,
    solved: solved.length,
    clean: solved.filter((e) => {
      const p = done.get(String(e.n))!;
      return p.firstMistakes === 0 && !p.shown;
    }).length,
    next: course.exercises.find((e) => !done.has(String(e.n)))?.n ?? null,
  };
}

/**
 * A course from a PGN (PLAN-4 phase 38): the file is read into a book of games and written beside the
 * other courses. A second file with the same title replaces the first.
 */
export function addPgnCourse(title: string, pgn: string): { id: string; games: number; skipped: { game: number; why: string }[] } {
  const id = pgnCourseId(title);
  const built = courseFromPgn(id, title, pgn);
  if ("error" in built) throw new Error(built.error);
  mkdirSync(dir(), { recursive: true });
  writeFileSync(path.join(dir(), `${id}.json`), JSON.stringify(built.course));
  return { id, games: built.games, skipped: built.skipped };
}

/** Removes a course that was made from a PGN. Courses built from your books are left alone: they take work to rebuild. */
export function removePgnCourse(id: string): boolean {
  if (!/^pgn-[a-z0-9-]+$/.test(id)) return false;
  const file = path.join(dir(), `${id}.json`);
  if (!existsSync(file)) return false;
  rmSync(file);
  cache.delete(`${id}.json`);
  return true;
}

export async function listCourses(): Promise<CourseSummary[]> {
  const out: CourseSummary[] = [];
  for (const { course } of load()) out.push(summarise(course, await progressOf(course.id)));
  return out;
}

export interface ChapterState extends Omit<CourseChapter, "lesson"> {
  /** The chapter has a lesson page to read before its exercises. */
  hasLesson: boolean;
  /** Its lesson has been opened. */
  read: boolean;
  /** The first exercise of the chapter that is in the app. */
  first: number | null;
  total: number;
  solved: number;
  clean: number;
  next: number | null;
}

/** Exercises that aren't in the app, grouped by why, so they can be done from the book. */
export interface LeftOut {
  why: string;
  numbers: number[];
}

function leftOutOf(course: CourseFile): LeftOut[] {
  const by = new Map<string, number[]>();
  const add = (why: string, n: number) => by.set(why, [...(by.get(why) ?? []), n]);
  for (const r of course.notRead ?? []) add(r.why.replace(/\s*\(.*\)\s*$/, ""), r.n);
  for (const n of course.checked?.leftOut ?? []) add("the engine couldn't confirm the answer on the board that was read", n);
  return [...by.entries()].map(([why, numbers]) => ({ why, numbers: numbers.sort((a, b) => a - b) }));
}

export async function courseOverview(id: string): Promise<{ summary: CourseSummary; chapters: ChapterState[]; leftOut: LeftOut[]; parts: Record<string, string[]> } | null> {
  const hit = find(id);
  if (!hit) return null;
  const done = await progressOf(id);
  const chapters = hit.course.chapters.map((ch): ChapterState => {
    const list = hit.course.exercises.filter((e) => e.chapter === ch.id);
    const solved = list.filter((e) => done.has(String(e.n)));
    const { lesson, ...rest } = ch;
    return {
      ...rest,
      hasLesson: !!lesson?.length,
      read: done.has(`read:${ch.id}`),
      first: list[0]?.n ?? null,
      total: list.length,
      solved: solved.length,
      clean: solved.filter((e) => done.get(String(e.n))!.firstMistakes === 0 && !done.get(String(e.n))!.shown).length,
      next: list.find((e) => !done.has(String(e.n)))?.n ?? null,
    };
  });
  // What each part of the book says about itself, as plain paragraphs, for the "?" beside its heading.
  const parts = Object.fromEntries((hit.course.parts ?? []).map((p) => [p.title, p.intro.flatMap((b) => (b.t === "p" ? [b.text] : []))]));
  return { summary: summarise(hit.course, done), chapters, leftOut: leftOutOf(hit.course), parts };
}

export interface ChapterView {
  course: { id: string; title: string };
  chapter: Omit<CourseChapter, "lesson"> & { index: number; of: number };
  lesson: BookBlock[];
  /** The exercises the lesson shows in place (a video course's practice positions): the position, what the book says of it, and whether it is solved. */
  placed: Record<number, { fen: string; hint: string | null; solved: boolean }>;
  /** Where you are in the chapter's exercises. */
  first: number | null;
  next: number | null;
  total: number;
  solved: number;
  /** The chapters either side, for moving on. */
  prev: { id: string; title: string } | null;
  after: { id: string; title: string } | null;
}

/** A chapter's lesson (PLAN-5): its typed text and diagrams, and where you are in its exercises. */
export async function chapterView(id: string, chapterId: string): Promise<ChapterView | null> {
  const hit = find(id);
  if (!hit) return null;
  const i = hit.course.chapters.findIndex((c) => c.id === chapterId);
  if (i < 0) return null;
  const { lesson, ...chapter } = hit.course.chapters[i];
  const done = await progressOf(id);
  const list = hit.course.exercises.filter((e) => e.chapter === chapterId);
  const near = (k: number) => (hit.course.chapters[k] ? { id: hit.course.chapters[k].id, title: hit.course.chapters[k].title } : null);
  return {
    course: { id, title: hit.course.title },
    chapter: { ...chapter, index: i + 1, of: hit.course.chapters.length },
    lesson: lesson ?? [],
    placed: Object.fromEntries(
      (lesson ?? []).flatMap((b) => {
        const e = b.t === "x" ? hit.byN.get(b.n) : undefined;
        const ex = e === undefined ? undefined : hit.course.exercises[e];
        return b.t === "x" && ex ? [[b.n, { fen: ex.fen, hint: ex.hint ?? null, solved: done.has(String(b.n)) }]] : [];
      }),
    ),
    first: list[0]?.n ?? null,
    next: list.find((e) => !done.has(String(e.n)))?.n ?? null,
    total: list.length,
    solved: list.filter((e) => done.has(String(e.n))).length,
    prev: near(i - 1),
    after: near(i + 1),
  };
}

/** A chapter as the exercise screen needs it: without its lesson, which can be long. */
function withoutLesson(c: CourseChapter): Omit<CourseChapter, "lesson"> {
  const rest = { ...c };
  delete rest.lesson;
  return rest;
}

export interface ExerciseView {
  course: { id: string; title: string; total: number };
  exercise: CourseExercise;
  chapter: Omit<CourseChapter, "lesson"> & { index: number; of: number; hasLesson: boolean };
  /** Its place among the chapter's exercises that are in the app, from 1, and how many there are. */
  position: number;
  inChapter: number;
  prev: number | null;
  next: number | null;
  done: Progress | null;
}

export async function getExercise(id: string, n: number): Promise<ExerciseView | null> {
  const hit = find(id);
  if (!hit) return null;
  const i = hit.byN.get(n);
  if (i === undefined) return null;
  const exercise = hit.course.exercises[i];
  const chIndex = hit.course.chapters.findIndex((c) => c.id === exercise.chapter);
  const chapter = hit.course.chapters[chIndex];
  const inChapter = hit.course.exercises.filter((e) => e.chapter === exercise.chapter);
  const [row] = await db
    .select()
    .from(courseProgress)
    .where(and(eq(courseProgress.course, id), eq(courseProgress.item, String(n))));
  return {
    course: { id, title: hit.course.title, total: hit.course.exercises.length },
    exercise,
    chapter: { ...withoutLesson(chapter), index: chIndex + 1, of: hit.course.chapters.length, hasLesson: !!chapter.lesson?.length },
    position: inChapter.findIndex((e) => e.n === n) + 1,
    inChapter: inChapter.length,
    prev: hit.course.exercises[i - 1]?.n ?? null,
    next: hit.course.exercises[i + 1]?.n ?? null,
    done: row && row.solves > 0 ? { solves: row.solves, firstMistakes: row.firstMistakes, shown: row.shown } : null,
  };
}

/** Records a finished exercise. The first solve fixes whether it was clean; later ones only count. */
export async function recordExercise(id: string, n: number, mistakes: number, shown: boolean): Promise<Progress> {
  const hit = find(id);
  if (!hit || !hit.byN.has(n)) throw new Error("Unknown exercise.");
  const now = new Date();
  const wrong = Math.max(0, Math.min(99, Math.round(mistakes)));
  await db
    .insert(courseProgress)
    .values({ course: id, item: String(n), solves: 1, firstMistakes: wrong, shown, lastMistakes: wrong, firstAt: now, lastAt: now })
    .onConflictDoUpdate({
      target: [courseProgress.course, courseProgress.item],
      set: { solves: sql`${courseProgress.solves} + 1`, lastMistakes: wrong, lastAt: now },
    });
  const [row] = await db
    .select()
    .from(courseProgress)
    .where(and(eq(courseProgress.course, id), eq(courseProgress.item, String(n))));
  return { solves: row.solves, firstMistakes: row.firstMistakes, shown: row.shown };
}

/** Per-course video folder overrides stored in Settings (so courses stay playable after moving to another PC/OS). */
export async function getCourseVideoDirs(): Promise<Record<string, string>> {
  const raw = await getSetting<Record<string, unknown>>("courseVideoDirs");
  if (!raw || typeof raw !== "object") return {};
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (typeof v === "string" && v.trim()) out[k] = v.trim();
  }
  return out;
}

/** Saves (or clears, when blank) a video folder override for one course. */
export async function setCourseVideoDir(id: string, rawDir: string): Promise<{ videoDir: string | null; found: boolean; override: boolean }> {
  const course = find(id)?.course;
  if (!course || !course.lessons?.length) throw new Error("That course doesn't have video lessons.");
  const trimmed = rawDir.trim().replace(/^"(.*)"$/, "$1");
  if (trimmed && !path.isAbsolute(trimmed)) {
    throw new Error("Give the full folder path, starting from / or a drive letter.");
  }
  const map = await getCourseVideoDirs();
  if (trimmed) map[id] = trimmed;
  else delete map[id];
  await setSetting("courseVideoDirs", map);
  const effective = map[id] ?? course.videoDir ?? null;
  const found = Boolean(effective && existsSync(effective) && course.lessons.some((l) => existsSync(path.join(effective, l.file))));
  return { videoDir: effective, found, override: Boolean(map[id]) };
}

/** Where a video lesson's file is on the Bastion host, or null when the course or lesson doesn't exist. */
export async function lessonVideo(id: string, lessonId: string): Promise<string | null> {
  const course = find(id)?.course;
  const lesson = course?.lessons?.find((l) => l.id === lessonId);
  if (!course || !lesson) return null;
  const overrides = await getCourseVideoDirs();
  const baseDir = overrides[id] ?? course.videoDir;
  if (!baseDir) return null;
  // The file must sit directly in the course's folder.
  if (path.basename(lesson.file) !== lesson.file) return null;
  return path.join(baseDir, lesson.file);
}

/** Finds an optional sidecar subtitle file (.vtt or .srt) sitting beside a course video. */
export async function lessonCaptions(id: string, lessonId: string): Promise<{ file: string; format: "vtt" | "srt" } | null> {
  const video = await lessonVideo(id, lessonId);
  if (!video) return null;
  const stem = video.slice(0, -path.extname(video).length);
  const candidates: { file: string; format: "vtt" | "srt" }[] = [
    { file: `${stem}.vtt`, format: "vtt" },
    { file: `${stem}.en.vtt`, format: "vtt" },
    { file: `${stem}.srt`, format: "srt" },
    { file: `${stem}.en.srt`, format: "srt" },
  ];
  return candidates.find((c) => existsSync(c.file)) ?? null;
}

interface VideoProgressEntry {
  time: number;
  updatedAt: number;
}

const videoKey = (courseId: string, lessonId: string) => `${courseId}::${lessonId}`;

/** Last saved playback position (seconds) for one course video. */
export async function getVideoPosition(courseId: string, lessonId: string): Promise<VideoProgressEntry | null> {
  const map = await getSetting<Record<string, VideoProgressEntry>>("videoProgress");
  const entry = map?.[videoKey(courseId, lessonId)];
  return entry && Number.isFinite(entry.time) && entry.time >= 0 ? entry : null;
}

/** Saves (or clears when finished/near start) the playback position for one course video. */
export async function setVideoPosition(courseId: string, lessonId: string, time: number, duration?: number): Promise<void> {
  if (!Number.isFinite(time) || time < 0) return;
  const map = { ...((await getSetting<Record<string, VideoProgressEntry>>("videoProgress")) ?? {}) };
  const key = videoKey(courseId, lessonId);
  const finished = Number.isFinite(duration) && (duration as number) > 10 && time >= (duration as number) * 0.96;
  if (time < 3 || finished) {
    delete map[key];
  } else {
    map[key] = { time: Math.floor(time), updatedAt: Date.now() };
  }
  await setSetting("videoProgress", map);
}

export interface SectionSummary {
  id: string;
  title: string;
  part?: string;
  /** Exercises that sit in this section, and how many of them you have done. */
  exercises: number;
  solved: number;
  read: boolean;
}

/** The book's sections with where you are in each, or null when the course has no book text. */
export async function bookContents(id: string): Promise<SectionSummary[] | null> {
  const course = find(id)?.course;
  if (!course?.book) return null;
  const done = await progressOf(id);
  return course.book.sections.map((s) => {
    const ns = s.blocks.flatMap((b) => (b.t === "x" ? [b.n] : []));
    return { id: s.id, title: s.title, ...(s.part ? { part: s.part } : {}), exercises: ns.length, solved: ns.filter((n) => done.has(String(n))).length, read: done.has(`read:${s.id}`) };
  });
}

export interface SectionView {
  course: { id: string; title: string };
  section: BookSection;
  index: number;
  of: number;
  prev: { id: string; title: string } | null;
  next: { id: string; title: string } | null;
  /** Exercise numbers in this section that you have done. */
  solved: number[];
  read: boolean;
}

export async function bookSection(id: string, sectionId: string | null): Promise<SectionView | null> {
  const course = find(id)?.course;
  if (!course?.book) return null;
  const sections = course.book.sections;
  const done = await progressOf(id);
  // With no section named, the first one not yet read.
  const i = sectionId ? sections.findIndex((s) => s.id === sectionId) : Math.max(0, sections.findIndex((s) => !done.has(`read:${s.id}`)));
  if (i < 0) return null;
  const section = sections[i];
  const brief = (s: BookSection | undefined) => (s ? { id: s.id, title: s.title } : null);
  return {
    course: { id, title: course.title },
    section,
    index: i + 1,
    of: sections.length,
    prev: brief(sections[i - 1]),
    next: brief(sections[i + 1]),
    solved: section.blocks.flatMap((b) => (b.t === "x" && done.has(String(b.n)) ? [b.n] : [])),
    read: done.has(`read:${section.id}`),
  };
}

/** Marks a section of the book as read. */
export async function markRead(id: string, sectionId: string): Promise<void> {
  const course = find(id)?.course;
  // A section of a book, or a chapter's lesson.
  if (!course?.book?.sections.some((s) => s.id === sectionId) && !course?.chapters.some((c) => c.id === sectionId && c.lesson?.length)) throw new Error("Unknown section.");
  const now = new Date();
  await db
    .insert(courseProgress)
    .values({ course: id, item: `read:${sectionId}`, solves: 1, firstMistakes: 0, shown: false, lastMistakes: 0, firstAt: now, lastAt: now })
    .onConflictDoUpdate({ target: [courseProgress.course, courseProgress.item], set: { solves: sql`${courseProgress.solves} + 1`, lastAt: now } });
}

/** Size of a folder's files in megabytes, or 0 when it isn't there. */
function megabytes(folder: string): number {
  if (!existsSync(folder)) return 0;
  let bytes = 0;
  const walk = (d: string) => {
    for (const name of readdirSync(d)) {
      const full = path.join(d, name);
      const st = statSync(full);
      if (st.isDirectory()) walk(full);
      else bytes += st.size;
    }
  };
  walk(folder);
  return Math.round(bytes / 1e6);
}

/** For Settings: each imported course with what it holds and how much room it takes. */
export async function coursesOnDisk(): Promise<{
  folder: string;
  workMegabytes: number;
  courses: {
    id: string;
    title: string;
    sections: number;
    exercises: number;
    videos: number;
    megabytes: number;
    videoDir: string | null;
    videoDirFound: boolean;
    videoDirOverride: boolean;
  }[];
}> {
  const overrides = await getCourseVideoDirs();
  const courses = load().map(({ course }) => {
    const file = path.join(dir(), `${course.id}.json`);
    const hasVideos = (course.lessons?.length ?? 0) > 0;
    const effectiveVideoDir = hasVideos ? (overrides[course.id] ?? course.videoDir ?? null) : null;
    const videoDirFound = Boolean(effectiveVideoDir && existsSync(effectiveVideoDir) && course.lessons?.some((l) => existsSync(path.join(effectiveVideoDir, l.file))));
    return {
      id: course.id,
      title: course.title,
      sections: course.book?.sections.length ?? 0,
      exercises: course.exercises.length,
      videos: course.lessons?.length ?? 0,
      megabytes: megabytes(path.join(dir(), course.id)) + (existsSync(file) ? Math.max(1, Math.round(statSync(file).size / 1e6)) : 0),
      videoDir: effectiveVideoDir,
      videoDirFound,
      videoDirOverride: Boolean(overrides[course.id]),
    };
  });
  return { folder: dir(), workMegabytes: megabytes(path.join(dir(), ".work")), courses };
}

export interface CourseToContinue {
  id: string;
  title: string;
  /** The next exercise to solve, when the course has exercises left. */
  exercise: number | null;
  /** The next thing to read or watch: a section of a book, or a chapter's lesson. */
  section: { id: string; title: string; href: string } | null;
  solved: number;
  total: number;
}

/** For Today: the course you worked on most recently, with where to pick it up. Null when you haven't started one. */
export async function courseToContinue(): Promise<CourseToContinue | null> {
  const [latest] = await db.select({ course: courseProgress.course }).from(courseProgress).orderBy(sql`${courseProgress.lastAt} desc`).limit(1);
  const hit = latest ? find(latest.course) : null;
  if (!hit) return null;
  const done = await progressOf(hit.course.id);
  const summary = summarise(hit.course, done);
  const id = hit.course.id;
  const section = hit.course.book?.sections.find((x) => !done.has(`read:${x.id}`));
  // A lesson to watch or read, where it has no exercises of its own (those are reached by the exercise button).
  const lesson = hit.course.chapters.find((c) => c.lesson?.length && !done.has(`read:${c.id}`) && !hit.course.exercises.some((e) => e.chapter === c.id));
  const next = section
    ? { id: section.id, title: section.title, href: `/learn/my-courses/${id}/read?s=${section.id}` }
    : lesson
      ? { id: lesson.id, title: lesson.title, href: `/learn/my-courses/${id}/chapter/${lesson.id}` }
      : null;
  return { id, title: hit.course.title, exercise: summary.next, section: next, solved: summary.solved, total: summary.total };
}

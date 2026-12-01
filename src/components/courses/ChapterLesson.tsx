"use client";

import { ArrowLeft, ArrowRight, Check, Microscope, RotateCcw } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo } from "react";
import { Board } from "@/components/board/Board";
import { MiniBoard } from "@/components/board/MiniBoard";
import { BackLink } from "@/components/ui/BackLink";
import { Button, ButtonLink } from "@/components/ui/Button";
import { ProgressBar } from "@/components/ui/Progress";
import { Workspace } from "@/components/workspace/Workspace";
import type { LinkedMove } from "@/lib/courses/types";
import { postJson } from "@/lib/http";
import type { ChapterView } from "@/server/courses";
import { CourseHeading, type CourseStop, LessonVideo, useCourseStops } from "./CourseBlocks";
import { LinkedText } from "./LinkedText";

/**
 * A chapter's lesson in a course of your own (PLAN-5): typed text, live diagrams, and exercises.
 */
export function ChapterLesson({ view }: { view: ChapterView }) {
  const { course, chapter, lesson } = view;
  const stops = useMemo(() => {
    const out: CourseStop[] = [];
    lesson.forEach((b, i) => {
      if (b.t === "board") out.push({ key: `b${i}`, fen: b.fen, label: b.caption ?? "The diagram" });
      if (b.t === "p") b.moves?.forEach((m, k) => out.push({ key: `m${i}-${k}`, fen: m.fen, uci: m.uci, label: b.text.slice(m.s, m.e) }));
    });
    return out;
  }, [lesson]);

  const { at, own, resetToken, stop, fen, lastMove, go, indexOf, onTryMove } = useCourseStops(stops);
  const exercise = view.next ?? view.first;
  // Opening a lesson counts as having read it (or watched it), as a section of a book did.
  useEffect(() => {
    void postJson("/api/courses", { action: "read", id: course.id, section: chapter.id }).catch(() => {});
  }, [course.id, chapter.id]);

  const text = (
    <article className="max-w-[68ch] text-body leading-relaxed">
      {lesson.map((b, i) => {
        if (b.t === "h") return <CourseHeading key={i} level={b.level} text={b.text} />;
        if (b.t === "p") {
          const active: LinkedMove | null = !own && stop && b.moves ? (b.moves.find((_, n) => `m${i}-${n}` === stop.key) ?? null) : null;
          return (
            <p key={i} className={`mt-3 first:mt-0 ${b.bold ? "font-semibold" : ""} ${b.italic ? "italic" : ""}`}>
              <LinkedText text={b.text} moves={b.moves} active={active} onMove={(m) => go(indexOf(`m${i}-${b.moves!.indexOf(m)}`))} idFor={(m) => `stop-m${i}-${b.moves!.indexOf(m)}`} />
            </p>
          );
        }
        if (b.t === "x") {
          // A run of practice positions is drawn once, by its first one, as a row of cards.
          if (lesson[i - 1]?.t === "x") return null;
          const run: Extract<(typeof lesson)[number], { t: "x" }>[] = [];
          for (let k = i; lesson[k]?.t === "x"; k++) run.push(lesson[k] as Extract<(typeof lesson)[number], { t: "x" }>);
          return (
            <ul key={i} className="my-4 grid gap-3 sm:grid-cols-2">
              {run.map((x) => {
                const ex = view.placed[x.n];
                if (!ex) return null;
                return (
                  <li key={x.n}>
                    <Link href={`/learn/my-courses/${course.id}/solve?n=${x.n}`} className="flex items-center gap-3 rounded-panel border border-line bg-surface p-2.5 hover:border-brass">
                      <MiniBoard fen={ex.fen} flipped={ex.fen.split(" ")[1] === "b"} className="w-24 shrink-0" />
                      <span className="min-w-0">
                        <span className="block text-small font-semibold">{x.label ?? `Exercise ${x.n}`}</span>
                        {ex.hint && <span className="block text-caption text-ink-soft">{ex.hint}</span>}
                        <span className={`mt-1 inline-flex items-center gap-1 text-caption font-semibold ${ex.solved ? "text-good" : "text-brass-text"}`}>
                          {ex.solved ? (
                            <>
                              <Check aria-hidden className="size-3.5" strokeWidth={2.5} /> Solved
                            </>
                          ) : (
                            "Solve it"
                          )}
                        </span>
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          );
        }
        if (b.t === "video") {
          return (
            <figure key={i} className="my-4 first:mt-0">
              <LessonVideo
                courseId={course.id}
                lessonId={b.lesson}
                src={`/api/courses/video?id=${encodeURIComponent(course.id)}&lesson=${encodeURIComponent(b.lesson)}`}
              />
              <figcaption className="mt-1 text-caption text-ink-soft">{b.title}</figcaption>
            </figure>
          );
        }
        if (b.t === "board") {
          // A run of diagrams is drawn once, by its first one, as a row.
          if (lesson[i - 1]?.t === "board") return null;
          const run: number[] = [];
          for (let k = i; lesson[k]?.t === "board"; k++) run.push(k);
          return (
            <div key={i} className="my-4 flex flex-wrap gap-x-5 gap-y-3">
              {run.map((k) => {
                const d = lesson[k] as Extract<(typeof lesson)[number], { t: "board" }>;
                const on = stop?.key === `b${k}` && !own;
                return (
                  <figure key={k}>
                    <button
                      id={`stop-b${k}`}
                      type="button"
                      onClick={() => go(indexOf(`b${k}`))}
                      aria-pressed={on}
                      aria-label={`Put this position on the board${d.caption ? `: ${d.caption}` : ""}`}
                      className={`block rounded-[5px] p-1 outline-offset-0 hover:outline-2 hover:outline-brass focus-visible:outline-2 focus-visible:outline-brass ${on ? "outline-2 outline-brass" : ""}`}
                    >
                      <MiniBoard fen={d.fen} className="w-40 sm:w-48" />
                    </button>
                    {d.caption && <figcaption className="mt-0.5 pl-1 text-caption text-ink-soft">{d.caption}</figcaption>}
                  </figure>
                );
              })}
            </div>
          );
        }
        return null;
      })}
    </article>
  );

  const start = exercise !== null && (
    <ButtonLink href={`/learn/my-courses/${course.id}/solve?n=${exercise}`} variant="primary" icon={<ArrowRight aria-hidden className="size-4" />}>
      {view.solved === 0 ? "Start the exercises" : view.next === null ? "Go through them again" : `Carry on at exercise ${view.next}`}
    </ButtonLink>
  );
  // What to do comes first, as on every screen: the chapter's progress and the way into its exercises.
  const head = (
    <div className="mb-6 flex flex-wrap items-center gap-x-5 gap-y-3">
      {start}
      {view.total > 0 && <ProgressBar done={view.solved} total={view.total} count label={`${view.solved} of ${view.total} exercises solved in this chapter`} className="flex min-w-40 max-w-xs flex-1" />}
    </div>
  );
  const foot = (
    <div className="mt-8 flex flex-wrap items-center gap-2 border-t border-line pt-4">
      {start}
      {view.after && (
        <ButtonLink href={`/learn/my-courses/${course.id}/chapter/${view.after.id}`} variant="quiet">
          Next chapter
        </ButtonLink>
      )}
    </div>
  );

  const eyebrow = `Chapter ${chapter.index} of ${chapter.of}`;

  // A lesson with nothing to put on a board is read across the page.
  if (stops.length === 0) {
    return (
      <div className="page page-read">
        <BackLink href={`/learn/my-courses/${course.id}`} label={course.title} />
        <p className="mt-3 text-small text-ink-soft">{eyebrow}</p>
        <h1 className="mt-1 text-[1.75rem] leading-[1.15] sm:text-h2">{chapter.title}</h1>
        <div className="mt-5">
          {head}
          {text}
        </div>
        {foot}
      </div>
    );
  }

  return (
    <Workspace
      reading
      back={{ href: `/learn/my-courses/${course.id}`, label: course.title }}
      eyebrow={eyebrow}
      title={chapter.title}
      board={
        <Board
          fen={fen}
          orientation="white"
          lastMove={lastMove}
          interactive
          onMove={onTryMove}
          resetToken={resetToken}
          label={stop ? `The position: ${stop.label}.` : "The board follows the diagrams and moves you choose in the lesson."}
        />
      }
      underBoard={
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="quiet" disabled={at <= 0} onClick={() => go(at - 1, true)} icon={<ArrowLeft aria-hidden className="size-4" />}>
            Back
          </Button>
          <Button variant="quiet" disabled={at >= stops.length - 1} onClick={() => go(at + 1, true)} icon={<ArrowRight aria-hidden className="size-4" />}>
            Next
          </Button>
          {own && (
            <Button variant="secondary" onClick={() => go(Math.max(0, at))} icon={<RotateCcw aria-hidden className="size-4" />}>
              Back to the lesson
            </Button>
          )}
          <ButtonLink href={`/analysis?fen=${encodeURIComponent(fen)}`} variant="quiet" icon={<Microscope aria-hidden className="size-4" />}>
            Analyze
          </ButtonLink>
        </div>
      }
    >
      {head}
      {text}
      {foot}
    </Workspace>
  );
}

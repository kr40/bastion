"use client";

import { ArrowLeft, ArrowRight, Check, CheckCircle2, Microscope, RotateCcw, Swords } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { Board } from "@/components/board/Board";
import { BackLink } from "@/components/ui/BackLink";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Workspace } from "@/components/workspace/Workspace";
import { sideToMove } from "@/lib/chess/position";
import type { BookBlock, LinkedMove } from "@/lib/courses/types";
import { postJson } from "@/lib/http";
import type { SectionView } from "@/server/courses";
import { CourseHeading, type CourseStop, LessonVideo, useCourseStops } from "./CourseBlocks";
import { LinkedText } from "./LinkedText";

/**
 * Reading a book you own with a board beside it (PLAN-4 phase 35).
 */
export function BookReader({ view }: { view: SectionView }) {
  const { section, course } = view;

  // Every linked move of the section, in reading order.
  const stops = useMemo(() => {
    const out: CourseStop[] = [];
    section.blocks.forEach((b, i) => {
      if (b.t === "p") b.moves?.forEach((m, k) => out.push({ key: `m${i}-${k}`, fen: m.fen, uci: m.uci, label: b.text.slice(m.s, m.e) }));
    });
    return out;
  }, [section]);

  const { at, own, resetToken, stop, fen, lastMove: last, go, indexOf, onTryMove } = useCourseStops(stops);
  const [read, setRead] = useState(view.read);
  const [saving, setSaving] = useState(false);

  // Books print their diagrams from White's side, so the board is shown that way too.
  const orientation = "white" as const;

  const activeMove = (b: BookBlock, i: number): LinkedMove | null => {
    if (b.t !== "p" || !b.moves || !stop || own) return null;
    const k = b.moves.findIndex((_, n) => `m${i}-${n}` === stop.key);
    return k >= 0 ? b.moves[k] : null;
  };

  const markRead = async () => {
    setSaving(true);
    try {
      const res = await postJson("/api/courses", { action: "read", id: course.id, section: section.id });
      if (res.ok) setRead(true);
    } finally {
      setSaving(false);
    }
  };

  const solved = new Set(view.solved);

  // A section with nothing to put on a board (a contents page, a printed page of text) is read
  // across the whole width; the board would only take the room the page needs.
  const wide = stops.length === 0;
  const eyebrow = `${section.part ? `${section.part}. ` : ""}Section ${view.index} of ${view.of}`;

  const body = (
    <>
      <article className={wide ? "max-w-[900px] text-body leading-relaxed [&_p]:max-w-[72ch]" : "max-w-[72ch] text-body leading-relaxed"}>
        {section.blocks.map((b, i) => {
          if (b.t === "h") return <CourseHeading key={i} level={b.level} text={b.text} />;
          if (b.t === "p") {
            const active = activeMove(b, i);
            return (
              <p key={i} className={`mt-3 first:mt-0 ${b.bold ? "font-semibold" : ""} ${b.italic ? "italic" : ""}`}>
                <LinkedText text={b.text} moves={b.moves} active={active} onMove={(m) => go(indexOf(`m${i}-${b.moves!.indexOf(m)}`))} idFor={(m) => `stop-m${i}-${b.moves!.indexOf(m)}`} />
              </p>
            );
          }
          // A page picture is never shown: every course keeps its text and diagrams as live boards (PLAN-5).
          if (b.t === "fig") return null;
          if (b.t === "game") {
            return (
              <p key={i} className="my-4 text-small">
                <Link href={`/analysis?${b.start ? `start=${encodeURIComponent(b.start)}&` : ""}moves=${b.moves.join(",")}`} className="font-semibold text-brass-text underline-offset-2 hover:underline">
                  Open this game on the analysis board
                </Link>
                <span className="text-ink-soft">, where you can check it with the engine and, from an opening position, build repertoire lines with &ldquo;Start a lesson here&rdquo;.</span>
              </p>
            );
          }
          if (b.t === "video") {
            return (
              <figure key={i} className="my-4">
                <LessonVideo
                  courseId={course.id}
                  lessonId={b.lesson}
                  src={`/api/courses/video?id=${encodeURIComponent(course.id)}&lesson=${encodeURIComponent(b.lesson)}`}
                />
                <figcaption className="mt-1 text-caption text-ink-soft">{b.title}. Streamed from the course&apos;s folder on the Bastion host.</figcaption>
              </figure>
            );
          }
          // Exercises: runs of them are shown together as numbered links.
          if (section.blocks[i - 1]?.t === "x") return null;
          const run: number[] = [];
          for (let k = i; k < section.blocks.length; k++) {
            const x = section.blocks[k];
            if (x.t !== "x") break;
            run.push(x.n);
          }
          return (
            <div key={i} className="my-5 rounded-panel border border-line bg-surface px-4 py-3">
              <p className="text-small text-ink-soft">
                {run.length === 1 ? `Exercise ${run[0]}` : `Exercises ${run[0]} to ${run[run.length - 1]}`}: solve {run.length === 1 ? "it" : "them"} on the board. {run.filter((n) => solved.has(n)).length} of {run.length} done.
              </p>
              <ul className="mt-2 flex flex-wrap gap-1.5">
                {run.map((n) => (
                  <li key={n}>
                    <Link
                      href={`/learn/my-courses/${course.id}/solve?n=${n}`}
                      className={`tabular inline-flex h-8 min-w-10 items-center justify-center gap-1 rounded-control border px-2 text-small font-semibold hover:bg-surface-sunk ${solved.has(n) ? "border-good/40 text-good" : "border-line-strong text-ink"}`}
                    >
                      {solved.has(n) && <Check aria-label="Done" className="size-3.5" />}
                      {n}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </article>
      <div className="mt-8 flex flex-wrap items-center gap-2 border-t border-line pt-4">
        {view.prev && (
          <ButtonLink href={`/learn/my-courses/${course.id}/read?s=${view.prev.id}`} variant="quiet" icon={<ArrowLeft aria-hidden className="size-4" />}>
            {view.prev.title}
          </ButtonLink>
        )}
        {read ? (
          <span className="inline-flex items-center gap-1.5 text-small text-good">
            <CheckCircle2 aria-hidden className="size-4" />
            Read
          </span>
        ) : (
          <Button variant="secondary" disabled={saving} onClick={() => void markRead()} icon={<Check aria-hidden className="size-4" />}>
            Mark as read
          </Button>
        )}
        {view.next && (
          <ButtonLink href={`/learn/my-courses/${course.id}/read?s=${view.next.id}`} variant="primary" className="ml-auto" icon={<ArrowRight aria-hidden className="size-4" />}>
            {view.next.title}
          </ButtonLink>
        )}
      </div>
    </>
  );

  if (wide) {
    return (
      <div className="page page-read">
        <BackLink href={`/learn/my-courses/${course.id}`} label={course.title} />
        <p className="mt-3 text-small text-ink-soft">{eyebrow}</p>
        <h1 className="mt-1 text-[1.75rem] leading-[1.15] sm:text-h2">{section.title}</h1>
        <div className="mt-5">{body}</div>
      </div>
    );
  }

  return (
    <Workspace
      reading
      back={{ href: `/learn/my-courses/${course.id}`, label: course.title }}
      eyebrow={eyebrow}
      title={section.title}
      board={
        <Board
          fen={fen}
          orientation={orientation}
          lastMove={last}
          interactive={stops.length > 0}
          onMove={onTryMove}
          resetToken={resetToken}
          label={stop ? `The position after ${stop.label}.` : "The board follows the diagrams and moves you choose in the text."}
        />
      }
      underBoard={
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="quiet" disabled={at <= 0} onClick={() => go(at - 1, true)} icon={<ArrowLeft aria-hidden className="size-4" />}>
            Back
          </Button>
          <Button variant="quiet" disabled={at >= stops.length - 1} onClick={() => go(at + 1, true)} icon={<ArrowRight aria-hidden className="size-4" />}>
            Next move
          </Button>
          {own && (
            <Button variant="secondary" onClick={() => go(Math.max(0, at))} icon={<RotateCcw aria-hidden className="size-4" />}>
              Back to the book
            </Button>
          )}
          {stops.length > 0 && (
            <>
              <ButtonLink href={`/analysis?fen=${encodeURIComponent(fen)}`} variant="quiet" icon={<Microscope aria-hidden className="size-4" />}>
                Analyze
              </ButtonLink>
              <ButtonLink href={`/train/practice?fen=${encodeURIComponent(fen)}&side=${sideToMove(fen)}`} variant="quiet" icon={<Swords aria-hidden className="size-4" />}>
                Play it out
              </ButtonLink>
            </>
          )}
          <span className="ml-auto text-small text-ink-soft" aria-live="polite">
            {own ? "Your own moves" : stop ? stop.label : stops.length ? "Choose a diagram or a move" : "No diagrams in this section"}
          </span>
        </div>
      }
    >
      {body}
    </Workspace>
  );
}

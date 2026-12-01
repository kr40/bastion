"use client";

import { GraduationCap } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";

type Lesson = { slug: string; name: string } | null;
const found = new Map<string, Lesson>();

/**
 * An opening's name wherever a board shows one. When the library has a lesson on that opening (found
 * by the moves on the board, or by the name), the name is a link to it, marked with the lesson sign.
 * Without one it is the plain name.
 */
export function OpeningName({ name, eco, sans, className = "" }: { name: string; eco?: string | null; sans: string[]; className?: string }) {
  // The opening is settled in the first moves: later ones don't change the answer, so they are not part of the question.
  const first = sans.slice(0, 24);
  const key = `${name}|${first.join(" ")}`;
  const [, setTick] = useState(0);
  useEffect(() => {
    if (found.has(key)) return;
    let stopped = false;
    const [n, moves] = [key.slice(0, key.indexOf("|")), key.slice(key.indexOf("|") + 1)];
    fetch("/api/lesson-for", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: n, sans: moves ? moves.split(" ") : [] }) })
      .then((r) => r.json() as Promise<{ lesson: Lesson }>)
      .then((j) => {
        found.set(key, j.lesson ?? null);
        if (!stopped) setTick((x) => x + 1);
      })
      .catch(() => {});
    return () => {
      stopped = true;
    };
  }, [key]);
  const lesson = found.get(key) ?? null;
  const text = (
    <>
      <span className="font-semibold text-ink">{name}</span>
      {eco ? ` ${eco}` : ""}
    </>
  );
  if (!lesson) return <span className={className}>{text}</span>;
  return (
    <Link href={`/learn/${lesson.slug}`} title={`The lesson on the ${lesson.name}`} className={`group inline-flex max-w-full items-baseline gap-1.5 underline-offset-4 hover:underline ${className}`}>
      <GraduationCap aria-hidden className="size-3.5 shrink-0 translate-y-0.5 text-brass-text" />
      <span className="min-w-0 truncate">{text}</span>
      <span className="sr-only"> (opens its lesson)</span>
    </Link>
  );
}

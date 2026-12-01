"use client";

import Link from "next/link";
import { useState } from "react";
import { RowTag } from "@/components/ui/LessonList";
import { Why } from "@/components/ui/More";
import type { Course } from "@/data/path";
import { shopPrice } from "@/data/path-prices";
import { ROW_ACTION } from "@/components/ui/Text";

const KIND: Record<Course["kind"], string> = { video: "Video series", written: "Written course", interactive: "Interactive", book: "Book" };

/**
 * Outside courses for a milestone on the road to 2000 (PLAN-4 phase 33): free
 * video series, free written courses and books. Tick one off when you've
 * been through it. Books under copyright show their price, never a file.
 *
 * A row is the tick, the title, who it is by, what it costs and the one link
 * that opens it; what it covers and why it is here open from the "?" (PLAN-5 part B).
 */
export function CourseList({ courses, country = "ZZ" }: { courses: { course: Course; done: boolean }[]; /** Where you are: decides the currency and the shop. */ country?: string }) {
  const [done, setDone] = useState<Record<string, boolean>>(() => Object.fromEntries(courses.map((c) => [c.course.id, c.done])));
  const [failed, setFailed] = useState<string | null>(null);

  const toggle = async (id: string, next: boolean) => {
    setDone((d) => ({ ...d, [id]: next }));
    setFailed(null);
    const r = await fetch("/api/path", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "course", id, done: next }) }).catch(() => null);
    if (!r?.ok) {
      setDone((d) => ({ ...d, [id]: !next }));
      setFailed(id);
    }
  };

  return (
    <ul className="divide-y divide-line overflow-hidden rounded-panel border border-line bg-surface">
      {courses.map(({ course: c }) => {
        // What it costs where you live, and the shop, when that has been looked up.
        const shop = !c.free && !c.owned ? shopPrice(c.id, country) : null;
        return (
        <li key={c.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 transition-colors hover:bg-surface-sunk">
          <input id={`course-${c.id}`} type="checkbox" checked={!!done[c.id]} onChange={(e) => void toggle(c.id, e.target.checked)} className="size-4 shrink-0 accent-[var(--brass)]" aria-label={`Done: ${c.title}`} />
          <span className="min-w-0 flex-1 basis-64">
            <label htmlFor={`course-${c.id}`} className={`cursor-pointer text-body font-semibold ${done[c.id] ? "text-ink-soft" : ""}`}>
              {c.title}
            </label>
            <span className="block truncate text-small text-ink-soft">
              {KIND[c.kind]}, {c.by}
            </span>
          </span>
          {c.free ? <RowTag tone="good">Free</RowTag> : c.owned ? <RowTag tone="plain">You own it</RowTag> : <RowTag tone="plain">{shop?.price ?? c.price}</RowTag>}
          {shop && (
            <a href={shop.url} target="_blank" rel="noreferrer" className={`shrink-0 text-small ${ROW_ACTION}`}>
              Buy on {shop.shop}
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
          )}
          {c.app ? (
            <Link href={c.app} className={`shrink-0 text-small ${ROW_ACTION}`}>
              Open in the app
            </Link>
          ) : (
            c.url && (
              <a href={c.url} target="_blank" rel="noreferrer" className={`shrink-0 text-small ${ROW_ACTION}`}>
                {c.kind === "book" ? "Read it free" : c.url.includes("results?search_query") ? "Find on YouTube" : "Open it"}
                <span className="sr-only"> (opens in a new tab)</span>
              </a>
            )
          )}
          <Why label={`Why ${c.title}`}>
            {c.covers} {c.why}
            {!c.app && c.local && (
              <span className="mt-1 block">
                On this computer: <span className="font-mono text-caption">{c.local}</span>
              </span>
            )}
          </Why>
          {failed === c.id && <p className="basis-full text-small text-blunder">Couldn&apos;t save that. Try again.</p>}
        </li>
        );
      })}
    </ul>
  );
}

"use client";

import Link from "next/link";
import { useState } from "react";

export interface GlossaryEntry {
  key: string;
  term: string;
  definition: string;
  see?: { href: string; label: string };
}

/** The glossary, A to Z, with a box that narrows it as you type. */
export function GlossaryList({ entries }: { entries: GlossaryEntry[] }) {
  const [q, setQ] = useState("");
  const needle = q.trim().toLowerCase();
  const shown = needle ? entries.filter((e) => e.term.toLowerCase().includes(needle) || e.definition.toLowerCase().includes(needle)) : entries;
  return (
    <>
      <label className="mt-5 block max-w-sm text-small">
        <span className="text-ink-soft">Find a term</span>
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="fork, outpost, zugzwang"
          className="mt-1 h-10 w-full rounded-control border border-line-strong bg-surface px-3 text-body outline-none focus:border-brass"
        />
      </label>
      <p className="mt-2 text-small text-ink-soft" aria-live="polite">
        {shown.length === entries.length ? `${entries.length} terms` : `${shown.length} of ${entries.length} terms`}
      </p>
      {shown.length === 0 ? (
        <p className="mt-6 text-body text-ink-soft">No term matches that. Try a shorter word.</p>
      ) : (
        <dl className="mt-4 divide-y divide-line overflow-hidden rounded-panel border border-line bg-surface">
          {shown.map((e) => (
            <div key={e.key} id={e.key} className="scroll-mt-6 px-4 py-3.5 sm:grid sm:grid-cols-[14rem_1fr] sm:gap-6">
              <dt className="text-body font-semibold">{e.term}</dt>
              <dd className="mt-1 max-w-[65ch] text-body sm:mt-0">
                {e.definition}
                {e.see && (
                  <>
                    {" "}
                    <Link href={e.see.href} className="whitespace-nowrap font-semibold text-brass-text underline-offset-2 hover:underline">
                      {e.see.label}
                    </Link>
                  </>
                )}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </>
  );
}

"use client";

import { Search } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Disclosure } from "@/components/ui/Disclosure";
import type { PuzzleOpeningFamily } from "@/server/puzzles";

/** A family as the page shows it: the counts already written out ("1,91,481"), so the server and the browser agree. */
export type ShownOpening = Omit<PuzzleOpeningFamily, "variations"> & { count: string; variations: (PuzzleOpeningFamily["variations"][number] & { count: string })[] };

const href = (tag: string) => `/train/puzzles?opening=${encodeURIComponent(tag)}`;
const plain = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ");

/**
 * Every opening the puzzles came out of. A family's name starts its puzzles; its variations are one
 * click away, behind the count of them. The box narrows the list by name, a variation's included.
 */
export function OpeningPuzzleList({ openings }: { openings: ShownOpening[] }) {
  const [q, setQ] = useState("");
  const want = plain(q).trim();
  const shown = want ? openings.filter((o) => plain(o.label).includes(want) || o.variations.some((v) => plain(v.label).includes(want))) : openings;
  const yours = shown.filter((o) => o.yours);
  const rest = shown.filter((o) => !o.yours);

  const list = (items: ShownOpening[]) => (
    <ul className="mt-3 gap-x-10 border-t border-line sm:columns-2">
      {items.map((o) => {
        // While you type, a family found by one of its variations shows those variations.
        const hit = want && !plain(o.label).includes(want) ? o.variations.filter((v) => plain(v.label).includes(want)) : null;
        return (
          <li key={o.tag} className="break-inside-avoid border-b border-line py-2">
            <div className="flex items-center gap-3">
              <Link href={href(o.tag)} className="min-w-0 flex-1 truncate text-body font-semibold underline-offset-2 hover:underline">
                {o.label}
              </Link>
              <span className="tabular shrink-0 text-small text-ink-soft" title="Puzzles that came out of this opening">
                {o.count}
              </span>
            </div>
            {o.variations.length > 0 && (
              <Disclosure
                key={`${o.tag}-${hit ? "hit" : "idle"}`}
                title={<span className="text-small font-normal text-ink-soft">{o.variations.length} {o.variations.length === 1 ? "variation" : "variations"}</span>}
                defaultOpen={!!hit}
                variant="quiet"
                className="mt-1 border-t-0"
              >
                <ul className="border-l border-line pl-3">
                  {(hit ?? o.variations).map((v) => (
                    <li key={v.tag} className="flex items-center gap-3 py-1">
                      <Link href={href(v.tag)} className="min-w-0 flex-1 truncate text-small underline-offset-2 hover:underline">
                        {v.label}
                      </Link>
                      <span className="tabular shrink-0 text-small text-ink-soft">{v.count}</span>
                    </li>
                  ))}
                </ul>
              </Disclosure>
            )}
          </li>
        );
      })}
    </ul>
  );

  return (
    <>
      <label className="relative mt-5 block max-w-sm">
        <span className="sr-only">Find an opening</span>
        <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-soft" />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Find an opening"
          className="h-10 w-full rounded-control border border-line-strong bg-paper pl-9 pr-3 text-body outline-none focus:border-brass"
        />
      </label>
      {yours.length > 0 && (
        <section aria-labelledby="sec-yours" className="mt-8">
          <h2 id="sec-yours" className="text-h3">
            The openings you play
          </h2>
          {list(yours)}
        </section>
      )}
      {rest.length > 0 && (
        <section aria-labelledby="sec-all" className="mt-8">
          <h2 id="sec-all" className="text-h3">
            {yours.length > 0 ? "Every other opening" : "Every opening"}
          </h2>
          {list(rest)}
        </section>
      )}
      {shown.length === 0 && <p className="mt-8 text-body text-ink-soft">No opening by that name has puzzles.</p>}
    </>
  );
}

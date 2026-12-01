"use client";

import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { ROW_ACTION } from "@/components/ui/Text";

export interface EcoRow {
  eco: string;
  name: string | null;
  fen: string | null;
  games: number;
}

const GROUPS: [string, string][] = [
  ["A", "Flank openings, and 1.d4 without 1…d5"],
  ["B", "Semi-open games other than the French"],
  ["C", "Open games (1.e4 e5) and the French"],
  ["D", "Closed games (1.d4 d5) and the Grünfeld"],
  ["E", "Indian defenses"],
];
const fmt = new Intl.NumberFormat("en-GB");

/** ECO codes grouped A to E; a group's codes are drawn when it's opened. */
export function EcoTable({ rows }: { rows: EcoRow[] }) {
  const [open, setOpen] = useState<Set<string>>(new Set());
  const max = Math.max(...rows.map((r) => r.games));
  return (
    <div className="mt-6 flex flex-col">
      {GROUPS.map(([letter, title]) => {
        const group = rows.filter((r) => r.eco.startsWith(letter));
        if (group.length === 0) return null;
        const sum = group.reduce((n, r) => n + r.games, 0);
        const isOpen = open.has(letter);
        return (
          <section key={letter} className="border-t border-line">
            <h2>
              <button
                type="button"
                aria-expanded={isOpen}
                onClick={() => {
                  const next = new Set(open);
                  if (isOpen) next.delete(letter);
                  else next.add(letter);
                  setOpen(next);
                }}
                className="flex w-full flex-wrap items-baseline gap-x-3 py-3 text-left text-h3 hover:text-brass-text"
              >
                <ChevronRight aria-hidden className={`size-4 self-center transition-transform ${isOpen ? "rotate-90" : ""}`} />
                {letter}: {title}
                <span className="tabular text-small font-normal text-ink-soft">
                  {group.length} codes, {fmt.format(sum)} games
                </span>
              </button>
            </h2>
            {isOpen && (
              <ul className="mb-4 border-t border-line">
                {group.map((r) => (
                  <li key={r.eco} className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-line py-1.5 text-small">
                    <span className="tabular w-10 shrink-0 font-semibold">{r.eco}</span>
                    <span className="min-w-0 flex-1 truncate">{r.name ?? <span className="text-ink-faint">Unnamed</span>}</span>
                    <span className="hidden h-1.5 w-32 overflow-hidden rounded-full bg-line sm:block" aria-hidden>
                      <span className="block h-full rounded-full bg-brass" style={{ width: `${Math.max(1, (r.games / max) * 100)}%` }} />
                    </span>
                    <span className="tabular w-24 shrink-0 text-right text-ink-soft">{fmt.format(r.games)}</span>
                    <Link href={`/games/databases?ecoFrom=${r.eco}&ecoTo=${r.eco}`} className={`shrink-0 ${ROW_ACTION}`} aria-label={`Games with ${r.eco}`}>
                      Games
                    </Link>
                    {r.fen ? (
                      <Link href={`/games/databases/report?fen=${encodeURIComponent(r.fen)}`} className={`shrink-0 ${ROW_ACTION}`} aria-label={`Opening report for ${r.eco}`}>
                        Report
                      </Link>
                    ) : (
                      <span className="w-[3.1rem] shrink-0" />
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );
}

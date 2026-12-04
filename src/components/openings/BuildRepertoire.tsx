"use client";

import { BookmarkPlus, Check } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { ProgressBar } from "@/components/ui/Progress";
import type { Color } from "@/lib/chess/types";
import { ROW_LINK, GROUP_HEAD } from "@/components/ui/Text";

export interface PlanRow {
  slug: string;
  name: string;
  side: Color;
  games: number;
  score: number | null;
  chapters: number;
  done: number;
}

type Outcome = { added: number; kept: number } | { error: string };

/**
 * Build my repertoire (PLAN-4 phase 34): the lessons that match what you
 * actually play and face, added to your repertoire in one go. Where you
 * already have a move of your own, it stays.
 */
export function BuildRepertoire({ rows }: { rows: PlanRow[] }) {
  const [busy, setBusy] = useState(false);
  const [results, setResults] = useState<Record<string, Outcome>>({});
  const finished = Object.keys(results).length === rows.length && rows.length > 0;

  const build = async () => {
    setBusy(true);
    for (const r of rows) {
      try {
        const res = await fetch("/api/repertoire", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ action: "addOpening", side: r.side, slug: r.slug }),
        });
        const j = (await res.json()) as { added?: number; conflicts?: unknown[]; error?: string };
        setResults((x) => ({ ...x, [r.slug]: res.ok ? { added: j.added ?? 0, kept: j.conflicts?.length ?? 0 } : { error: j.error ?? "Couldn't add it." } }));
      } catch {
        setResults((x) => ({ ...x, [r.slug]: { error: "Couldn't reach the app's server." } }));
      }
    }
    setBusy(false);
  };

  const totals = { added: 0, kept: 0, failed: 0 };
  for (const r of Object.values(results)) {
    if ("error" in r) totals.failed++;
    else {
      totals.added += r.added;
      totals.kept += r.kept;
    }
  }

  const table = (side: Color) => {
    const list = rows.filter((r) => r.side === side);
    if (list.length === 0) return null;
    return (
      <div className="min-w-0">
        <h3 className={GROUP_HEAD}>As {side === "white" ? "White" : "Black"}</h3>
        <ul className="mt-1 border-t border-line">
          {list.map((r) => {
            const out = results[r.slug];
            return (
              <li key={r.slug} className="flex items-start gap-3 border-b border-line py-2 text-small" title={r.score !== null ? `${r.name} — You score ${r.score}% in ${r.games} games` : r.name}>
                <Link href={`/learn/${r.slug}`} className={`min-w-0 flex-1 leading-snug ${ROW_LINK}`}>
                  {r.name}
                </Link>
                <span className="tabular shrink-0 pt-0.5 text-ink-soft">{r.games} games</span>
                <span className="tabular flex w-28 shrink-0 justify-end pt-0.5 text-ink-soft">
                  {out ? (
                    "error" in out ? (
                      <span className="text-blunder">Not added</span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-good">
                        <Check aria-hidden className="size-3.5" />
                        {out.added > 0 ? `${out.added} moves` : "Already in"}
                      </span>
                    )
                  ) : (
                    <ProgressBar done={r.done} total={r.chapters} count tone={r.done === r.chapters ? "good" : "brass"} label={`${r.done} of ${r.chapters} lessons learned`} className="flex w-28" />
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      </div>
    );
  };

  return (
    <div>
      <div className="grid gap-x-10 gap-y-6 md:grid-cols-2">
        {table("white")}
        {table("black")}
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Button variant="primary" onClick={build} disabled={busy || finished} icon={<BookmarkPlus aria-hidden className="size-4" />}>
          {busy ? "Adding…" : finished ? "Repertoire built" : "Build my repertoire from these"}
        </Button>
        <p aria-live="polite" className="max-w-[60ch] text-small text-ink-soft">
          {finished
            ? `Added ${totals.added} ${totals.added === 1 ? "move" : "moves"}.${totals.kept > 0 ? ` In ${totals.kept} ${totals.kept === 1 ? "place" : "places"} you already had a move of your own, so it was kept.` : ""}${totals.failed > 0 ? ` ${totals.failed} couldn't be added.` : ""} They now come up in your opening review. `
            : "Adds these lessons' lines to your repertoire. Moves you chose yourself are kept."}
          {finished && (
            <Link href="/learn/repertoire" className="font-semibold text-brass-text underline-offset-2 hover:underline">
              Open your repertoire
            </Link>
          )}
        </p>
      </div>
    </div>
  );
}

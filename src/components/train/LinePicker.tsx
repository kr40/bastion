"use client";

import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { ButtonLink } from "@/components/ui/Button";

interface Line {
  side: "white" | "black";
  path: string[];
  sans: string[];
  name: string | null;
  cards: number;
}

const numbered = (sans: string[]) => sans.map((s, i) => (i % 2 === 0 ? `${i / 2 + 1}.${s}` : s)).join(" ");

/** Choose one line of the moves you're learning (repertoire and lessons) to drill now, due or not. */
export function LinePicker() {
  const [lines, setLines] = useState<Line[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    fetch("/api/train/session?deck=opening&lines=1")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("Couldn't load your lines."))))
      .then((d: Line[]) => live && setLines(d))
      .catch((e: Error) => live && setError(e.message));
    return () => {
      live = false;
    };
  }, []);

  if (error) return <p className="mt-6 text-body text-blunder">{error}</p>;
  if (!lines) return <div className="skeleton mt-6 h-48 w-full" aria-busy aria-label="Loading your lines" />;
  if (lines.length === 0)
    return (
      <div className="mt-6">
        <p className="text-body text-ink-soft">No lines yet. Finish an opening lesson or build your repertoire, and each line can be drilled here.</p>
        <div className="mt-3 flex gap-2">
          <ButtonLink href="/learn" variant="primary">
            Find an opening
          </ButtonLink>
          <ButtonLink href="/learn/repertoire" variant="secondary">
            My repertoire
          </ButtonLink>
        </div>
      </div>
    );

  return (
    <div className="mt-6 flex flex-col gap-8">
      {(["white", "black"] as const).map((side) => {
        const list = lines.filter((l) => l.side === side);
        if (list.length === 0) return null;
        return (
          <section key={side} aria-labelledby={`lines-${side}`}>
            <h2 id={`lines-${side}`} className="text-h3">
              As {side === "white" ? "White" : "Black"}
            </h2>
            <ul className="mt-2 border-t border-line">
              {list.map((l) => (
                <li key={l.path.join(",")} className="border-b border-line">
                  <Link href={`/train/openings/line?side=${side}&line=${l.path.join(",")}`} className="flex items-center gap-4 px-1 py-2.5 hover:bg-surface-sunk">
                    <span className="min-w-0 flex-1">
                      <span className="block text-body font-semibold">{l.name ?? "Unnamed line"}</span>
                      <span className="block truncate text-small text-ink-soft">{numbered(l.sans)}</span>
                    </span>
                    <span className="tabular shrink-0 text-small text-ink-soft">
                      {l.cards} {l.cards === 1 ? "move" : "moves"}
                    </span>
                    <ChevronRight aria-hidden className="size-5 shrink-0 text-ink-faint" />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

"use client";

import { useMemo, useState } from "react";
import { ButtonLink } from "@/components/ui/Button";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { Num } from "@/components/ui/Text";
import type { Color } from "@/lib/chess/types";

export interface FacingRow {
  name: string;
  as: Color;
  games: number;
  score: number;
  fen: string;
  lesson: { slug: string; name: string } | null;
}

type SideFilter = "all" | "white" | "black";
type SortKey = "cost" | "lowest" | "games";

export function FacingList({ rows }: { rows: FacingRow[] }) {
  const [side, setSide] = useState<SideFilter>("all");
  const [sort, setSort] = useState<SortKey>("cost");

  const visible = useMemo(() => {
    const filtered = side === "all" ? rows : rows.filter((r) => r.as === side);
    const sorted = [...filtered].sort((a, b) => {
      if (sort === "lowest") return a.score - b.score || b.games - a.games;
      if (sort === "games") return b.games - a.games || a.score - b.score;
      const lossA = a.games * Math.max(0, 50 - a.score);
      const lossB = b.games * Math.max(0, 50 - b.score);
      return lossB - lossA || a.score - b.score || b.games - a.games;
    });
    return sorted.slice(0, 25);
  }, [rows, side, sort]);

  return (
    <>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <SegmentedControl
          label="Filter by color"
          value={side}
          onChange={setSide}
          options={[
            { value: "all", label: "All" },
            { value: "white", label: "As White" },
            { value: "black", label: "As Black" },
          ]}
        />
        <label className="flex items-center gap-2 text-small">
          <span className="text-ink-soft">Sort by</span>
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value as SortKey)}
            className="h-9 rounded-control border border-line-strong bg-surface pl-3 text-small"
          >
            <option value="cost">Biggest point loss</option>
            <option value="lowest">Lowest score %</option>
            <option value="games">Most games</option>
          </select>
        </label>
      </div>
      <ul className="mt-4 border-t border-line">
        {visible.map((f) => (
          <li key={`${f.as}|${f.name}`} className="border-b border-line py-4">
            <div className="flex flex-wrap items-start gap-x-6 gap-y-2">
              <div className="min-w-0 flex-1">
                <p className="text-body font-semibold">{f.name}</p>
                <p className="text-small text-ink-soft">
                  <Num>{f.games}</Num> {f.games === 1 ? "game" : "games"} as {f.as === "white" ? "White" : "Black"}. You scored{" "}
                  <Num tone={f.score < 45 ? "bad" : f.score >= 55 ? "good" : undefined}>{f.score}%</Num>.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {f.lesson && (
                  <ButtonLink href={`/learn/${f.lesson.slug}`} variant="secondary" title={f.lesson.name}>
                    Lesson
                  </ButtonLink>
                )}
                <ButtonLink href={`/learn/prep/board?side=${f.as}&fen=${encodeURIComponent(f.fen)}`} variant="quiet">
                  Prepare on the board
                </ButtonLink>
              </div>
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}

"use client";

import { DataTable } from "@/components/ui/DataTable";

export type OpeningRow = { key: string; family: string; as: "white" | "black"; games: number; score: number; afterOpening: number | null; href: string };

/** Your openings with how they go, sortable by any column. */
export function OpeningsTable({ rows }: { rows: OpeningRow[] }) {
  return (
    <DataTable
      rows={rows}
      rowKey={(o) => o.key}
      rowHref={(o) => o.href}
      storageKey="insights-openings"
      initialSort={{ id: "games", dir: "desc" }}
      caption="Your openings"
      minWidth="34rem"
      columns={[
        { id: "family", header: "Opening", sortValue: (o) => o.family, cell: (o) => <span className="font-semibold">{o.family}</span> },
        { id: "as", header: "You", sortValue: (o) => o.as, cell: (o) => <span className="text-ink-soft">{o.as === "white" ? "White" : "Black"}</span> },
        { id: "games", header: "Games", align: "right", sortValue: (o) => o.games, cell: (o) => <span className="tabular">{o.games}</span> },
        { id: "score", header: "Score", align: "right", sortValue: (o) => o.score, cell: (o) => <span className="tabular">{o.score}%</span> },
        {
          id: "after",
          header: "After move 12",
          align: "right",
          sortValue: (o) => o.afterOpening,
          cell: (o) => <span className="tabular">{o.afterOpening === null ? "–" : `${o.afterOpening}%`}</span>,
        },
      ]}
    />
  );
}

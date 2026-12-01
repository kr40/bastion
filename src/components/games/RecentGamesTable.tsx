"use client";

import type { ReactNode } from "react";
import { type Column, DataTable } from "@/components/ui/DataTable";

export type RecentGame = {
  id: string;
  outcome: "win" | "loss" | "draw" | null;
  opponent: string;
  rating: number | null;
  /** The side you had. */
  colour: "white" | "black" | null;
  /** "Blitz 3+0" */
  time: string;
  /** The opening and the length, for the row's tooltip. */
  about: string;
  accuracy: number | null;
  pending: boolean;
  played: string;
  playedAt: number | null;
};

const BADGE = {
  win: { letter: "W", label: "Win", className: "bg-good-wash text-good" },
  loss: { letter: "L", label: "Loss", className: "bg-blunder-wash text-blunder" },
  draw: { letter: "D", label: "Draw", className: "bg-surface-sunk text-ink-soft" },
  none: { letter: "–", label: "No result", className: "bg-surface-sunk text-ink-soft" },
};

/**
 * Today's short lists of your games (Recent games, and New games above it), on the shared table so
 * they read and behave like the full list. `actions` adds a last column of things to do with a game
 * ("6 mistakes to fix", "Own look first"); the row itself still opens the game.
 */
export function RecentGamesTable({ rows, caption = "Recent games", actions }: { rows: RecentGame[]; caption?: string; actions?: (g: RecentGame) => ReactNode }) {
  const last: Column<RecentGame>[] = actions ? [{ id: "next", header: "Next", srOnlyHeader: true, align: "right", className: "whitespace-nowrap", responsive: "@max-[460px]:hidden", cell: (g) => actions(g) }] : [];
  return (
    <DataTable
      rows={rows}
      rowKey={(g) => g.id}
      rowHref={(g) => `/games/${g.id}`}
      caption={caption}
      minWidth="0"
      columns={[
        {
          id: "result",
          header: "Result",
          srOnlyHeader: true,
          className: "w-12",
          sortValue: (g) => g.outcome ?? "",
          cell: (g) => {
            const b = BADGE[g.outcome ?? "none"];
            return (
              <span role="img" aria-label={b.label} className={`grid size-7 place-items-center rounded-[3px] text-caption font-semibold ${b.className}`}>
                {b.letter}
              </span>
            );
          },
        },
        {
          id: "opponent",
          header: "Opponent",
          className: "w-full max-w-0 truncate",
          sortValue: (g) => g.opponent.toLowerCase(),
          cell: (g) => (
            <>
              <span className="font-semibold" title={g.about}>
                {g.opponent}
              </span>
              {g.rating ? <span className="tabular text-ink-soft"> {g.rating}</span> : null}
            </>
          ),
        },
        { id: "colour", header: "You", className: "whitespace-nowrap", responsive: "@max-[520px]:hidden", sortValue: (g) => g.colour ?? "", cell: (g) => <span className="text-ink-soft">{g.colour === "white" ? "White" : g.colour === "black" ? "Black" : ""}</span> },
        { id: "time", header: "Time", className: "whitespace-nowrap", responsive: actions ? "@max-[620px]:hidden" : "@max-[440px]:hidden", sortValue: (g) => g.time, cell: (g) => <span className="text-ink-soft">{g.time}</span> },
        {
          id: "accuracy",
          header: "Accuracy",
          align: "right",
          sortValue: (g) => g.accuracy,
          cell: (g) => <span className="tabular font-semibold">{g.accuracy !== null ? `${g.accuracy}%` : g.pending ? "…" : ""}</span>,
        },
        { id: "played", header: "Played", align: "right", className: "whitespace-nowrap", responsive: actions ? "@max-[760px]:hidden" : undefined, sortValue: (g) => g.playedAt, cell: (g) => <span className="text-ink-soft">{g.played}</span> },
        ...last,
      ]}
    />
  );
}

"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { type Column, DataTable } from "@/components/ui/DataTable";
import { haptic } from "@/lib/haptics";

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
 * Today's short lists of your games (Recent games, and New games above it).
 * Mobile (< md): Material Design 3 Match Cards with always-visible action chips.
 * Desktop (md+): shared DataTable unchanged.
 */
export function RecentGamesTable({ rows, caption = "Recent games", actions }: { rows: RecentGame[]; caption?: string; actions?: (g: RecentGame) => ReactNode }) {
  const last: Column<RecentGame>[] = actions ? [{ id: "next", header: "Next", srOnlyHeader: true, align: "right", className: "whitespace-nowrap", responsive: "@max-[460px]:hidden", cell: (g) => actions(g) }] : [];
  return (
    <>
      {/* Mobile (< md): Material Design 3 Match Cards */}
      <ul aria-label={caption} className="mt-2.5 flex flex-col gap-2.5 md:hidden">
        {rows.map((g) => {
          const b = BADGE[g.outcome ?? "none"];
          const rowActions = actions?.(g);
          return (
            <li key={g.id} className="overflow-hidden rounded-2xl border border-line bg-surface">
              <Link
                href={`/games/${g.id}`}
                onClick={() => haptic("tap")}
                className="m3-press flex items-center gap-3 px-3.5 py-3"
              >
                <span role="img" aria-label={b.label} className={`grid size-9 shrink-0 place-items-center rounded-full text-small font-bold ${b.className}`}>
                  {b.letter}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline gap-1.5">
                    <span className="truncate text-body font-semibold text-ink">{g.opponent}</span>
                    {g.rating ? <span className="tabular shrink-0 text-caption text-ink-soft">{g.rating}</span> : null}
                  </div>
                  <p className="mt-0.5 truncate text-caption text-ink-soft">
                    {g.colour ? `${g.colour === "white" ? "White" : "Black"} · ` : ""}
                    {g.time ? `${g.time} · ` : ""}
                    {g.about}
                  </p>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-0.5 text-right">
                  {g.accuracy !== null ? (
                    <span className="tabular rounded-full bg-surface-sunk px-2 py-0.5 text-caption font-semibold text-ink">{g.accuracy}%</span>
                  ) : g.pending ? (
                    <span className="text-caption text-ink-faint">Analyzing…</span>
                  ) : null}
                  {g.played && <span className="text-caption text-ink-faint">{g.played}</span>}
                </div>
              </Link>
              {rowActions && (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-line/70 bg-surface-sunk/35 px-3.5 py-2">
                  {rowActions}
                </div>
              )}
            </li>
          );
        })}
      </ul>

      {/* Desktop / tablet (md+): unchanged shared DataTable */}
      <div className="hidden md:block">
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
      </div>
    </>
  );
}

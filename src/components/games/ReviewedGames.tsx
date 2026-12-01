"use client";

import { X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { type Column, DataTable } from "@/components/ui/DataTable";
import { ConfirmDialog } from "@/components/ui/Dialog";

interface Row {
  id: string;
  white: string;
  black: string;
  whiteRating: number | null;
  blackRating: number | null;
  result: string;
  openingName: string | null;
  eco: string | null;
  importedAt: string | null;
  analysisStatus: string;
  accuracy: { white: number; black: number } | null;
  from: "broadcast" | "masters" | "database" | null;
  event: string | null;
  year: string | null;
  plies: number;
}

const FROM: Record<NonNullable<Row["from"]>, string> = { broadcast: "A broadcast", masters: "The masters database", database: "A reference database" };
const SCORE: Record<string, string> = { "1-0": "1–0", "0-1": "0–1", "1/2-1/2": "½–½" };

/**
 * The database "Reviewed games" (PLAN-8, step 1): other people's games that were given a review,
 * from a broadcast, a reference database or the masters. The app keeps it; a game is added by
 * "Review this game" and taken out here. Opening one opens its review.
 */
export function ReviewedGames() {
  const [games, setGames] = useState<Row[] | null>(null);
  const [confirmRow, setConfirmRow] = useState<Row | null>(null);
  const load = useCallback(() => {
    fetch("/api/games?kept=1")
      .then((r) => r.json())
      .then((j: { games?: Row[] }) => setGames(j.games ?? []))
      .catch(() => setGames([]));
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const doForget = async (g: Row) => {
    await fetch("/api/games", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "forget", ids: [g.id] }) }).catch(() => null);
    load();
  };

  const columns: Column<Row>[] = [
    {
      id: "result",
      header: "Result",
      className: "w-16 whitespace-nowrap",
      sortValue: (g) => g.result,
      cell: (g) => <span className="tabular font-semibold">{SCORE[g.result] ?? "–"}</span>,
    },
    {
      id: "white",
      header: "White",
      // The three columns of words share the width that is left and cut a long name short, so the table never scrolls sideways.
      className: "w-[19%] max-w-0",
      sortValue: (g) => g.white,
      cell: (g) => (
        <span className="block truncate">
          <span className="font-semibold">{g.white}</span>
          {g.whiteRating ? <span className="tabular ml-1.5 text-caption text-ink-soft">{g.whiteRating}</span> : null}
        </span>
      ),
    },
    {
      id: "black",
      header: "Black",
      className: "w-[19%] max-w-0",
      sortValue: (g) => g.black,
      cell: (g) => (
        <span className="block truncate">
          <span className="font-semibold">{g.black}</span>
          {g.blackRating ? <span className="tabular ml-1.5 text-caption text-ink-soft">{g.blackRating}</span> : null}
        </span>
      ),
    },
    {
      id: "event",
      header: "Event",
      className: "max-w-0",
      responsive: "@max-[640px]:hidden",
      sortValue: (g) => g.event ?? "",
      cell: (g) => (
        <span className="block truncate text-ink-soft" title={[g.event, g.openingName, g.from ? FROM[g.from] : null].filter(Boolean).join(". ")}>
          {[g.event, g.year && !g.event?.includes(g.year) ? g.year : null].filter(Boolean).join(", ") || (g.from ? FROM[g.from] : "–")}
        </span>
      ),
    },
    {
      id: "moves",
      header: "Moves",
      align: "right",
      className: "w-16",
      responsive: "@max-[520px]:hidden",
      sortValue: (g) => g.plies,
      cell: (g) => <span className="tabular">{Math.ceil(g.plies / 2)}</span>,
    },
    {
      id: "accuracy",
      header: "Accuracy",
      align: "right",
      className: "w-28 whitespace-nowrap",
      sortValue: (g) => g.accuracy?.white ?? -1,
      cell: (g) =>
        g.accuracy ? (
          <span className="tabular" title="White's accuracy, then Black's">
            {g.accuracy.white}% <span className="text-ink-faint">/</span> {g.accuracy.black}%
          </span>
        ) : (
          <span className="text-caption text-ink-soft">{g.analysisStatus === "error" ? "The review failed" : "Being reviewed…"}</span>
        ),
    },
    {
      id: "when",
      header: "Reviewed",
      align: "right",
      className: "w-28 whitespace-nowrap",
      responsive: "@max-[760px]:hidden",
      sortValue: (g) => (g.importedAt ? new Date(g.importedAt).getTime() : 0),
      cell: (g) => <span className="tabular text-ink-soft">{g.importedAt ? new Date(g.importedAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "–"}</span>,
    },
    {
      id: "forget",
      header: "Take out",
      srOnlyHeader: true,
      className: "w-9",
      cell: (g) => (
        <button
          type="button"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setConfirmRow(g);
          }}
          aria-label={`Take ${g.white} vs ${g.black} out of Reviewed games`}
          title="Take it out of Reviewed games"
          className="grid size-7 place-items-center rounded-control text-ink-soft hover:bg-surface-sunk hover:text-ink"
        >
          <X aria-hidden className="size-4" />
        </button>
      ),
    },
  ];

  if (!games) return <div className="skeleton mt-4 h-40 w-full" />;
  if (games.length === 0)
    return (
      <p className="mt-4 max-w-[62ch] rounded-panel border border-dashed border-line-strong px-4 py-4 text-small text-ink-soft">
        No game has been reviewed yet. Open a game from a broadcast, a database or the masters and press &ldquo;Review this game&rdquo;: it is analyzed, kept here with its review, and never counted in your own numbers.
      </p>
    );
  return (
    <div className="mt-4">
      <DataTable rows={games} rowKey={(g) => g.id} rowHref={(g) => `/games/databases/mine/reviewed/${g.id}`} caption="Reviewed games" minWidth="0" columns={columns} />
      {confirmRow && (
        <ConfirmDialog
          title="Remove from Reviewed games?"
          body={`Take ${confirmRow.white} vs ${confirmRow.black} out of Reviewed games? Its review goes with it. The game itself stays where it came from.`}
          confirmLabel="Remove"
          tone="danger"
          onConfirm={() => void doForget(confirmRow)}
          onClose={() => setConfirmRow(null)}
        />
      )}
    </div>
  );
}

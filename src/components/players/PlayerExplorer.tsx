"use client";

import { Download, Search, UserRound } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { type Column, DataTable, type Sort } from "@/components/ui/DataTable";
import { playerHref } from "./PlayerView";

interface Row {
  name: string;
  games: number;
  wins: number;
  draws: number;
  losses: number;
  peak: number | null;
  rating: number | null;
  firstYear: number | null;
  lastYear: number | null;
  title: string | null;
}
interface FideState {
  players: number;
  updatedAt: number | null;
  job: { stage: "idle" | "downloading" | "reading" | "saving" | "done" | "error"; done: number; total: number; error?: string };
}

const fmt = new Intl.NumberFormat("en-GB");
const field = "h-10 rounded-control border border-line-strong bg-paper px-3 text-small text-ink outline-none focus:border-brass";
const score = (r: Row) => {
  const d = r.wins + r.draws + r.losses;
  return d ? Math.round(((r.wins + r.draws / 2) / d) * 100) : null;
};

const columns: Column<Row>[] = [
  {
    id: "name",
    header: "Player",
    className: "max-w-[18rem] truncate",
    sortValue: (r) => r.name,
    cell: (r) => (
      <>
        {r.title && <span className="mr-1.5 text-caption font-semibold text-brass-text">{r.title}</span>}
        <span className="font-semibold">{r.name}</span>
      </>
    ),
  },
  { id: "rating", header: "Latest", align: "right", cell: (r) => <span className="tabular">{r.rating ?? ""}</span> },
  { id: "peak", header: "Peak", align: "right", sortValue: (r) => r.peak, cell: (r) => <span className="tabular text-ink-soft">{r.peak ?? ""}</span> },
  { id: "games", header: "Games", align: "right", sortValue: (r) => r.games, cell: (r) => <span className="tabular">{fmt.format(r.games)}</span> },
  { id: "score", header: "Score", align: "right", cell: (r) => <span className="tabular text-ink-soft">{score(r) !== null ? `${score(r)}%` : ""}</span> },
  { id: "years", header: "Years", cell: (r) => <span className="tabular text-ink-soft">{r.firstYear ? `${r.firstYear} to ${r.lastYear}` : ""}</span> },
];

/** Every player in your databases: search by name, filter by title and rating, sort by games or rating. */
export function PlayerExplorer() {
  const [form, setForm] = useState({ query: "", nameMode: "starts", title: "", minGames: "", ratingFrom: "", ratingTo: "" });
  const [sort, setSort] = useState<Sort>({ id: "games", dir: "desc" });
  const [page, setPage] = useState(0);
  const [data, setData] = useState<{ players: Row[]; more: boolean; ms: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fide, setFide] = useState<FideState | null>(null);

  const run = useCallback(
    (f: typeof form, s: Sort, p: number) => {
      const q = new URLSearchParams({ sort: s?.id === "peak" ? "rating" : s?.id === "name" ? "name" : "games", limit: "50", offset: String(p * 50) });
      for (const [k, v] of Object.entries(f)) if (v.trim()) q.set(k, v.trim());
      fetch(`/api/players?${q}`)
        .then(async (r) => {
          const j = await r.json();
          if (!r.ok) throw new Error(j.error ?? "The search didn't work.");
          setData(j);
          setError(null);
          setPage(p);
        })
        .catch((e) => setError((e as Error).message));
    },
    [],
  );
  useEffect(() => {
    run(form, sort, 0);
    // The first page on arrival; after that, searches run on submit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const loadFide = useCallback(() => {
    fetch("/api/players?fide=1")
      .then((r) => r.json())
      .then(setFide)
      .catch(() => {});
  }, []);
  useEffect(() => {
    loadFide();
  }, [loadFide]);
  const fideBusy = fide && ["downloading", "reading", "saving"].includes(fide.job.stage);
  useEffect(() => {
    if (!fideBusy) return;
    const t = setInterval(loadFide, 1000);
    return () => clearInterval(t);
  }, [fideBusy, loadFide]);

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm({ ...form, [k]: e.target.value });

  return (
    <div className="mt-6">
      <div className="flex flex-wrap items-center justify-between gap-3 text-small">
        <Link href="/games/players/me" className="inline-flex items-center gap-1.5 font-semibold text-brass-text hover:underline">
          <UserRound aria-hidden className="size-4" />
          Your own page
        </Link>
        <p className="flex flex-wrap items-center gap-2 text-ink-soft" aria-live="polite">
          {fide?.job.stage === "downloading"
            ? `Downloading FIDE's list: ${fmt.format(Math.round(fide.job.done / 1e6))}${fide.job.total ? ` of ${fmt.format(Math.round(fide.job.total / 1e6))}` : ""} MB`
            : fide?.job.stage === "reading"
              ? "Reading FIDE's list…"
              : fide?.job.stage === "saving"
                ? `Saving ${fmt.format(fide.job.done)} of ${fmt.format(fide.job.total)} players`
                : fide?.job.stage === "error"
                  ? `FIDE's list couldn't be downloaded: ${fide.job.error}`
                  : fide?.players
                    ? `FIDE ratings: ${fmt.format(fide.players)} players, from ${new Date(fide.updatedAt ?? 0).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}`
                    : "FIDE ratings aren't downloaded yet."}
          {!fideBusy && (
            <Button
              variant="quiet"
              onClick={() => void fetch("/api/players", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "fide-download" }) }).then(loadFide)}
              icon={<Download aria-hidden className="size-4" />}
            >
              {fide?.players ? "Update" : "Download FIDE's list (about 40 MB)"}
            </Button>
          )}
        </p>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          run(form, sort, 0);
        }}
        className="mt-4 flex flex-wrap items-end gap-2"
      >
        <label className="text-caption text-ink-soft">
          Name
          <input value={form.query} onChange={set("query")} placeholder="Surname, First" className={`${field} mt-1 block w-64`} />
        </label>
        <label className="text-caption text-ink-soft">
          <span className="sr-only">How names match</span>
          <select value={form.nameMode} onChange={set("nameMode")} className={`${field} mt-1 block`}>
            <option value="starts">Starts with</option>
            <option value="contains">Contains</option>
          </select>
        </label>
        <label className="text-caption text-ink-soft">
          Title
          <select value={form.title} onChange={set("title")} className={`${field} mt-1 block`}>
            <option value="">Any</option>
            {["GM", "IM", "WGM", "FM", "WIM", "CM", "WFM"].map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </label>
        <label className="text-caption text-ink-soft">
          Peak from
          <input value={form.ratingFrom} onChange={set("ratingFrom")} inputMode="numeric" className={`${field} mt-1 block w-24`} />
        </label>
        <label className="text-caption text-ink-soft">
          to
          <input value={form.ratingTo} onChange={set("ratingTo")} inputMode="numeric" className={`${field} mt-1 block w-24`} />
        </label>
        <label className="text-caption text-ink-soft">
          At least games
          <input value={form.minGames} onChange={set("minGames")} inputMode="numeric" className={`${field} mt-1 block w-24`} />
        </label>
        <Button type="submit" variant="primary" icon={<Search aria-hidden className="size-4" />}>
          Search
        </Button>
      </form>

      {error && (
        <p role="alert" className="mt-3 text-small text-blunder">
          {error}
        </p>
      )}
      <div className="mt-6">
        {!data ? (
          <div className="skeleton h-40 w-full" />
        ) : data.players.length === 0 ? (
          <p className="rounded-panel border border-dashed border-line-strong px-4 py-5 text-small text-ink-soft">No players match. Add a database under Databases to see its players here.</p>
        ) : (
          <>
            <DataTable
              rows={data.players}
              rowKey={(r) => r.name}
              rowHref={(r) => playerHref(r.name)}
              caption="Players"
              minWidth="680px"
              maxHeight="calc(100dvh - 20rem)"
              columns={columns}
              sort={sort}
              onSortChange={(s) => {
                setSort(s);
                run(form, s, 0);
              }}
            />
            <div className="mt-2 flex items-center gap-1 text-small">
              <Button variant="quiet" disabled={page === 0} onClick={() => run(form, sort, page - 1)}>
                Previous
              </Button>
              <Button variant="quiet" disabled={!data.more} onClick={() => run(form, sort, page + 1)}>
                Next
              </Button>
              <span className="tabular ml-2 text-ink-faint">{Math.round(data.ms)} ms</span>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

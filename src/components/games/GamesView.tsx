"use client";

import { Download, RefreshCw, RotateCcw, Search, SlidersHorizontal, X } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { SYNCED_EVENT } from "@/components/shell/AutoSync";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { Button } from "@/components/ui/Button";
import { type Column, DataTable } from "@/components/ui/DataTable";
import { Dialog } from "@/components/ui/Dialog";
import { PageHeader } from "@/components/ui/PageHeader";
import { formatDayLabel, outcomeOf } from "@/lib/games/outcome";
import { haptic } from "@/lib/haptics";
import { type ConnectedAccountInfo, ImportPanel, SOURCE_NAME, type Source } from "./GamesImportPanel";

interface GameRow {
  id: string;
  source: "lichess" | "chesscom" | "pgn" | "practice";
  white: string;
  black: string;
  whiteRating: number | null;
  blackRating: number | null;
  result: string;
  playerColor: "white" | "black" | null;
  timeControl: string | null;
  openingName: string | null;
  eco: string | null;
  /** Half-moves played. */
  plies: number;
  /** Accuracy of each side, and the pieces each side lost for nothing. */
  accuracy: { white: number; black: number; piecesLost?: { white: number; black: number } } | null;
  termination: string | null;
  playedAt: string | null;
  analysisStatus: "pending" | "running" | "done" | "error" | "skipped";
  analysisError: string | null;
  /** One of your games that you haven't opened yet. */
  unseen?: boolean;
  /** 1 for somebody else's game kept for its review (a master game, a game you watched). */
  other?: number;
}

interface Data {
  games: GameRow[];
  status: { running: boolean; current: { gameId: string; done: number; total: number } | null; pending: number; engine: string | null };
  accounts: { lichess?: string; chesscom?: string };
  connectedAccounts?: ConnectedAccountInfo[];
  /** Across your whole history, not only the games listed. */
  counts?: { total: number; done: number; pending: number; skipped: number; error: number };
}

function outcome(g: GameRow): { letter: string; label: string; className: string } {
  const you = g.playerColor;
  if (g.result === "1/2-1/2") return { letter: "D", label: "Draw", className: "bg-surface-sunk text-ink-soft" };
  const whiteWon = g.result === "1-0";
  if (!you) return { letter: whiteWon ? "1-0" : g.result === "0-1" ? "0-1" : "*", label: g.result, className: "bg-surface-sunk text-ink-soft text-caption" };
  const o = outcomeOf(g.result, you);
  if (!o) return { letter: "–", label: "Unfinished", className: "bg-surface-sunk text-ink-soft" };
  return o === "win"
    ? { letter: "W", label: "Win", className: "bg-good-wash text-good" }
    : { letter: "L", label: "Loss", className: "bg-blunder-wash text-blunder" };
}

function opponent(g: GameRow) {
  if (g.playerColor === "white") return { name: g.black, rating: g.blackRating };
  if (g.playerColor === "black") return { name: g.white, rating: g.whiteRating };
  return null;
}

const when = (iso: string | null) => formatDayLabel(iso);

export function GamesView() {
  const [data, setData] = useState<Data | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [filter, setFilterState] = useState<Filter>(START_FILTER);
  // Which kind of game is listed is remembered on this device.
  const setFilter = useCallback((next: Filter | ((f: Filter) => Filter)) => {
    setFilterState((f) => {
      const value = typeof next === "function" ? next(f) : next;
      try {
        localStorage.setItem(KIND_KEY, value.kind);
      } catch {}
      return value;
    });
  }, []);
  useEffect(() => {
    let saved: string | null = null;
    try {
      saved = localStorage.getItem(KIND_KEY);
    } catch {}
    if (!saved || saved === START_FILTER.kind) return;
    const t = setTimeout(() => setFilterState((f) => ({ ...f, kind: saved })), 0);
    return () => clearTimeout(t);
  }, []);
  // Today's "N more not looked at" opens this page with only the new games listed.
  useEffect(() => {
    if (!new URLSearchParams(window.location.search).has("new")) return;
    const t = setTimeout(() => setFilterState((f) => ({ ...f, fresh: true })), 0);
    return () => clearTimeout(t);
  }, []);
  const [importing, setImporting] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [fetching, setFetching] = useState(false);
  // How many of your newest games to list: a whole history can be thousands.
  const [limit, setLimit] = useState(300);
  const [reloadTick, setReloadTick] = useState(0);
  const load = useCallback(() => setReloadTick((n) => n + 1), []);

  useEffect(() => {
    const ctrl = new AbortController();
    fetch(`/api/games?limit=${limit}`, { signal: ctrl.signal })
      .then((res) => (res.ok ? (res.json() as Promise<Data>) : Promise.reject(new Error(String(res.status)))))
      .then((d) => {
        setData(d);
        setLoadError(false);
      })
      .catch((e) => {
        if ((e as Error).name !== "AbortError") setLoadError(true);
      });
    return () => ctrl.abort();
  }, [limit, reloadTick]);

  // Refresh automatically when background AutoSync brings in new games.
  useEffect(() => {
    window.addEventListener(SYNCED_EVENT, load);
    return () => window.removeEventListener(SYNCED_EVENT, load);
  }, [load]);

  const fetchNew = useCallback(async () => {
    setFetching(true);
    try {
      await fetch("/api/sync", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "run" }) });
      load();
    } catch {
      // Ignore transient network errors; table keeps its current rows.
    } finally {
      setFetching(false);
    }
  }, [load]);

  // Poll while games are being analysed: often for a few games, gently for a long backlog.
  const busy = !!data && data.status.pending > 0;
  const backlog = !!data && data.status.pending > 20;
  useEffect(() => {
    if (!busy) return;
    const t = setInterval(load, backlog ? 8000 : 1500);
    return () => clearInterval(t);
  }, [busy, backlog, load]);

  const shown = useMemo(() => (data ? filterGames(data.games, filter) : []), [data, filter]);
  const currentAnalysis = data?.status.current ?? null;
  const columns = useMemo(() => gameColumns(currentAnalysis, load), [currentAnalysis, load]);

  if (loadError && !data) {
    return (
      <>
        <PageHeader title="Games" />
        <p className="mt-10 text-body text-blunder">Couldn&apos;t load your games. Is the app still running?</p>
      </>
    );
  }
  if (!data) {
    return (
      <>
        <PageHeader title="Games" />
        <div className="mt-10 flex flex-col gap-2" aria-busy aria-label="Loading games">
          {Array.from({ length: 5 }, (_, i) => (
            <div key={i} className="skeleton h-16 w-full" />
          ))}
        </div>
      </>
    );
  }

  const connectedList = data.connectedAccounts ?? [];
  const connected = Object.entries(data.accounts).filter(([, v]) => v) as [Source, string][];
  const hasConnected = connectedList.length > 0 || connected.length > 0;
  const total = data.counts?.total ?? data.games.length;
  const fresh = data.games.filter((g) => g.unseen).length;
  const speeds = [...new Set(data.games.map(speedOf).filter((x): x is string => !!x))].sort();
  const hasPractice = data.games.some((g) => g.source === "practice");
  const hasOthers = data.games.some((g) => !!g.other);
  const activeFilterCount =
    (filter.kind !== START_FILTER.kind ? 1 : 0) +
    (filter.account !== "all" ? 1 : 0) +
    (filter.result !== "all" ? 1 : 0) +
    (filter.colour !== "all" ? 1 : 0) +
    (filter.fresh ? 1 : 0);

  const countLabel = busy
    ? `Analyzing ${data.status.pending.toLocaleString("en-GB")}${data.status.engine ? ` with ${data.status.engine}` : ""}…`
    : shown.length === data.games.length
      ? `${data.games.length.toLocaleString("en-GB")}${total > data.games.length ? ` of ${total.toLocaleString("en-GB")}` : ""} games`
      : `${shown.length.toLocaleString("en-GB")} of ${data.games.length.toLocaleString("en-GB")} games`;

  if (data.games.length === 0) {
    return (
      <>
        <PageHeader title="Games" />
        <ImportPanel accounts={data.accounts} connectedAccounts={connectedList} onImported={load} hasGames={false} />
        <p className="mt-6 text-small text-ink-soft">
          Want to see what a review looks like first?{" "}
          <Link href="/games/rookpusher-tue" className="font-semibold text-brass-text underline-offset-2 hover:underline">
            Open an example
          </Link>
          .
        </p>
      </>
    );
  }

  return (
    <>
      <PageHeader
        title="Games"
        actions={
          <>
            {hasConnected && (
              <Button
                variant="primary"
                disabled={fetching}
                onClick={() => void fetchNew()}
                icon={<RefreshCw aria-hidden className={`size-4 ${fetching ? "animate-spin" : ""}`} />}
                className="flex-1 justify-center rounded-full sm:flex-none sm:rounded-control"
              >
                <span className="sm:hidden">{fetching ? "Fetching…" : "Fetch"}</span>
                <span className="hidden sm:inline">{fetching ? "Fetching…" : "Fetch new games"}</span>
              </Button>
            )}
            <Button
              variant="secondary"
              onClick={() => setImporting(true)}
              icon={<Download aria-hidden className="size-4" />}
              className="flex-1 justify-center rounded-full sm:flex-none sm:rounded-control"
            >
              <span className="sm:hidden">Import</span>
              <span className="hidden sm:inline">Import games</span>
            </Button>
          </>
        }
      />
      <section aria-labelledby="games-heading" className="mt-4 md:mt-5">
        {/* Mobile (< md): clean M3 Search bar + Filter sheet button + 1-row quick chips + clean count line (zero overlap) */}
        <div className="flex flex-col gap-2.5 md:hidden">
          <div className="flex items-center gap-2">
            <label className="relative min-w-0 flex-1">
              <span className="sr-only">Search players, openings and ECO codes</span>
              <Search aria-hidden className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-ink-soft" />
              <input
                type="search"
                value={filter.text}
                onChange={(e) => setFilter({ ...filter, text: e.target.value })}
                placeholder="Search games, openings…"
                className="h-11 w-full rounded-full border border-line bg-surface pl-10 pr-9 text-small text-ink outline-none placeholder:text-ink-faint focus:border-brass"
              />
              {filter.text && (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => setFilter({ ...filter, text: "" })}
                  className="absolute right-2 top-1/2 grid size-7 -translate-y-1/2 place-items-center rounded-full text-ink-soft active:bg-surface-sunk"
                >
                  <X aria-hidden className="size-4" />
                </button>
              )}
            </label>
            <button
              type="button"
              onClick={() => {
                haptic("tap");
                setFiltersOpen(true);
              }}
              aria-label="Filter games"
              className={`m3-press inline-flex h-11 shrink-0 items-center gap-1.5 rounded-full border px-4 text-small font-semibold transition-colors ${
                activeFilterCount > 0 ? "border-brass/60 bg-brass-wash text-ink" : "border-line bg-surface text-ink"
              }`}
            >
              <SlidersHorizontal aria-hidden className="size-4 text-brass-text" />
              <span>Filters</span>
              {activeFilterCount > 0 && (
                <span className="tabular grid size-5 place-items-center rounded-full bg-brass text-[11px] font-bold text-brass-ink">
                  {activeFilterCount}
                </span>
              )}
            </button>
          </div>

          {/* Single-row horizontally scrollable M3 quick filter chips */}
          <div className="no-scrollbar -mx-4 flex flex-nowrap items-center gap-1.5 overflow-x-auto px-4 py-0.5">
            {fresh > 0 && (
              <button
                type="button"
                aria-pressed={filter.fresh}
                onClick={() => {
                  haptic("tap");
                  setFilter({ ...filter, fresh: !filter.fresh });
                }}
                className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-caption font-semibold transition-colors ${
                  filter.fresh ? "border-brass/60 bg-brass-wash text-ink" : "border-line bg-surface text-ink-soft"
                }`}
              >
                <span aria-hidden className="size-1.5 rounded-full bg-brass" />
                {fresh} new
              </button>
            )}
            <button
              type="button"
              aria-pressed={filter.kind === "played"}
              onClick={() => {
                haptic("tap");
                setFilter({ ...filter, kind: "played" });
              }}
              className={`inline-flex h-8 shrink-0 items-center rounded-full border px-3 text-caption font-semibold transition-colors ${
                filter.kind === "played" ? "border-brass/60 bg-brass-wash text-ink" : "border-line bg-surface text-ink-soft"
              }`}
            >
              All
            </button>
            {speeds.map((s) => (
              <button
                key={s}
                type="button"
                aria-pressed={filter.kind === s}
                onClick={() => {
                  haptic("tap");
                  setFilter({ ...filter, kind: filter.kind === s ? "played" : s });
                }}
                className={`inline-flex h-8 shrink-0 items-center rounded-full border px-3 text-caption font-semibold transition-colors ${
                  filter.kind === s ? "border-brass/60 bg-brass-wash text-ink" : "border-line bg-surface text-ink-soft"
                }`}
              >
                {s}
              </button>
            ))}
            {(["win", "loss", "draw"] as const).map((r) => (
              <button
                key={r}
                type="button"
                aria-pressed={filter.result === r}
                onClick={() => {
                  haptic("tap");
                  setFilter({ ...filter, result: filter.result === r ? "all" : r });
                }}
                className={`inline-flex h-8 shrink-0 items-center rounded-full border px-3 text-caption font-semibold transition-colors ${
                  filter.result === r ? "border-brass/60 bg-brass-wash text-ink" : "border-line bg-surface text-ink-soft"
                }`}
              >
                {r === "win" ? "Wins" : r === "loss" ? "Losses" : "Draws"}
              </button>
            ))}
          </div>

          {/* Clean dedicated status & reset line — never collides with filters */}
          <div className="flex items-center justify-between gap-2 px-0.5 text-caption text-ink-soft">
            <p className="tabular min-w-0 truncate" aria-live="polite">
              {countLabel}
            </p>
            <div className="flex shrink-0 items-center gap-3">
              {activeFilterCount > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    haptic("tap");
                    setFilter(START_FILTER);
                  }}
                  className="font-semibold text-brass-text"
                >
                  Reset
                </button>
              )}
              {fresh > 0 && (
                <button
                  type="button"
                  className="font-semibold text-ink-soft active:text-ink"
                  onClick={async () => {
                    await fetch("/api/games/viewed", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ all: true }) }).catch(() => null);
                    setFilter({ ...filter, fresh: false });
                    void load();
                  }}
                >
                  Mark seen
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Desktop (md+): unchanged single-row FilterBar + count + limit */}
        <div className="hidden flex-wrap items-center justify-between gap-2.5 md:flex">
          <FilterBar filter={filter} onChange={setFilter} speeds={speeds} practice={hasPractice} others={hasOthers} accounts={connectedList} />
          <div className="flex shrink-0 items-center gap-3">
            {/* Short, so that the row stays on one line: where the games came from is in the tooltip and import dialog. */}
            <p className="tabular whitespace-nowrap text-small text-ink-soft" aria-live="polite" title={connected.length ? `From ${connected.map(([src, u]) => `${u} (${SOURCE_NAME[src]})`).join(", ")}` : undefined}>
              {countLabel}
            </p>
            {total > 300 && (
              <label className="flex items-center gap-2 text-small text-ink-soft">
                <span className="sr-only">How many games to list</span>
                <select value={limit} onChange={(e) => setLimit(Number(e.target.value))} className="h-9 rounded-control border border-line-strong bg-paper px-2 text-small text-ink outline-none focus:border-brass">
                  <option value={300}>Newest 300</option>
                  <option value={1000}>Newest 1,000</option>
                  <option value={10000}>All {total.toLocaleString("en-GB")}</option>
                </select>
              </label>
            )}
          </div>
        </div>
      <h2 id="games-heading" className="sr-only">
        Your games
      </h2>
      {shown.length === 0 ? (
        <p className="mt-4 rounded-panel border border-dashed border-line-strong px-4 py-5 text-small text-ink-soft">
          No games match.{" "}
          <button type="button" onClick={() => setFilter(START_FILTER)} className="font-semibold text-brass-text underline-offset-2 hover:underline">
            Clear the filters
          </button>
        </p>
      ) : (
        <div className="mt-4">
          {/* Mobile (< md): Material Design 3 Match Card feed (zero horizontal table scrolling) */}
          <div className="md:hidden">
            <ul aria-label="Your games" className="flex flex-col gap-2.5">
              {shown.map((g) => {
                const o = outcome(g);
                const opp = opponent(g);
                const mineAcc = g.accuracy && g.playerColor ? g.accuracy[g.playerColor] : null;
                const analyzingNow = currentAnalysis?.gameId === g.id;
                return (
                  <li key={g.id}>
                    <Link
                      href={`/games/${g.id}`}
                      className={`m3-press flex items-center gap-3 rounded-2xl border bg-surface px-3.5 py-3 ${
                        g.unseen ? "border-brass/50" : "border-line"
                      }`}
                    >
                      <span role="img" aria-label={o.label} className={`grid size-9 shrink-0 place-items-center rounded-full text-small font-bold ${o.className}`}>
                        {o.letter}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-baseline gap-1.5">
                          <span className="truncate text-body font-semibold text-ink">{opp ? opp.name : `${g.white} vs ${g.black}`}</span>
                          {opp?.rating ? <span className="tabular shrink-0 text-caption text-ink-soft">{opp.rating}</span> : null}
                        </div>
                        <p className="mt-0.5 truncate text-caption text-ink-soft">
                          {g.playerColor ? `${g.playerColor === "white" ? "White" : "Black"} · ` : ""}
                          {g.timeControl ? `${g.timeControl} · ` : ""}
                          {g.openingName ?? `${Math.ceil(g.plies / 2)} moves`}
                        </p>
                      </div>
                      <div className="flex shrink-0 flex-col items-end gap-0.5 text-right">
                        {mineAcc !== null ? (
                          <span className="tabular rounded-full bg-surface-sunk px-2 py-0.5 text-caption font-semibold text-ink">{mineAcc}%</span>
                        ) : analyzingNow && currentAnalysis ? (
                          <span className="tabular text-caption font-semibold text-brass-text">
                            {currentAnalysis.done}/{currentAnalysis.total}
                          </span>
                        ) : g.analysisStatus === "pending" || g.analysisStatus === "running" ? (
                          <span className="text-caption text-ink-faint">Queued…</span>
                        ) : null}
                        {g.playedAt && <span className="text-caption text-ink-faint">{when(g.playedAt)}</span>}
                      </div>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>

          {/* Desktop / tablet (md+): unchanged DataTable */}
          <div className="hidden md:block">
            <DataTable
              rows={shown}
              columns={columns}
              rowKey={(g) => g.id}
              rowHref={(g) => `/games/${g.id}`}
              storageKey="games"
              initialSort={{ id: "played", dir: "desc" }}
              maxHeight="calc(100dvh - 15rem)"
              caption="Your games"
              // No least width: columns are hidden by the table's width instead, so it never scrolls sideways.
              minWidth="0"
              toolbarLeft={
                fresh > 0 ? (
                  <>
                    <button
                      type="button"
                      aria-pressed={filter.fresh}
                      onClick={() => setFilter({ ...filter, fresh: !filter.fresh })}
                      title={filter.fresh ? "Show every game" : "Show only the games you haven't looked at"}
                      className={`inline-flex h-8 items-center gap-2 rounded-control border px-3 font-semibold transition-colors ${filter.fresh ? "border-brass bg-brass-wash text-ink" : "border-line-strong text-ink hover:border-brass"}`}
                    >
                      <span aria-hidden className="size-2 rounded-full bg-brass" />
                      {fresh} new
                    </button>
                    <button
                      type="button"
                      className="font-semibold text-ink-soft underline-offset-4 transition-colors hover:text-ink hover:underline"
                      onClick={async () => {
                        await fetch("/api/games/viewed", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ all: true }) }).catch(() => null);
                        setFilter({ ...filter, fresh: false });
                        void load();
                      }}
                    >
                      Mark all as seen
                    </button>
                  </>
                ) : undefined
              }
            />
          </div>
        </div>
      )}
      {importing && (
        <Dialog label="Import games" onClose={() => setImporting(false)} width="max-w-2xl">
          <ImportPanel accounts={data.accounts} connectedAccounts={connectedList} onImported={load} hasGames />
        </Dialog>
      )}
      {/* Mobile (< md) M3 Filter Bottom Sheet */}
      <BottomSheet open={filtersOpen} onClose={() => setFiltersOpen(false)} label="Filter games" title="Filter games">
        <div className="flex flex-col gap-4 pb-3">
          {connectedList.length > 1 && (
            <div>
              <p className="mb-2 text-caption font-semibold uppercase tracking-[0.06em] text-ink-soft">Account</p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  aria-pressed={filter.account === "all"}
                  onClick={() => {
                    haptic("tap");
                    setFilter({ ...filter, account: "all" });
                  }}
                  className={`inline-flex h-9 items-center rounded-full border px-3.5 text-small font-semibold transition-colors ${
                    filter.account === "all" ? "border-brass/60 bg-brass-wash text-ink" : "border-line bg-surface-sunk/60 text-ink-soft"
                  }`}
                >
                  All accounts
                </button>
                {connectedList.map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    aria-pressed={filter.account === a.id}
                    onClick={() => {
                      haptic("tap");
                      setFilter({ ...filter, account: a.id });
                    }}
                    className={`inline-flex h-9 items-center rounded-full border px-3.5 text-small font-semibold transition-colors ${
                      filter.account === a.id ? "border-brass/60 bg-brass-wash text-ink" : "border-line bg-surface-sunk/60 text-ink-soft"
                    }`}
                  >
                    {a.username}
                  </button>
                ))}
              </div>
            </div>
          )}
          <div>
            <p className="mb-2 text-caption font-semibold uppercase tracking-[0.06em] text-ink-soft">Game type</p>
            <div className="flex flex-wrap gap-2">
              {[
                { id: "played", label: hasPractice || hasOthers ? "Against people" : "All games" },
                ...speeds.map((s) => ({ id: s, label: s })),
                ...(hasPractice ? [{ id: "practice", label: "Practice" }] : []),
                ...(hasOthers ? [{ id: "others", label: "Other players" }] : []),
                ...(hasPractice || hasOthers ? [{ id: "all", label: "Everything" }] : []),
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={filter.kind === opt.id}
                  onClick={() => {
                    haptic("tap");
                    setFilter({ ...filter, kind: opt.id });
                  }}
                  className={`inline-flex h-9 items-center rounded-full border px-3.5 text-small font-semibold transition-colors ${
                    filter.kind === opt.id ? "border-brass/60 bg-brass-wash text-ink" : "border-line bg-surface-sunk/60 text-ink-soft"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <p className="mb-2 text-caption font-semibold uppercase tracking-[0.06em] text-ink-soft">Result</p>
            <div className="grid grid-cols-4 gap-1.5 rounded-full border border-line bg-surface-sunk/60 p-0.5">
              {(
                [
                  ["all", "All"],
                  ["win", "Wins"],
                  ["loss", "Losses"],
                  ["draw", "Draws"],
                ] as const
              ).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  aria-pressed={filter.result === val}
                  onClick={() => {
                    haptic("tap");
                    setFilter({ ...filter, result: val });
                  }}
                  className={`h-9 rounded-full text-small font-semibold transition-colors ${
                    filter.result === val ? "bg-brass-wash text-ink shadow-[var(--shadow-xs)]" : "text-ink-soft"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <p className="mb-2 text-caption font-semibold uppercase tracking-[0.06em] text-ink-soft">Your color</p>
            <div className="grid grid-cols-3 gap-1.5 rounded-full border border-line bg-surface-sunk/60 p-0.5">
              {(
                [
                  ["all", "Either"],
                  ["white", "White"],
                  ["black", "Black"],
                ] as const
              ).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  aria-pressed={filter.colour === val}
                  onClick={() => {
                    haptic("tap");
                    setFilter({ ...filter, colour: val });
                  }}
                  className={`h-9 rounded-full text-small font-semibold transition-colors ${
                    filter.colour === val ? "bg-brass-wash text-ink shadow-[var(--shadow-xs)]" : "text-ink-soft"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {total > 300 && (
            <div>
              <p className="mb-2 text-caption font-semibold uppercase tracking-[0.06em] text-ink-soft">Loaded games</p>
              <div className="grid grid-cols-3 gap-1.5 rounded-full border border-line bg-surface-sunk/60 p-0.5">
                {[
                  { n: 300, label: "Newest 300" },
                  { n: 1000, label: "1,000" },
                  { n: 10000, label: `All (${total.toLocaleString("en-GB")})` },
                ].map((opt) => (
                  <button
                    key={opt.n}
                    type="button"
                    aria-pressed={limit === opt.n}
                    onClick={() => {
                      haptic("tap");
                      setLimit(opt.n);
                    }}
                    className={`h-9 truncate rounded-full px-2 text-caption font-semibold transition-colors ${
                      limit === opt.n ? "bg-brass-wash text-ink shadow-[var(--shadow-xs)]" : "text-ink-soft"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="mt-1 flex gap-2 border-t border-line pt-3">
            <button
              type="button"
              onClick={() => {
                haptic("tap");
                setFilter(START_FILTER);
              }}
              className="inline-flex h-11 flex-1 items-center justify-center rounded-full border border-line-strong text-small font-semibold text-ink"
            >
              Reset
            </button>
            <button
              type="button"
              onClick={() => {
                haptic("tap");
                setFiltersOpen(false);
              }}
              className="inline-flex h-11 flex-1 items-center justify-center rounded-full bg-brass text-small font-semibold text-brass-ink"
            >
              Show {shown.length.toLocaleString("en-GB")} games
            </button>
          </div>
        </div>
      </BottomSheet>
      </section>
    </>
  );
}

type Filter = {
  text: string;
  result: "all" | "win" | "loss" | "draw";
  colour: "all" | "white" | "black";
  /** Only games you haven't opened. */
  fresh: boolean;
  /** Which games: "played" is every game but practice games against the engine; "all" is everything; "practice" only those; otherwise a time control ("Blitz"). */
  kind: string;
  /** Connected account filter ("all" or "<site>:<username>"). */
  account: string;
};
const NO_FILTER: Filter = { text: "", result: "all", colour: "all", fresh: false, kind: "all", account: "all" };
/** What the page opens with: your games against people, without the practice games. */
const START_FILTER: Filter = { ...NO_FILTER, kind: "played" };
const KIND_KEY = "games:kind";
const speedOf = (g: GameRow) => (g.source === "practice" || g.other ? null : (g.timeControl?.split(" ")[0] ?? null));
/** Which list a game belongs in: your games against people, your practice games, or other people's games you reviewed. */
const listOf = (g: GameRow) => (g.source === "practice" ? "practice" : g.other ? "others" : "played");

/** Search and filter, on the rows already loaded. Sorting is the table's job. */
function filterGames(list: GameRow[], f: Filter): GameRow[] {
  const words = f.text.toLowerCase().split(/\s+/).filter(Boolean);
  const [accSite, accUser] = f.account !== "all" ? f.account.split(":") : [null, null];
  return list.filter((g) => {
    if (f.fresh && !g.unseen) return false;
    if (f.kind === "played" || f.kind === "practice" || f.kind === "others" ? listOf(g) !== f.kind : f.kind !== "all" && speedOf(g) !== f.kind) return false;
    if (accSite && accUser) {
      if (g.source !== accSite) return false;
      const me = g.playerColor === "white" ? g.white : g.playerColor === "black" ? g.black : "";
      if (me.toLowerCase() !== accUser.toLowerCase()) return false;
    }
    if (f.colour !== "all" && g.playerColor !== f.colour) return false;
    if (f.result !== "all" && outcomeOf(g.result, g.playerColor) !== f.result) return false;
    if (words.length === 0) return true;
    const hay = `${g.white} ${g.black} ${g.openingName ?? ""} ${g.eco ?? ""} ${g.timeControl ?? ""} ${g.termination ?? ""}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  });
}

function FilterBar({
  filter,
  onChange,
  speeds,
  practice,
  others,
  accounts = [],
}: {
  filter: Filter;
  onChange: (f: Filter) => void;
  speeds: string[];
  practice: boolean;
  others: boolean;
  accounts?: ConnectedAccountInfo[];
}) {
  const field = "h-9 rounded-control border border-line-strong bg-paper px-3 text-small outline-none focus:border-brass";
  return (
    <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
      {/* The search box gives way before the row of filters breaks onto a second line. */}
      <label className="min-w-36 max-w-64 flex-1">
        <span className="sr-only">Search players, openings and ECO codes</span>
        <input type="search" value={filter.text} onChange={(e) => onChange({ ...filter, text: e.target.value })} placeholder="Search players, openings, ECO" className={`${field} w-full placeholder:text-ink-faint`} />
      </label>
      {accounts.length > 1 && (
        <label>
          <span className="sr-only">Account</span>
          <select value={filter.account} onChange={(e) => onChange({ ...filter, account: e.target.value })} className={field}>
            <option value="all">All accounts</option>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.username} ({SOURCE_NAME[a.site]})
              </option>
            ))}
          </select>
        </label>
      )}
      <label>
        <span className="sr-only">Which games</span>
        <select value={filter.kind} onChange={(e) => onChange({ ...filter, kind: e.target.value })} className={field}>
          <option value="played">{practice || others ? "Games against people" : "All games"}</option>
          {speeds.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
          {practice && <option value="practice">Practice games</option>}
          {others && <option value="others">Other people&apos;s games</option>}
          {(practice || others) && <option value="all">Everything</option>}
          {/* A kind remembered from before that isn't in this list any more still has to be shown as chosen. */}
          {!["played", "practice", "others", "all", ...speeds].includes(filter.kind) && <option value={filter.kind}>{filter.kind}</option>}
        </select>
      </label>
      <label>
        <span className="sr-only">Result</span>
        <select value={filter.result} onChange={(e) => onChange({ ...filter, result: e.target.value as Filter["result"] })} className={field}>
          <option value="all">All results</option>
          <option value="win">Wins</option>
          <option value="loss">Losses</option>
          <option value="draw">Draws</option>
        </select>
      </label>
      <label>
        <span className="sr-only">Your color</span>
        <select value={filter.colour} onChange={(e) => onChange({ ...filter, colour: e.target.value as Filter["colour"] })} className={field}>
          <option value="all">Either color</option>
          <option value="white">As White</option>
          <option value="black">As Black</option>
        </select>
      </label>
    </div>
  );
}

/** The games table's columns. Unanalysed games show their progress where the accuracy goes. */
function gameColumns(current: Data["status"]["current"], onRetry: () => void): Column<GameRow>[] {
  const mine = (g: GameRow) => (g.accuracy && g.playerColor ? g.accuracy[g.playerColor] : null);
  const lost = (g: GameRow) => (g.accuracy?.piecesLost && g.playerColor ? g.accuracy.piecesLost[g.playerColor] : null);
  const opp = (g: GameRow) => opponent(g);
  return [
    {
      id: "result",
      header: "Result",
      srOnlyHeader: true,
      className: "w-12",
      sortValue: (g) => outcomeOf(g.result, g.playerColor) ?? "",
      cell: (g) => {
        const o = outcome(g);
        return (
          <span role="img" aria-label={o.label} className={`grid size-7 place-items-center rounded-[3px] text-caption font-semibold ${o.className}`}>
            {o.letter}
          </span>
        );
      },
    },
    {
      id: "opponent",
      header: "Opponent",
      // On a table under 640 pixels wide (a phone, a narrow tablet) this is the column that gives, and it
      // carries the opening and the date on a second line: the row is two lines and nothing scrolls sideways.
      className: "max-w-[14rem] truncate @max-[640px]:w-full @max-[640px]:max-w-0",
      sortValue: (g) => (opp(g)?.name ?? `${g.white} ${g.black}`).toLowerCase(),
      cell: (g) => {
        const o = opp(g);
        return (
          <>
            {g.unseen && <span role="img" aria-label="New: not looked at yet" title="New: you haven't looked at this game" className="mr-2 inline-block size-2 rounded-full bg-brass align-middle" />}
            <span className="font-semibold">{o ? o.name : `${g.white} vs ${g.black}`}</span>
            {o?.rating ? <span className="tabular text-ink-soft"> {o.rating}</span> : null}
            <span className="hidden truncate text-caption text-ink-soft @max-[640px]:block">
              {[g.openingName ?? (g.source === "practice" ? "Practice game" : null), when(g.playedAt)].filter(Boolean).join(", ")}
            </span>
          </>
        );
      },
    },
    { id: "colour", header: "You", hideable: true, className: "whitespace-nowrap", responsive: "@max-[900px]:hidden", sortValue: (g) => g.playerColor ?? "", cell: (g) => <span className="text-ink-soft">{g.playerColor === "white" ? "White" : g.playerColor === "black" ? "Black" : ""}</span> },
    {
      id: "opening",
      header: "Opening",
      // The one column that gives: it takes what width is left and cuts its text short when there is little,
      // so the others keep to one line and the table never has to scroll sideways. It never goes under
      // 11 rem (about twenty letters): the columns that matter less are hidden first, by the table's width.
      className: "w-full min-w-[11rem] max-w-0 truncate",
      responsive: "@max-[640px]:hidden",
      sortValue: (g) => g.openingName ?? "",
      cell: (g) => <span title={g.openingName ?? undefined}>{g.openingName ?? (g.source === "practice" ? "Practice game" : "")}</span>,
    },
    { id: "eco", header: "ECO", hideable: true, responsive: "@max-[880px]:hidden", sortValue: (g) => g.eco ?? "", cell: (g) => <span className="tabular text-ink-soft">{g.eco ?? ""}</span> },
    { id: "time", header: "Time", hideable: true, className: "whitespace-nowrap", responsive: "@max-[820px]:hidden", sortValue: (g) => g.timeControl ?? "", cell: (g) => <span className="text-ink-soft">{g.timeControl ?? ""}</span> },
    { id: "ending", header: "Ending", hideable: true, hiddenByDefault: true, className: "max-w-[10rem] truncate", responsive: "@max-[960px]:hidden", sortValue: (g) => g.termination ?? "", cell: (g) => <span className="text-ink-soft" title={g.termination ?? undefined}>{g.termination ?? ""}</span> },
    { id: "moves", header: "Moves", align: "right", hideable: true, responsive: "@max-[880px]:hidden", sortValue: (g) => g.plies, cell: (g) => Math.ceil(g.plies / 2) },
    {
      id: "piecesLost",
      header: "Pieces lost",
      align: "right",
      hideable: true,
      responsive: "@max-[920px]:hidden",
      sortValue: (g) => lost(g),
      cell: (g) =>
        g.analysisStatus !== "done" || !g.accuracy?.piecesLost ? (
          ""
        ) : (
          <span className={`tabular ${lost(g) ? "font-semibold text-blunder" : "text-ink-soft"}`} title="Times a piece or more was lost that the engine's move kept">
            {lost(g) ?? `${g.accuracy.piecesLost.white}/${g.accuracy.piecesLost.black}`}
          </span>
        ),
    },
    {
      id: "accuracy",
      // "Not analyzed" and the progress of an analysis stay on one line, so every row is the same height.
      className: "whitespace-nowrap",
      header: "Accuracy",
      align: "right",
      sortValue: (g) => mine(g),
      cell: (g) => {
        if (g.analysisStatus === "done") return <span className="font-semibold">{mine(g) !== null ? `${mine(g)}%` : g.accuracy ? `${g.accuracy.white}/${g.accuracy.black}` : ""}</span>;
        if (g.analysisStatus === "error") {
          return (
            <button
              type="button"
              title={g.analysisError ?? undefined}
              onClick={async () => {
                await fetch("/api/games", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "retry", ids: [g.id] }) });
                onRetry();
              }}
              className="inline-flex items-center gap-1 text-small font-semibold text-blunder hover:underline"
            >
              <RotateCcw aria-hidden className="size-3.5" />
              Retry
            </button>
          );
        }
        if (g.analysisStatus === "skipped") return <span className="text-caption text-ink-faint">Not analyzed</span>;
        const progress = current?.gameId === g.id ? current : null;
        return progress ? (
          <span className="tabular text-caption text-ink-soft">{Math.round((progress.done / progress.total) * 100)}%</span>
        ) : (
          <span className="text-caption text-ink-faint">Waiting</span>
        );
      },
    },
    { id: "played", header: "Played", align: "right", className: "whitespace-nowrap", responsive: "@max-[640px]:hidden", sortValue: (g) => (g.playedAt ? new Date(g.playedAt).getTime() : null), cell: (g) => <span className="text-ink-soft">{when(g.playedAt)}</span> },
  ];
}

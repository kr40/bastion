"use client";

import Link from "next/link";
import { playerHref } from "@/components/players/PlayerView";
import { BarChart3, Bookmark, ChevronLeft, ChevronRight, ClipboardList, Copy, DatabaseZap, Download, FolderInput, MoreHorizontal, Play, Plus, Search, Square, Trash2, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { type Column, DataTable, type Sort } from "@/components/ui/DataTable";
import { ConfirmDialog, Dialog, PromptDialog } from "@/components/ui/Dialog";
import { Disclosure } from "@/components/ui/Disclosure";
import { hostLabel, useHostInfo } from "@/lib/host";
import { GigabaseUpdater } from "./GigabaseUpdater";
import { PickUserDb, userDbPost } from "./MyDatabases";
import { PositionSearch } from "./PositionSearch";
import { SearchStats } from "./SearchStats";

interface Skipped {
  duplicates: number;
  noMoves: number;
  badSetup: number;
  variants: number;
  truncated: number;
  recoded: number;
}
interface Db {
  id: number;
  name: string;
  sources: string[];
  status: "queued" | "reading" | "indexing" | "tree" | "ready" | "error" | "cancelled";
  games: number;
  bytesDone: number;
  bytesTotal: number;
  skipped: Skipped;
  rate: number;
  eta: number | null;
  stageProgress: number;
  error: string | null;
  diskBytes: number;
}
interface Game {
  db: number;
  id: number;
  white: string;
  black: string;
  whiteElo: number | null;
  blackElo: number | null;
  avgElo: number | null;
  whiteTitle: string | null;
  blackTitle: string | null;
  result: string;
  date: string;
  event: string;
  site: string;
  round: string | null;
  eco: string | null;
  plies: number;
  flags: number;
}
interface SavedSearch {
  id: number;
  name: string;
  query: Partial<Form>;
}
interface Overview {
  databases: Db[];
  engine: { available: boolean; message?: string };
  searches: SavedSearch[];
  clipboard: number;
}

const fmt = new Intl.NumberFormat("en-GB");
const field = "h-9 w-full rounded-control border border-line-strong bg-paper px-2.5 text-small outline-none placeholder:text-ink-faint focus:border-brass";
const label = "block text-caption text-ink-soft";
const RUNNING = ["queued", "reading", "indexing", "tree"];

const EMPTY = {
  dbs: "",
  player: "",
  playerColor: "",
  white: "",
  black: "",
  nameMode: "starts",
  event: "",
  site: "",
  yearFrom: "",
  yearTo: "",
  eloFrom: "",
  eloTo: "",
  avgFrom: "",
  ecoFrom: "",
  ecoTo: "",
  result: "",
  movesFrom: "",
  movesTo: "",
  title: "",
  annotated: "",
  includeDuplicates: "",
};
type Form = typeof EMPTY;

const refOf = (g: Game) => `${g.db}-${g.id}`;

function size(bytes: number): string {
  if (bytes >= 1e9) return `${(bytes / 1e9).toFixed(1)} GB`;
  if (bytes >= 1e6) return `${Math.round(bytes / 1e6)} MB`;
  return `${Math.max(1, Math.round(bytes / 1e3))} KB`;
}

function duration(secs: number): string {
  if (secs < 60) return `${Math.max(1, Math.round(secs))} s`;
  if (secs < 3600) return `${Math.round(secs / 60)} min`;
  return `${Math.floor(secs / 3600)} h ${Math.round((secs % 3600) / 60)} min`;
}

function skippedLine(s: Skipped): string | null {
  const parts = [
    s.duplicates && `${fmt.format(s.duplicates)} duplicates`,
    s.noMoves && `${fmt.format(s.noMoves)} without moves`,
    s.badSetup && `${fmt.format(s.badSetup)} with an unreadable start position`,
    s.variants && `${fmt.format(s.variants)} from other variants`,
  ].filter(Boolean);
  const notes = [s.truncated && `${fmt.format(s.truncated)} cut short at an illegal move`, s.recoded && `${fmt.format(s.recoded)} read as Windows-1252`].filter(Boolean);
  if (!parts.length && !notes.length) return null;
  return [parts.length ? `Skipped ${parts.join(", ")}` : "", notes.length ? `kept ${notes.join(", ")}` : ""].filter(Boolean).join("; ");
}

function Progress({ d }: { d: Db }) {
  const pct = d.status === "reading" ? (d.bytesTotal ? d.bytesDone / d.bytesTotal : 0) : d.stageProgress;
  const what =
    d.status === "queued"
      ? "Waiting for another import to finish"
      : d.status === "reading"
        ? `Reading ${Math.round(pct * 100)}%, ${fmt.format(d.games)} games${d.rate ? `, ${fmt.format(Math.round(d.rate))} a second` : ""}${d.eta ? `, ${duration(d.eta)} left` : ""}`
        : d.status === "indexing"
          ? `Building search indexes, ${Math.round(pct * 100)}%`
          : `Building the opening tree, ${Math.round(pct * 100)}%`;
  return (
    <span className="block min-w-0">
      <span className="tabular block truncate text-small text-ink-soft">{what}</span>
      <span className="mt-1 block h-1 overflow-hidden rounded-full bg-line" role="progressbar" aria-valuenow={Math.round(pct * 100)} aria-valuemin={0} aria-valuemax={100} aria-label={`${d.name}: ${what}`}>
        <span className="block h-full rounded-full bg-brass transition-[width] duration-500" style={{ width: `${Math.max(2, pct * 100)}%` }} />
      </span>
    </span>
  );
}

/** Reference databases: add PGN collections, search them by header, collect games on a clipboard, open any game on the analysis board. */
export function DatabasesView() {
  const [data, setData] = useState<Overview | null>(null);
  const [adding, setAdding] = useState(false);
  const [menu, setMenu] = useState<number | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [form, setForm] = useState<Form>(EMPTY);
  const [applied, setApplied] = useState<Form | null>(null);
  const [sort, setSort] = useState<Sort>({ id: "date", dir: "desc" });
  const [page, setPage] = useState(0);
  const [found, setFound] = useState<{ games: Game[]; more: boolean; ms: number } | null>(null);
  const [total, setTotal] = useState<number | null>(null);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [view, setView] = useState<"search" | "clipboard">("search");
  const [clip, setClip] = useState<Game[] | null>(null);
  const [saving, setSaving] = useState(false);
  const [mode, setMode] = useState<"headers" | "position" | "material">("headers");
  const [copying, setCopying] = useState(false);
  const [showStats, setShowStats] = useState(false);
  const [renamingDb, setRenamingDb] = useState<Db | null>(null);
  const [removingDb, setRemovingDb] = useState<Db | null>(null);
  const [savingSearchOpen, setSavingSearchOpen] = useState(false);
  const [confirmClearClip, setConfirmClearClip] = useState(false);
  const searchSeq = useRef(0);

  const load = useCallback(
    () =>
      fetch("/api/databases")
        .then((r) => r.json() as Promise<Overview>)
        .then(setData)
        .catch(() => {}),
    [],
  );
  useEffect(() => {
    void load();
  }, [load]);
  const prefilled = useRef(false);

  const busy = !!data?.databases.some((d) => RUNNING.includes(d.status));
  useEffect(() => {
    if (!busy) return;
    const t = setInterval(load, 1000);
    return () => clearInterval(t);
  }, [busy, load]);

  const post = async (body: Record<string, unknown>) => {
    const res = await fetch("/api/databases", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const j = (await res.json().catch(() => ({}))) as { error?: string } & Record<string, unknown>;
    return res.ok ? { ok: true as const, data: j } : { ok: false as const, error: j.error ?? "That didn't work." };
  };

  const run = useCallback(async (f: Form, s: Sort, p: number) => {
    const seq = ++searchSeq.current;
    setSearching(true);
    setSearchError(null);
    const params = new URLSearchParams({ search: "1", page: String(p), sort: s?.id ?? "date", dir: s?.dir ?? "desc" });
    for (const [k, v] of Object.entries(f)) if (v.trim()) params.set(k, v.trim());
    const res = await fetch(`/api/databases?${params}`).catch(() => null);
    if (seq !== searchSeq.current) return;
    setSearching(false);
    if (!res?.ok) {
      const j = (await res?.json().catch(() => null)) as { error?: string } | null;
      setSearchError(j?.error ?? "The search didn't work.");
      return;
    }
    setFound((await res.json()) as { games: Game[]; more: boolean; ms: number });
    setApplied(f);
    setPage(p);
    setView("search");
    // The total comes separately: it reads every match, so it can take longer than the first page.
    if (p === 0) {
      setTotal(null);
      params.delete("search");
      params.set("count", "1");
      fetch(`/api/databases?${params}`)
        .then((r) => (r.ok ? (r.json() as Promise<{ count: number }>) : null))
        .then((c) => seq === searchSeq.current && c && setTotal(c.count))
        .catch(() => {});
    }
  }, []);

  const loadClip = useCallback(() => {
    fetch("/api/databases?clipboard=1")
      .then((r) => r.json() as Promise<{ games: Game[] }>)
      .then((c) => setClip(c.games))
      .catch(() => setClip([]));
  }, []);

  const clipSet = useMemo(() => new Set((clip ?? []).map(refOf)), [clip]);
  // The study list (Master games): which of these games are already on it.
  const [studied, setStudied] = useState<Set<string>>(new Set());
  useEffect(() => {
    fetch("/api/study")
      .then((r) => r.json() as Promise<{ dbId: number; gameId: number }[]>)
      .then((list) => setStudied(new Set(list.map((g) => `${g.dbId}-${g.gameId}`))))
      .catch(() => {});
  }, []);
  const toggleStudy = async (g: Game) => {
    const ref = refOf(g);
    const on = studied.has(ref);
    const res = await fetch("/api/study", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(on ? { action: "remove", db: g.db, id: g.id } : { action: "add", db: g.db, id: g.id, title: `${g.white} vs ${g.black}${/^\d{4}/.test(g.date) ? `, ${g.date.slice(0, 4)}` : ""}` }) });
    if (!res.ok) return;
    setStudied((old) => {
      const next = new Set(old);
      if (on) next.delete(ref);
      else next.add(ref);
      return next;
    });
  };
  useEffect(() => {
    if (data && data.clipboard > 0 && clip === null) loadClip();
  }, [data, clip, loadClip]);

  const toggleClip = async (games: Game[], add: boolean) => {
    await post({ action: add ? "clip-add" : "clip-remove", refs: games.map(refOf) });
    loadClip();
    void load();
  };

  const dbs = data?.databases ?? [];
  const ready = dbs.filter((d) => d.status === "ready");
  const dbName = (id: number) => dbs.find((d) => d.id === id)?.name ?? "";

  const columns: Column<Game>[] = [
    {
      id: "white",
      header: "White",
      className: "max-w-[13rem] truncate",
      sortValue: (g) => g.white,
      cell: (g) => (
        <>
          {g.whiteTitle && <span className="mr-1 text-caption font-semibold text-brass-text">{g.whiteTitle}</span>}
          <Link href={playerHref(g.white)} className="font-semibold hover:underline">{g.white}</Link>
        </>
      ),
    },
    { id: "whiteElo", header: "Elo", align: "right", sortValue: (g) => g.whiteElo, cell: (g) => <span className="text-ink-soft">{g.whiteElo ?? ""}</span> },
    {
      id: "black",
      header: "Black",
      className: "max-w-[13rem] truncate",
      sortValue: (g) => g.black,
      cell: (g) => (
        <>
          {g.blackTitle && <span className="mr-1 text-caption font-semibold text-brass-text">{g.blackTitle}</span>}
          <Link href={playerHref(g.black)} className="font-semibold hover:underline">{g.black}</Link>
        </>
      ),
    },
    { id: "blackElo", header: "Elo", align: "right", sortValue: (g) => g.blackElo, cell: (g) => <span className="text-ink-soft">{g.blackElo ?? ""}</span> },
    { id: "avgElo", header: "Avg", align: "right", hideable: true, hiddenByDefault: true, sortValue: (g) => g.avgElo, cell: (g) => <span className="text-ink-soft">{g.avgElo ?? ""}</span> },
    { id: "result", header: "Result", sortValue: (g) => g.result, cell: (g) => <span className="tabular">{g.result === "1/2-1/2" ? "½-½" : g.result}</span> },
    { id: "eco", header: "ECO", sortValue: (g) => g.eco, cell: (g) => <span className="tabular">{g.eco ?? ""}</span> },
    { id: "moves", header: "Moves", align: "right", hideable: true, sortValue: (g) => g.plies, cell: (g) => Math.ceil(g.plies / 2) },
    { id: "date", header: "Date", sortValue: (g) => g.date, cell: (g) => <span className="tabular whitespace-nowrap text-ink-soft">{g.date.replace(/\.\?\?/g, "").replace("????", "")}</span> },
    { id: "event", header: "Event", hideable: true, className: "max-w-[16rem] truncate text-ink-soft", sortValue: (g) => g.event, cell: (g) => <span title={g.event}>{g.event === "?" ? "" : g.event}</span> },
    { id: "site", header: "Site", hideable: true, hiddenByDefault: true, className: "max-w-[12rem] truncate text-ink-soft", cell: (g) => (g.site === "?" ? "" : g.site) },
    { id: "round", header: "Round", hideable: true, hiddenByDefault: true, cell: (g) => <span className="tabular text-ink-soft">{g.round ?? ""}</span> },
    ...(ready.length > 1 ? [{ id: "db", header: "Database", hideable: true, className: "max-w-[10rem] truncate text-ink-soft", cell: (g: Game) => dbName(g.db) }] : []),
    {
      id: "study",
      header: "Study list",
      srOnlyHeader: true,
      className: "w-10",
      cell: (g) => {
        const on = studied.has(refOf(g));
        return (
          <button
            type="button"
            onClick={() => void toggleStudy(g)}
            aria-label={on ? `Take ${g.white} vs ${g.black} off your study list` : `Put ${g.white} vs ${g.black} on your study list`}
            title={on ? "On your study list, under Guess the move (click to remove)" : "Study later: put it on your study list"}
            className={`grid size-7 place-items-center rounded-control hover:bg-surface-sunk ${on ? "text-brass-text" : "text-ink-faint hover:text-ink"}`}
          >
            <Bookmark aria-hidden className={`size-4 ${on ? "fill-current" : ""}`} />
          </button>
        );
      },
    },
    {
      id: "clip",
      header: "Clipboard",
      srOnlyHeader: true,
      className: "w-10",
      cell: (g) => {
        const on = clipSet.has(refOf(g));
        return (
          <button
            type="button"
            onClick={() => void toggleClip([g], !on)}
            aria-label={on ? `Take ${g.white} vs ${g.black} off the clipboard` : `Put ${g.white} vs ${g.black} on the clipboard`}
            title={on ? "On the clipboard (click to remove)" : "Put on the clipboard"}
            className={`grid size-7 place-items-center rounded-control hover:bg-surface-sunk ${on ? "text-brass-text" : "text-ink-faint hover:text-ink"}`}
          >
            {on ? <ClipboardList aria-hidden className="size-4" /> : <Plus aria-hidden className="size-4" />}
          </button>
        );
      },
    },
  ];

  const set = (k: keyof Form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm({ ...form, [k]: e.target.value });
  const check = (k: keyof Form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.checked ? "1" : "" });

  // A search given in the address (?ecoFrom=B90&ecoTo=B90, ?event=…) runs straight away.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const f = { ...EMPTY };
    let any = false;
    for (const k of Object.keys(EMPTY) as (keyof Form)[]) {
      const v = q.get(k);
      if (v) {
        f[k] = v;
        any = true;
      }
    }
    if (!any) return;
    const t = setTimeout(() => {
      if (prefilled.current) return;
      prefilled.current = true;
      setForm(f);
      void run(f, sort, 0);
    }, 0);
    return () => clearTimeout(t);
    // Once, for the address the page opened with.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const shown = view === "clipboard" ? (clip ?? []) : (found?.games ?? []);

  return (
    <>
      {/* Databases */}
      <section aria-labelledby="dbs-heading" className="mt-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="dbs-heading" className="text-h3">
            Your databases
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" onClick={() => setAdding(true)} disabled={data?.engine.available === false} icon={<DatabaseZap aria-hidden className="size-4" />}>
              Add a database
            </Button>
          </div>
        </div>
        {notice && (
          <p role="status" className="mt-2 text-small text-ink-soft">
            {notice}
          </p>
        )}
        {!data ? (
          <div className="skeleton mt-3 h-12 w-full" aria-busy aria-label="Loading databases" />
        ) : !data.engine.available ? (
          <p role="alert" className="mt-3 rounded-panel border border-dashed border-line-strong px-4 py-4 text-small">
            {data.engine.message}
          </p>
        ) : dbs.length === 0 ? (
          <p className="mt-3 rounded-panel border border-dashed border-line-strong px-4 py-4 text-small text-ink-soft">
            None yet. Add a PGN file or a folder of them, such as Lumbra&apos;s Gigabase or TWIC. Your own games stay under Games.
          </p>
        ) : (
          <ul className="mt-3 border-t border-line">
            {dbs.map((d) => {
              const skipped = skippedLine(d.skipped);
              return (
                <li key={d.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 border-b border-line py-2.5 sm:grid-cols-[minmax(0,14rem)_minmax(0,1fr)_auto]">
                  <div className="min-w-0">
                    <p className="truncate text-body font-semibold">{d.name}</p>
                    <p className="hidden truncate text-caption text-ink-soft sm:block" title={d.sources.join("\n")}>
                      {d.sources.length > 1 ? `${d.sources.length} files` : d.sources[0]}
                    </p>
                  </div>
                  <div className="col-span-2 row-start-2 min-w-0 sm:col-span-1 sm:col-start-2 sm:row-start-1" aria-live="polite">
                    {RUNNING.includes(d.status) ? (
                      <Progress d={d} />
                    ) : d.status === "ready" ? (
                      <p className="text-small">
                        <span className="tabular font-semibold">{fmt.format(d.games)} games</span>
                        <span className="tabular text-ink-soft">
                          <span className="sm:hidden"> · {size(d.diskBytes)}</span>
                          <span className="hidden sm:inline">, {size(d.diskBytes)} on disk</span>
                        </span>
                        {skipped && <span className="hidden truncate text-caption text-ink-soft sm:block" title={skipped}>{skipped}</span>}
                      </p>
                    ) : d.status === "cancelled" ? (
                      <p className="text-small text-ink-soft">Stopped at {fmt.format(d.games)} games. Resume carries on from there.</p>
                    ) : (
                      <p className="text-small text-blunder">{d.error ?? "The import failed."}</p>
                    )}
                  </div>
                  <div className="relative col-start-2 row-start-1 flex items-center gap-1 sm:col-start-3">
                    {RUNNING.includes(d.status) ? (
                      <Button variant="quiet" onClick={() => void post({ action: "cancel", id: d.id }).then(load)} icon={<Square aria-hidden className="size-3.5" />}>
                        Stop
                      </Button>
                    ) : d.status !== "ready" ? (
                      <Button variant="quiet" onClick={() => void post({ action: "resume", id: d.id }).then(load)} icon={<Play aria-hidden className="size-3.5" />}>
                        Resume
                      </Button>
                    ) : null}
                    <button
                      type="button"
                      aria-label={`More for ${d.name}`}
                      aria-expanded={menu === d.id}
                      onClick={() => setMenu(menu === d.id ? null : d.id)}
                      className="grid size-9 place-items-center rounded-control text-ink-soft hover:bg-surface-sunk hover:text-ink"
                    >
                      <MoreHorizontal aria-hidden className="size-4" />
                    </button>
                    {menu === d.id && (
                      <div role="menu" className="absolute right-0 top-10 z-20 w-60 rounded-panel border border-line-strong bg-paper p-1 shadow-[var(--shadow-popover)]">
                        <button
                          role="menuitem"
                          type="button"
                          className="flex w-full items-center gap-2 rounded-control px-3 py-2 text-left text-small hover:bg-surface-sunk"
                          onClick={() => {
                            setMenu(null);
                            setRenamingDb(d);
                          }}
                        >
                          Rename
                        </button>
                        {d.status === "ready" && (
                          <button
                            role="menuitem"
                            type="button"
                            className="flex w-full items-center gap-2 rounded-control px-3 py-2 text-left text-small hover:bg-surface-sunk"
                            onClick={async () => {
                              setMenu(null);
                              setNotice(`Looking for games in ${d.name} that are stored twice, here or in an earlier database…`);
                              const r = await post({ action: "dedupe", id: d.id });
                              setNotice(r.ok ? `${fmt.format(Number(r.data.duplicates))} duplicates marked in ${d.name}: the same players (by surname), year, result and moves. Searches leave them out unless you ask for them.` : r.error);
                            }}
                          >
                            <Copy aria-hidden className="size-4" />
                            Find duplicates
                          </button>
                        )}
                        <button
                          role="menuitem"
                          type="button"
                          className="flex w-full items-center gap-2 rounded-control px-3 py-2 text-left text-small text-blunder hover:bg-surface-sunk"
                          onClick={() => {
                            setMenu(null);
                            setRemovingDb(d);
                          }}
                        >
                          <Trash2 aria-hidden className="size-4" />
                          Remove
                        </button>
                      </div>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        <GigabaseUpdater onDatabasesChanged={load} engineAvailable={data?.engine.available !== false} />
      </section>

      {/* Search */}
      {ready.length > 0 && (
        <div role="tablist" aria-label="Search by" className="mt-8 inline-flex rounded-control border border-line bg-surface-sunk p-0.5">
          {(
            [
              ["headers", "Players and events"],
              ["position", "Position"],
              ["material", "Material"],
            ] as const
          ).map(([k, l]) => (
            <button
              key={k}
              role="tab"
              type="button"
              aria-selected={mode === k}
              onClick={() => setMode(k)}
              className={`inline-flex h-9 items-center whitespace-nowrap rounded-[5px] px-3 text-small font-semibold transition-colors ${mode === k ? "border border-line-strong/80 bg-surface text-ink shadow-[var(--shadow-xs)]" : "border border-transparent text-ink-soft hover:text-ink"}`}
            >
              {l}
            </button>
          ))}
        </div>
      )}
      {mode !== "headers" && ready.length > 0 && <PositionSearch key={mode} mode={mode} />}
      {mode === "headers" && (ready.length > 0 || (data?.clipboard ?? 0) > 0) && (
        <section aria-labelledby="search-heading" className="mt-6 grid gap-6 lg:grid-cols-[17rem_minmax(0,1fr)]">
          <form
            aria-labelledby="search-heading"
            onSubmit={(e) => {
              e.preventDefault();
              void run(form, sort, 0);
            }}
            className="flex flex-col gap-3 self-start lg:sticky lg:top-6"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 id="search-heading" className="text-h3">
                Find games
              </h2>
              {data && data.searches.length > 0 && (
                <label className="min-w-0 flex-1">
                  <span className="sr-only">Saved searches</span>
                  <select
                    value=""
                    onChange={(e) => {
                      const s = data.searches.find((x) => String(x.id) === e.target.value);
                      if (!s) return;
                      const next = { ...EMPTY, ...Object.fromEntries(Object.entries(s.query).map(([k, v]) => [k, Array.isArray(v) ? v.join(",") : String(v)])) } as Form;
                      setForm(next);
                      void run(next, sort, 0);
                    }}
                    className={`${field} text-ink-soft`}
                  >
                    <option value="">Saved searches</option>
                    {data.searches.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>
            {ready.length > 1 && (
              <label className={label}>
                Database
                <select value={form.dbs} onChange={set("dbs")} className={`${field} mt-1`}>
                  <option value="">All databases</option>
                  {ready.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <div className="grid grid-cols-[minmax(0,1fr)_6.5rem] gap-2">
              <label className={label}>
                Player
                <input value={form.player} onChange={set("player")} placeholder="Carlsen" className={`${field} mt-1`} />
              </label>
              <label className={label}>
                <span className="sr-only">Player&apos;s color</span>
                <span aria-hidden>&nbsp;</span>
                <select value={form.playerColor} onChange={set("playerColor")} className={`${field} mt-1`}>
                  <option value="">Either</option>
                  <option value="white">White</option>
                  <option value="black">Black</option>
                </select>
              </label>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <label className={label}>
                White
                <input value={form.white} onChange={set("white")} className={`${field} mt-1`} />
              </label>
              <label className={label}>
                Black
                <input value={form.black} onChange={set("black")} className={`${field} mt-1`} />
              </label>
            </div>
            <fieldset className="flex items-center gap-3 text-caption text-ink-soft">
              <legend className="sr-only">How names match</legend>
              {(["starts", "contains"] as const).map((m) => (
                <label key={m} className="inline-flex items-center gap-1.5">
                  <input type="radio" name="nameMode" value={m} checked={form.nameMode === m} onChange={set("nameMode")} className="accent-[var(--brass)]" />
                  {m === "starts" ? "Names start with" : "Names contain"}
                </label>
              ))}
            </fieldset>
            <div className="grid grid-cols-2 gap-2">
              <label className={label}>
                Event
                <input value={form.event} onChange={set("event")} className={`${field} mt-1`} />
              </label>
              <label className={label}>
                Site
                <input value={form.site} onChange={set("site")} className={`${field} mt-1`} />
              </label>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <label className={label}>
                Year from
                <input value={form.yearFrom} onChange={set("yearFrom")} inputMode="numeric" className={`${field} mt-1`} />
              </label>
              <label className={label}>
                to
                <input value={form.yearTo} onChange={set("yearTo")} inputMode="numeric" className={`${field} mt-1`} />
              </label>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <label className={label} title="Both players rated at least this">
                Both ≥
                <input value={form.eloFrom} onChange={set("eloFrom")} inputMode="numeric" className={`${field} mt-1`} />
              </label>
              <label className={label} title="Both players rated at most this">
                Both ≤
                <input value={form.eloTo} onChange={set("eloTo")} inputMode="numeric" className={`${field} mt-1`} />
              </label>
              <label className={label} title="Average rating at least this">
                Avg ≥
                <input value={form.avgFrom} onChange={set("avgFrom")} inputMode="numeric" className={`${field} mt-1`} />
              </label>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <label className={label} title="A code (C50) or a prefix (B9 is B90 to B99)">
                ECO from
                <input value={form.ecoFrom} onChange={set("ecoFrom")} className={`${field} mt-1 uppercase`} />
              </label>
              <label className={label}>
                to
                <input value={form.ecoTo} onChange={set("ecoTo")} className={`${field} mt-1 uppercase`} />
              </label>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <label className={label}>
                Result
                <select value={form.result} onChange={set("result")} className={`${field} mt-1`}>
                  <option value="">Any</option>
                  <option value="1-0">1-0</option>
                  <option value="0-1">0-1</option>
                  <option value="1/2-1/2">½-½</option>
                  <option value="decisive">Decisive</option>
                </select>
              </label>
              <label className={label}>
                Title
                <select value={form.title} onChange={set("title")} className={`${field} mt-1`}>
                  <option value="">Any</option>
                  {["GM", "IM", "WGM", "FM", "WIM", "CM", "WFM"].map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                </select>
              </label>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <label className={label}>
                Moves from
                <input value={form.movesFrom} onChange={set("movesFrom")} inputMode="numeric" className={`${field} mt-1`} />
              </label>
              <label className={label}>
                to
                <input value={form.movesTo} onChange={set("movesTo")} inputMode="numeric" className={`${field} mt-1`} />
              </label>
            </div>
            <div className="flex flex-col gap-1.5 text-small">
              <label className="inline-flex items-center gap-2">
                <input type="checkbox" checked={form.annotated === "1"} onChange={check("annotated")} className="accent-[var(--brass)]" />
                Annotated games only
              </label>
              <label className="inline-flex items-center gap-2">
                <input type="checkbox" checked={form.includeDuplicates === "1"} onChange={check("includeDuplicates")} className="accent-[var(--brass)]" />
                Include duplicates
              </label>
            </div>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <Button type="submit" variant="primary" disabled={searching || ready.length === 0} icon={<Search aria-hidden className="size-4" />}>
                {searching ? "Searching…" : "Search"}
              </Button>
              <Button type="button" variant="quiet" onClick={() => setForm(EMPTY)}>
                Clear
              </Button>
              <button
                type="button"
                disabled={saving}
                onClick={() => setSavingSearchOpen(true)}
                className="ml-auto inline-flex min-h-6 items-center gap-1 text-small text-ink-soft hover:text-ink"
                title="Save this search"
              >
                <Bookmark aria-hidden className="size-4" />
                Save
              </button>
            </div>
            {data && data.searches.length > 0 && (
              <Disclosure title="Manage saved searches" variant="quiet">
                <ul className="mt-1">
                  {data.searches.map((s) => (
                    <li key={s.id} className="flex items-center justify-between gap-2 py-0.5 text-small">
                      <span className="truncate">{s.name}</span>
                      <button type="button" aria-label={`Delete ${s.name}`} onClick={() => void post({ action: "delete-search", id: s.id }).then(load)} className="grid size-6 place-items-center rounded-control hover:bg-surface-sunk hover:text-ink">
                        <X aria-hidden className="size-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
              </Disclosure>
            )}
          </form>

          <div className="min-w-0">
            <div className="flex min-h-9 flex-wrap items-center gap-x-4 gap-y-2" aria-live="polite">
              <div role="tablist" aria-label="Results" className="inline-flex rounded-control border border-line bg-surface-sunk p-0.5">
                {(["search", "clipboard"] as const).map((v) => (
                  <button
                    key={v}
                    role="tab"
                    type="button"
                    aria-selected={view === v}
                    onClick={() => {
                      setView(v);
                      if (v === "clipboard") loadClip();
                    }}
                    className={`inline-flex h-8 items-center whitespace-nowrap rounded-[5px] px-3 text-small font-semibold transition-colors ${view === v ? "border border-line-strong/80 bg-surface text-ink shadow-[var(--shadow-xs)]" : "border border-transparent text-ink-soft hover:text-ink"}`}
                  >
                    {v === "search" ? "Results" : `Clipboard${data?.clipboard ? ` (${fmt.format(data.clipboard)})` : ""}`}
                  </button>
                ))}
              </div>
              {view === "search" && found && (
                <p className="tabular text-small text-ink-soft">
                  {total !== null ? `${fmt.format(total)} games` : found.games.length ? "Counting…" : "No games"}
                  {found.games.length > 0 && `, showing ${fmt.format(page * 50 + 1)} to ${fmt.format(page * 50 + found.games.length)}`}
                  <span className="text-ink-faint"> ({Math.round(found.ms)} ms)</span>
                </p>
              )}
              <div className="ml-auto flex items-center gap-1">
                {view === "search" && found && found.games.length > 0 && (
                  <Button variant="quiet" aria-pressed={showStats} onClick={() => setShowStats((v) => !v)} icon={<BarChart3 aria-hidden className="size-4" />}>
                    Statistics
                  </Button>
                )}
                {view === "search" && found && found.games.length > 0 && (
                  <Button variant="quiet" onClick={() => void toggleClip(found.games, true)} icon={<Plus aria-hidden className="size-4" />}>
                    Page to clipboard
                  </Button>
                )}
                {view === "clipboard" && (clip?.length ?? 0) > 0 && (
                  <>
                    <Button variant="quiet" onClick={() => setCopying(true)} icon={<FolderInput aria-hidden className="size-4" />}>
                      Copy to my database
                    </Button>
                    <a href="/api/databases?clipboard=pgn" download className="inline-flex h-10 items-center gap-2 rounded-control px-3 text-small font-semibold text-ink-soft hover:bg-surface-sunk hover:text-ink">
                      <Download aria-hidden className="size-4" />
                      Export PGN
                    </a>
                    <Button variant="quiet" onClick={() => setConfirmClearClip(true)} icon={<Trash2 aria-hidden className="size-4" />}>
                      Empty
                    </Button>
                  </>
                )}
              </div>
            </div>
            {searchError && (
              <p role="alert" className="mt-2 text-small text-blunder">
                {searchError}
              </p>
            )}
            {view === "search" && showStats && applied && found && found.games.length > 0 && (
              <div className="mt-4">
                <SearchStats query={applied} />
              </div>
            )}
            <div className="mt-12">
              {view === "search" && !found ? (
                <p className="rounded-panel border border-dashed border-line-strong px-4 py-5 text-small text-ink-soft">
                  {ready.length ? "Set any filters and search. With none, the newest games come first." : "A database is still being read."}
                </p>
              ) : shown.length === 0 ? (
                <p className="rounded-panel border border-dashed border-line-strong px-4 py-5 text-small text-ink-soft">
                  {view === "clipboard" ? "The clipboard is empty. Use + on any game to collect it here." : "No games match."}
                </p>
              ) : (
                <DataTable
                  rows={shown}
                  rowKey={refOf}
                  rowHref={(g) => `/analysis?ref=${refOf(g)}`}
                  storageKey="db-search"
                  caption={view === "clipboard" ? "Games on the clipboard" : "Games found"}
                  maxHeight="calc(100dvh - 16rem)"
                  minWidth="820px"
                  columns={columns}
                  {...(view === "search"
                    ? {
                        sort,
                        onSortChange: (s: Sort) => {
                          setSort(s);
                          if (applied) void run(applied, s, 0);
                        },
                      }
                    : {})}
                />
              )}
              {view === "search" && found && found.games.length > 0 && (
                <div className="mt-2 flex items-center gap-1">
                  <Button variant="quiet" disabled={page === 0 || searching} onClick={() => applied && void run(applied, sort, page - 1)} icon={<ChevronLeft aria-hidden className="size-4" />}>
                    Previous
                  </Button>
                  <Button variant="quiet" disabled={!found.more || searching} onClick={() => applied && void run(applied, sort, page + 1)} icon={<ChevronRight aria-hidden className="size-4" />}>
                    Next
                  </Button>
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {adding && <AddDialog onClose={() => setAdding(false)} onAdded={load} post={post} />}
      {renamingDb && (
        <PromptDialog
          title="Rename database"
          label="New name"
          defaultValue={renamingDb.name}
          confirmLabel="Rename"
          onSubmit={(name) => {
            void post({ action: "rename", id: renamingDb.id, name }).then(() => void load());
          }}
          onClose={() => setRenamingDb(null)}
        />
      )}
      {removingDb && (
        <ConfirmDialog
          title={`Remove "${removingDb.name}"?`}
          body={`Remove "${removingDb.name}" and its ${fmt.format(removingDb.games)} games from Bastion? The PGN files on disk are not touched.`}
          confirmLabel="Remove"
          tone="danger"
          onConfirm={() => {
            void post({ action: "remove", id: removingDb.id }).then(() => void load());
          }}
          onClose={() => setRemovingDb(null)}
        />
      )}
      {savingSearchOpen && (
        <PromptDialog
          title="Save search"
          label="Search name"
          placeholder="e.g. Sicilian over 2200"
          confirmLabel="Save"
          onSubmit={(name) => {
            setSaving(true);
            void post({ action: "save-search", name, query: { ...form, dbs: form.dbs || undefined } }).finally(() => {
              setSaving(false);
              void load();
            });
          }}
          onClose={() => setSavingSearchOpen(false)}
        />
      )}
      {confirmClearClip && (
        <ConfirmDialog
          title="Empty clipboard?"
          body="Empty the clipboard? The games stay in their databases."
          confirmLabel="Empty"
          tone="danger"
          onConfirm={() => {
            void post({ action: "clip-clear" }).then(() => {
              loadClip();
              void load();
            });
          }}
          onClose={() => setConfirmClearClip(false)}
        />
      )}
      {copying && (
        <Dialog label="Copy the clipboard" onClose={() => setCopying(false)}>
          <PickUserDb
            label={`Copy ${clip?.length ?? 0} games to`}
            onCancel={() => setCopying(false)}
            onPick={async (to) => {
              const r = await userDbPost({ action: "copy-refs", refs: (clip ?? []).map(refOf), to });
              setNotice(`${r.copied} games copied. They're under My databases, where you can annotate them.`);
              setCopying(false);
              window.location.reload();
            }}
          />
        </Dialog>
      )}
    </>
  );
}

function AddDialog({
  onClose,
  onAdded,
  post,
}: {
  onClose: () => void;
  onAdded: () => void;
  post: (b: Record<string, unknown>) => Promise<{ ok: true; data: Record<string, unknown> } | { ok: false; error: string }>;
}) {
  const host = hostLabel(useHostInfo());
  const [path, setPath] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <Dialog label="Add a database" onClose={onClose}>
      <form
        className="flex flex-col gap-4 p-6"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError(null);
          const r = await post({ action: "add", path, name });
          setBusy(false);
          if (!r.ok) return setError(r.error);
          onAdded();
          onClose();
        }}
      >
        <h2 className="text-h3">Add a database</h2>
        <label className={label}>
          A .pgn file, or a folder of them (path on {host})
          <input value={path} onChange={(e) => setPath(e.target.value)} placeholder="/path/to/LumbrasGigaBase" spellCheck={false} autoFocus className={`${field} mt-1 h-10 font-mono`} />
        </label>
        <label className={label}>
          Name (optional)
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Gigabase" className={`${field} mt-1 h-10`} />
        </label>
        <p className="text-caption text-ink-soft">The files stay where they are and can be deleted once read. Duplicates are skipped. An import cut off by a restart carries on where it stopped.</p>
        {error && (
          <p role="alert" className="text-small text-blunder">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="quiet" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={busy || !path.trim()} icon={<DatabaseZap aria-hidden className="size-4" />}>
            {busy ? "Adding…" : "Add"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

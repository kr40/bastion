"use client";

import { playerHref } from "@/components/players/PlayerView";
import { ChevronLeft, ChevronRight, Search } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { type Column, DataTable } from "@/components/ui/DataTable";
import { BoardEditor, fromFen, type Placement, placementFen, START } from "./BoardEditor";

interface Game {
  db: number;
  id: number;
  white: string;
  black: string;
  whiteElo: number | null;
  blackElo: number | null;
  result: string;
  date: string;
  event: string;
  eco: string | null;
  plies: number;
  ply: number;
}
interface Found {
  total: number;
  white?: number;
  draws?: number;
  black?: number;
  exact?: boolean;
  games: Game[];
  more?: boolean;
  ms: number;
}

const fmt = new Intl.NumberFormat("en-GB");
const field = "h-9 w-full rounded-control border border-line-strong bg-paper px-2 text-small outline-none focus:border-brass";
const PAGE = 50;
const KINDS = ["P", "N", "B", "R", "Q"] as const;
const KIND_NAME: Record<string, string> = { P: "Pawns", N: "Knights", B: "Bishops", R: "Rooks", Q: "Queens" };
const MAX = [8, 10, 10, 10, 9];

type Range = { lo: number[]; hi: number[] };
const ANY: Range = { lo: Array(10).fill(0), hi: [...MAX, ...MAX] };
/** [white P N B R Q, black P N B R Q] */
const PRESETS: { label: string; r: Range; pawnDiff?: [number, number]; either?: boolean }[] = [
  { label: "Rook endings", r: { lo: [0, 0, 0, 1, 0, 0, 0, 0, 1, 0], hi: [8, 0, 0, 1, 0, 8, 0, 0, 1, 0] } },
  { label: "Rook ending, a pawn up", r: { lo: [0, 0, 0, 1, 0, 0, 0, 0, 1, 0], hi: [8, 0, 0, 1, 0, 8, 0, 0, 1, 0] }, pawnDiff: [1, 1], either: true },
  { label: "Pawn endings", r: { lo: Array(10).fill(0), hi: [8, 0, 0, 0, 0, 8, 0, 0, 0, 0] } },
  { label: "Queen endings", r: { lo: [0, 0, 0, 0, 1, 0, 0, 0, 0, 1], hi: [8, 0, 0, 0, 1, 8, 0, 0, 0, 1] } },
  { label: "Bishop against knight", r: { lo: [0, 0, 1, 0, 0, 0, 1, 0, 0, 0], hi: [8, 0, 1, 0, 0, 8, 1, 0, 0, 0] }, either: true },
  { label: "Queens off", r: { lo: Array(10).fill(0), hi: [8, 2, 2, 2, 0, 8, 2, 2, 2, 0] } },
];

const refOf = (g: Game) => `${g.db}-${g.id}`;

const columns: Column<Game>[] = [
  { id: "white", header: "White", className: "max-w-[12rem] truncate", sortValue: (g) => g.white, cell: (g) => <Link href={playerHref(g.white)} className="font-semibold hover:underline">{g.white}</Link> },
  { id: "whiteElo", header: "Elo", align: "right", sortValue: (g) => g.whiteElo, cell: (g) => <span className="text-ink-soft">{g.whiteElo ?? ""}</span> },
  { id: "black", header: "Black", className: "max-w-[12rem] truncate", sortValue: (g) => g.black, cell: (g) => <Link href={playerHref(g.black)} className="font-semibold hover:underline">{g.black}</Link> },
  { id: "blackElo", header: "Elo", align: "right", sortValue: (g) => g.blackElo, cell: (g) => <span className="text-ink-soft">{g.blackElo ?? ""}</span> },
  { id: "result", header: "Result", sortValue: (g) => g.result, cell: (g) => <span className="tabular">{g.result === "1/2-1/2" ? "½-½" : g.result}</span> },
  { id: "at", header: "From move", align: "right", sortValue: (g) => g.ply, cell: (g) => <span className="tabular">{Math.floor(g.ply / 2) + 1}</span> },
  { id: "eco", header: "ECO", hideable: true, sortValue: (g) => g.eco, cell: (g) => <span className="tabular text-ink-soft">{g.eco ?? ""}</span> },
  { id: "date", header: "Date", sortValue: (g) => g.date, cell: (g) => <span className="tabular whitespace-nowrap text-ink-soft">{g.date.replace(/\.\?\?/g, "").replace("????", "")}</span> },
  { id: "event", header: "Event", hideable: true, className: "max-w-[14rem] truncate text-ink-soft", sortValue: (g) => g.event, cell: (g) => (g.event === "?" ? "" : g.event) },
];

/** Searches inside games: a position (exact, or just some pieces), or a material balance. */
export function PositionSearch({ mode }: { mode: "position" | "material" }) {
  const [placement, setPlacement] = useState<Placement>(START);
  const [exact, setExact] = useState(true);
  const [turn, setTurn] = useState<"w" | "b" | "">("w");
  const [fenText, setFenText] = useState("");
  const [range, setRange] = useState<Range>(PRESETS[0].r);
  const [pawnDiff, setPawnDiff] = useState<[number, number] | null>(null);
  const [either, setEither] = useState(false);
  const [minMoves, setMinMoves] = useState("4");
  const [found, setFound] = useState<Found | null>(null);
  const [page, setPage] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastBody, setLastBody] = useState<Record<string, unknown> | null>(null);

  const fen = `${placementFen(placement)} ${turn || "w"} - - 0 1`;

  const runPattern = async (body: Record<string, unknown>, p: number) => {
    setBusy(true);
    setError(null);
    const res = await fetch("/api/databases", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...body, action: "pattern", limit: PAGE, offset: p * PAGE }) }).catch(() => null);
    setBusy(false);
    const j = (await res?.json().catch(() => null)) as (Found & { error?: string }) | null;
    if (!res?.ok || !j) return setError(j?.error ?? "The search didn't work.");
    setFound(j);
    setPage(p);
    setLastBody(body);
  };

  const search = async () => {
    if (mode === "material") {
      return runPattern({ material: { lo: range.lo, hi: range.hi, either, minMoves: Number(minMoves) || 0, ...(pawnDiff ? { pawnDiff } : {}) } }, 0);
    }
    if (!exact) {
      const pieces = Object.entries(placement).map(([square, piece]) => ({ square, piece }));
      return runPattern({ pieces, ...(turn ? { turn } : {}) }, 0);
    }
    setBusy(true);
    setError(null);
    const res = await fetch(`/api/databases?position=${encodeURIComponent(fen)}&limit=200`).catch(() => null);
    setBusy(false);
    const j = (await res?.json().catch(() => null)) as (Found & { error?: string }) | null;
    if (!res?.ok || !j) return setError(j?.error ? `That position can't be searched: ${j.error}` : "The search didn't work.");
    setFound({ ...j, more: false });
    setPage(0);
    setLastBody(null);
  };

  const setCount = (side: 0 | 1, k: number, which: "lo" | "hi", v: string) => {
    const n = Math.max(0, Math.min(MAX[k], Number(v) || 0));
    const next = { lo: [...range.lo], hi: [...range.hi] };
    next[which][side * 5 + k] = n;
    setRange(next);
  };

  return (
    <section aria-label={mode === "material" ? "Material search" : "Position search"} className="mt-6 grid gap-6 lg:grid-cols-[19rem_minmax(0,1fr)]">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void search();
        }}
        className="flex flex-col gap-3 self-start lg:sticky lg:top-6"
      >
        {mode === "position" ? (
          <>
            <BoardEditor value={placement} onChange={setPlacement} />
            <div className="flex flex-wrap gap-2 text-small">
              <Button type="button" variant="quiet" onClick={() => setPlacement(START)}>
                Start position
              </Button>
              <Button type="button" variant="quiet" onClick={() => setPlacement({})}>
                Empty
              </Button>
            </div>
            <label className="block text-caption text-ink-soft">
              Or paste a FEN
              <input
                value={fenText}
                onChange={(e) => {
                  setFenText(e.target.value);
                  const p = fromFen(e.target.value);
                  if (p) {
                    setPlacement(p);
                    const side = e.target.value.trim().split(/\s+/)[1];
                    if (side === "w" || side === "b") setTurn(side);
                  }
                }}
                spellCheck={false}
                className={`${field} mt-1 font-mono text-caption`}
              />
            </label>
            <fieldset className="flex flex-col gap-1.5 text-small">
              <legend className="sr-only">What to match</legend>
              <label className="inline-flex items-center gap-2">
                <input type="radio" checked={exact} onChange={() => setExact(true)} className="accent-[var(--brass)]" />
                This exact position
              </label>
              <label className="inline-flex items-center gap-2">
                <input type="radio" checked={!exact} onChange={() => setExact(false)} className="accent-[var(--brass)]" />
                These pieces on these squares, anything else anywhere
              </label>
            </fieldset>
            <label className="block text-caption text-ink-soft">
              To move
              <select value={turn} onChange={(e) => setTurn(e.target.value as "w" | "b" | "")} className={`${field} mt-1`}>
                <option value="w">White</option>
                <option value="b">Black</option>
                {!exact && <option value="">Either</option>}
              </select>
            </label>
          </>
        ) : (
          <>
            <div className="flex flex-wrap gap-1.5">
              {PRESETS.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => {
                    setRange(p.r);
                    setPawnDiff(p.pawnDiff ?? null);
                    setEither(!!p.either);
                  }}
                  className="rounded-full border border-line-strong px-2.5 py-1 text-caption hover:border-ink-soft"
                >
                  {p.label}
                </button>
              ))}
            </div>
            <table className="text-small">
              <caption className="sr-only">Pieces each side has, at least and at most</caption>
              <thead>
                <tr className="text-caption text-ink-soft">
                  <th scope="col" className="text-left font-normal" />
                  <th scope="col" colSpan={2} className="font-normal">
                    White
                  </th>
                  <th scope="col" colSpan={2} className="font-normal">
                    Black
                  </th>
                </tr>
              </thead>
              <tbody>
                {KINDS.map((k, i) => (
                  <tr key={k}>
                    <th scope="row" className="pr-2 text-left font-normal text-ink-soft">
                      {KIND_NAME[k]}
                    </th>
                    {([0, 1] as const).map((side) => (
                      <td key={side} colSpan={2} className="px-1 py-0.5">
                        <span className="flex items-center gap-1">
                          <input aria-label={`${side ? "Black" : "White"} ${KIND_NAME[k].toLowerCase()} at least`} inputMode="numeric" value={range.lo[side * 5 + i]} onChange={(e) => setCount(side, i, "lo", e.target.value)} className={`${field} h-8 w-10 text-center`} />
                          <span className="text-ink-faint">to</span>
                          <input aria-label={`${side ? "Black" : "White"} ${KIND_NAME[k].toLowerCase()} at most`} inputMode="numeric" value={range.hi[side * 5 + i]} onChange={(e) => setCount(side, i, "hi", e.target.value)} className={`${field} h-8 w-10 text-center`} />
                        </span>
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
            <label className="block text-caption text-ink-soft">
              White pawns minus Black pawns
              <select
                value={pawnDiff ? `${pawnDiff[0]},${pawnDiff[1]}` : ""}
                onChange={(e) => setPawnDiff(e.target.value ? (e.target.value.split(",").map(Number) as [number, number]) : null)}
                className={`${field} mt-1`}
              >
                <option value="">Any</option>
                <option value="0,0">Equal</option>
                <option value="1,1">White a pawn up</option>
                <option value="2,8">White two or more up</option>
                <option value="-1,-1">Black a pawn up</option>
              </select>
            </label>
            <label className="inline-flex items-center gap-2 text-small">
              <input type="checkbox" checked={either} onChange={(e) => setEither(e.target.checked)} className="accent-[var(--brass)]" />
              Either color
            </label>
            <label className="block text-caption text-ink-soft">
              Lasting at least (moves)
              <input value={minMoves} onChange={(e) => setMinMoves(e.target.value)} inputMode="numeric" className={`${field} mt-1 w-24`} />
            </label>
            <Button type="button" variant="quiet" onClick={() => setRange(ANY)}>
              Clear the counts
            </Button>
          </>
        )}
        <div>
          <Button type="submit" variant="primary" disabled={busy} icon={<Search aria-hidden className="size-4" />}>
            {busy ? "Searching…" : "Search"}
          </Button>
        </div>
        {error && (
          <p role="alert" className="text-small text-blunder">
            {error}
          </p>
        )}
      </form>

      <div className="min-w-0" aria-live="polite">
        {!found ? (
          <p className="rounded-panel border border-dashed border-line-strong px-4 py-5 text-small text-ink-soft">
            {mode === "position" ? "Set up a position and search. Games that reach it are listed strongest first." : "Pick a kind of ending or set the counts. Games where that balance lasts are listed strongest first."}
          </p>
        ) : (
          <>
            <div className="flex min-h-9 flex-wrap items-baseline justify-between gap-2">
              <p className="tabular text-small">
                <span className="font-semibold">
                  {found.exact === false ? "About " : ""}
                  {fmt.format(found.total)} games
                </span>
                {found.white !== undefined && found.total > 0 && (
                  <span className="text-ink-soft">
                    , White scores {Math.round(((found.white + (found.draws ?? 0) / 2) / Math.max(1, found.white + (found.draws ?? 0) + (found.black ?? 0))) * 100)}%
                  </span>
                )}
                <span className="text-ink-faint"> ({found.ms < 1000 ? `${Math.round(found.ms)} ms` : `${(found.ms / 1000).toFixed(1)} s`})</span>
              </p>
              {mode === "position" && exact && found.total > 0 && (
                <span className="flex gap-3 text-small">
                  <Link href={`/analysis?fen=${encodeURIComponent(fen)}`} className="font-semibold text-brass-text underline-offset-2 hover:underline">
                    Analyze
                  </Link>
                  <Link href={`/games/databases/report?fen=${encodeURIComponent(fen)}`} className="font-semibold text-brass-text underline-offset-2 hover:underline">
                    Opening report
                  </Link>
                </span>
              )}
            </div>
            {found.games.length === 0 ? (
              <p className="mt-3 rounded-panel border border-dashed border-line-strong px-4 py-5 text-small text-ink-soft">No games match.</p>
            ) : (
              <div className="mt-12">
                <DataTable rows={found.games} rowKey={refOf} rowHref={(g) => `/analysis?ref=${refOf(g)}&ply=${g.ply}`} storageKey="db-position" caption="Games found" maxHeight="calc(100dvh - 16rem)" minWidth="760px" columns={columns} />
              </div>
            )}
            {lastBody && (found.more || page > 0) && (
              <div className="mt-2 flex items-center gap-1">
                <Button variant="quiet" disabled={page === 0 || busy} onClick={() => void runPattern(lastBody, page - 1)} icon={<ChevronLeft aria-hidden className="size-4" />}>
                  Previous
                </Button>
                <Button variant="quiet" disabled={!found.more || busy} onClick={() => void runPattern(lastBody, page + 1)} icon={<ChevronRight aria-hidden className="size-4" />}>
                  Next
                </Button>
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
}

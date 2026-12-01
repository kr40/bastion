"use client";

import { useEffect, useState } from "react";

interface Stats {
  games: number;
  capped: boolean;
  results: { white: number; draws: number; black: number; unknown: number };
  years: [number, number][];
  ratings: [number, number][];
  lengths: [number, number][];
  avgRating: number | null;
  avgMoves: number | null;
  avgDecisiveMoves: number | null;
  ms: number;
}

const fmt = new Intl.NumberFormat("en-GB");
const pct = (n: number, total: number) => (total ? Math.round((n / total) * 100) : 0);

/** One series of counts as thin vertical bars, with the value on hover and a few axis labels. */
function Bars({ title, data, label, unit }: { title: string; data: [number, number][]; label: (k: number) => string; unit: string }) {
  if (data.length === 0) return null;
  const max = Math.max(...data.map((d) => d[1]));
  return (
    <figure className="min-w-0">
      <figcaption className="text-small font-semibold">{title}</figcaption>
      <div className="mt-2 flex h-24 items-end gap-[2px]" role="img" aria-label={`${title}: ${data.map((d) => `${label(d[0])} ${d[1]}`).join(", ")}`}>
        {data.map(([k, v]) => (
          <div key={k} className="group relative flex h-full min-w-[3px] flex-1 items-end" title={`${label(k)}: ${fmt.format(v)} ${unit}`}>
            <div className="w-full rounded-t-[2px] bg-brass group-hover:brightness-110" style={{ height: `${Math.max(2, (v / max) * 100)}%` }} />
          </div>
        ))}
      </div>
      <div className="mt-1 flex justify-between text-caption text-ink-faint" aria-hidden>
        <span>{label(data[0][0])}</span>
        {data.length > 2 && <span>{label(data[Math.floor(data.length / 2)][0])}</span>}
        {data.length > 1 && <span>{label(data[data.length - 1][0])}</span>}
      </div>
    </figure>
  );
}

/** Statistics for every game a search matches. */
export function SearchStats({ query }: { query: Record<string, string> }) {
  const [state, setState] = useState<{ key: string; data?: Stats; error?: string } | null>(null);
  const params = new URLSearchParams({ stats: "1" });
  for (const [k, v] of Object.entries(query)) if (v.trim()) params.set(k, v.trim());
  const key = params.toString();

  useEffect(() => {
    let live = true;
    fetch(`/api/databases?${key}`)
      .then(async (r) => {
        const d = await r.json();
        if (live) setState(r.ok ? { key, data: d } : { key, error: d.error ?? "Couldn't work out the statistics." });
      })
      .catch(() => live && setState({ key, error: "Couldn't reach the app's server." }));
    return () => {
      live = false;
    };
  }, [key]);

  if (!state || state.key !== key) return <div className="skeleton h-48 w-full" aria-busy aria-label="Working out statistics" />;
  if (state.error) return <p className="text-small text-blunder">{state.error}</p>;
  const s = state.data!;
  const decided = s.results.white + s.results.draws + s.results.black;
  // Years: by decade when the span is long.
  const span = s.years.length ? s.years.at(-1)![0] - s.years[0][0] : 0;
  const years: [number, number][] =
    span > 60
      ? [...s.years.reduce((m, [y, n]) => m.set(Math.floor(y / 10) * 10, (m.get(Math.floor(y / 10) * 10) ?? 0) + n), new Map<number, number>()).entries()]
      : s.years;

  return (
    <section aria-label="Statistics for this search" className="rounded-panel border border-line p-4">
      <p className="text-small text-ink-soft">
        {s.capped ? `The first ${fmt.format(s.games)} games that match` : `${fmt.format(s.games)} games`}
        <span className="text-ink-faint"> ({fmt.format(s.ms)} ms)</span>
      </p>
      <div className="mt-3 grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        <div>
          <p className="text-small font-semibold">Results</p>
          <div className="mt-2 flex h-3 overflow-hidden rounded-full" role="img" aria-label={`White won ${pct(s.results.white, decided)}%, drawn ${pct(s.results.draws, decided)}%, Black won ${pct(s.results.black, decided)}%`}>
            <div className="bg-[var(--square-light)]" style={{ width: `${pct(s.results.white, decided)}%` }} />
            <div className="mx-[2px] bg-line-strong" style={{ width: `${pct(s.results.draws, decided)}%` }} />
            <div className="bg-[var(--square-dark)]" style={{ width: `${pct(s.results.black, decided)}%` }} />
          </div>
          <dl className="tabular mt-2 grid grid-cols-3 gap-2 text-small">
            <div>
              <dt className="text-ink-soft">White won</dt>
              <dd className="font-semibold">{pct(s.results.white, decided)}%</dd>
            </div>
            <div>
              <dt className="text-ink-soft">Drawn</dt>
              <dd className="font-semibold">{pct(s.results.draws, decided)}%</dd>
            </div>
            <div>
              <dt className="text-ink-soft">Black won</dt>
              <dd className="font-semibold">{pct(s.results.black, decided)}%</dd>
            </div>
          </dl>
          <dl className="tabular mt-4 grid grid-cols-3 gap-2 text-small">
            <div>
              <dt className="text-ink-soft">Average rating</dt>
              <dd className="font-semibold">{s.avgRating ?? "–"}</dd>
            </div>
            <div>
              <dt className="text-ink-soft">Average length</dt>
              <dd className="font-semibold">{s.avgMoves ? `${s.avgMoves} moves` : "–"}</dd>
            </div>
            <div>
              <dt className="text-ink-soft">Decisive games</dt>
              <dd className="font-semibold">{s.avgDecisiveMoves ? `${s.avgDecisiveMoves} moves` : "–"}</dd>
            </div>
          </dl>
        </div>
        <div className="grid gap-6 sm:grid-cols-3">
          <Bars title={span > 60 ? "Games by decade" : "Games by year"} data={years} label={(k) => (span > 60 ? `${k}s` : String(k))} unit="games" />
          <Bars title="Average rating" data={s.ratings.filter(([k]) => k >= 1000)} label={(k) => String(k)} unit="games" />
          <Bars title="Length in moves" data={s.lengths} label={(k) => (k >= 150 ? "150+" : String(k))} unit="games" />
        </div>
      </div>
    </section>
  );
}

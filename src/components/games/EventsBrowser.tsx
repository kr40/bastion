"use client";

import { Search } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { FIELD_LABEL } from "@/components/ui/Text";

interface EventRow {
  db: number;
  name: string;
  year: number;
  games: number;
  from: number;
  to: number;
  avgElo: number | null;
  site: string | null;
}

/** yyyymmdd (0 for unknown parts) → "14 Mar 2026", "Mar 2026" or "2026". */
export function ymd(n: number): string {
  if (!n) return "";
  const y = Math.floor(n / 10000);
  const m = Math.floor(n / 100) % 100;
  const d = n % 100;
  if (!y) return "";
  if (!m) return String(y);
  const month = new Date(Date.UTC(2000, m - 1, 1)).toLocaleString("en-GB", { month: "short", timeZone: "UTC" });
  return d ? `${d} ${month} ${y}` : `${month} ${y}`;
}

export const eventHref = (e: { db: number; name: string; year: number }) => `/games/events/view?db=${e.db}&year=${e.year}&name=${encodeURIComponent(e.name)}`;

/** Find a tournament in your reference databases by name and year; with nothing entered, the latest ones. */
export function EventsBrowser() {
  const [query, setQuery] = useState("");
  const [year, setYear] = useState("");
  const [contains, setContains] = useState(false);
  const [state, setState] = useState<{ kind: "busy" } | { kind: "error"; message: string } | { kind: "done"; rows: EventRow[]; ms: number; asked: string }>({ kind: "busy" });

  const run = async (q: string, y: string, c: boolean) => {
    setState({ kind: "busy" });
    const p = new URLSearchParams({ q });
    if (y) p.set("year", y);
    if (c) p.set("contains", "1");
    try {
      const res = await fetch(`/api/events?${p}`);
      const d = await res.json();
      if (!res.ok) return setState({ kind: "error", message: d.error ?? "Couldn't search events." });
      setState({ kind: "done", rows: d.events, ms: d.ms, asked: q || y ? "match" : "recent" });
    } catch {
      setState({ kind: "error", message: "Couldn't reach the app's server." });
    }
  };
  useEffect(() => {
    const t = setTimeout(() => void run("", "", false), 0);
    return () => clearTimeout(t);
  }, []);

  return (
    <div className="mt-6">
      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          void run(query.trim(), year.trim(), contains);
        }}
      >
        <label className={`min-w-[14rem] flex-1 ${FIELD_LABEL}`}>
          Event name
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Tata Steel, Olympiad, Candidates…" className="mt-1.5 h-10 w-full rounded-control border border-line-strong bg-paper px-3 font-normal outline-none focus:border-brass" />
        </label>
        <label className={`w-28 ${FIELD_LABEL}`}>
          Year
          <input value={year} onChange={(e) => setYear(e.target.value.replace(/\D/g, "").slice(0, 4))} inputMode="numeric" placeholder="Any" className="mt-1.5 h-10 w-full rounded-control border border-line-strong bg-paper px-3 font-normal outline-none focus:border-brass" />
        </label>
        <label className="flex h-10 items-center gap-2 text-small">
          <input type="checkbox" checked={contains} onChange={(e) => setContains(e.target.checked)} className="accent-[var(--brass)]" />
          Anywhere in the name
        </label>
        <Button type="submit" variant="primary" icon={<Search aria-hidden className="size-4" />}>
          Find events
        </Button>
      </form>

      {state.kind === "busy" && <div className="skeleton mt-6 h-64 w-full" aria-busy aria-label="Searching events" />}
      {state.kind === "error" && <p className="mt-6 text-body text-blunder">{state.message}</p>}
      {state.kind === "done" && (
        <>
          <p className="mt-6 text-small text-ink-soft">
            {state.rows.length === 0
              ? state.asked === "recent"
                ? "No events yet. Import a database on the Databases tab."
                : "No events match."
              : `${state.asked === "recent" ? "The latest events in your databases" : `${state.rows.length} ${state.rows.length === 1 ? "event" : "events"}`}, in ${state.ms} ms.`}
          </p>
          {state.rows.length > 0 && (
            <ul className="mt-2 border-t border-line">
              {state.rows.map((e) => (
                <li key={`${e.db}-${e.year}-${e.name}`} className="border-b border-line">
                  <Link href={eventHref(e)} className="flex flex-wrap items-baseline gap-x-4 gap-y-0.5 px-1 py-2.5 hover:bg-surface-sunk">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-body font-semibold">{e.name}</span>
                      <span className="block truncate text-small text-ink-soft">{[e.site, ymd(e.from) === ymd(e.to) ? ymd(e.from) : `${ymd(e.from)} to ${ymd(e.to)}`].filter(Boolean).join(", ") || e.year}</span>
                    </span>
                    <span className="tabular text-small text-ink-soft">
                      {e.games.toLocaleString("en-US")} {e.games === 1 ? "game" : "games"}
                      {e.avgElo ? `, average rating ${e.avgElo}` : ""}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}

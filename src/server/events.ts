import "server-only";
import { type Crosstable, type EventGame, crosstable } from "@/lib/chess/crosstable";
import { engine } from "./engine";

export interface EventRow {
  db: number;
  name: string;
  year: number;
  games: number;
  /** yyyymmdd, with 0 for unknown parts. */
  from: number;
  to: number;
  avgElo: number | null;
  site: string | null;
}

export function findEvents(q: { query?: string; year?: number; contains?: boolean; dbs?: number[] }) {
  return engine<{ events: EventRow[]; ms: number }>(
    "events",
    { query: q.query ?? "", year: q.year, nameMode: q.contains ? "contains" : undefined, dbs: q.dbs, limit: 80 },
    30_000,
  );
}

export interface EventPage {
  name: string;
  year: number;
  db: number;
  site: string | null;
  from: string | null;
  to: string | null;
  avgElo: number | null;
  games: (EventGame & { eco: string | null; plies: number; site: string })[];
  truncated: boolean;
  table: Crosstable;
  ms: number;
}

/** One tournament: its games, standings and cross-table. */
export async function eventPage(db: number, name: string, year: number): Promise<EventPage> {
  const r = await engine<{ games: (EventGame & { eco: string | null; plies: number; site: string; avgElo: number | null })[]; truncated: boolean; ms: number }>("event", { db, name, year }, 30_000);
  const games = r.games;
  const dates = games.map((g) => g.date).filter((d) => d && !d.startsWith("?")).sort();
  const elos = games.map((g) => g.avgElo).filter((x): x is number => !!x);
  const sites = new Map<string, number>();
  for (const g of games) if (g.site && g.site !== "?") sites.set(g.site, (sites.get(g.site) ?? 0) + 1);
  return {
    name,
    year,
    db,
    site: [...sites.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null,
    from: dates[0] ?? null,
    to: dates.at(-1) ?? null,
    avgElo: elos.length ? Math.round(elos.reduce((a, b) => a + b, 0) / elos.length) : null,
    games,
    truncated: r.truncated,
    table: crosstable(games, { name }),
    ms: r.ms,
  };
}

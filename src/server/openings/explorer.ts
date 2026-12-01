import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db/client";
import { explorerCache, settings } from "@/db/schema";
import { positionKey } from "@/lib/chess/position";
import { type RefGameAt, listDatabases, positionLookup } from "../refdb";
import { openingAt } from "./names";

/**
 * Opening statistics (PLAN.md 5.1), from two places.
 *
 * "Masters" comes from your own reference databases when you have any: over-the-board games whose
 * players average 2200 to 2900 (databases named as online games are left out). The Lichess masters database holds the same games (84 of 84 sampled were also in the
 * reference databases, 22 November 2026), so with a reference database it is not asked at all, and
 * masters numbers work without the internet. Without one, the Lichess masters database is asked online.
 *
 * "Lichess" is the database of online games by rating band; it needs a personal Lichess token, which
 * the player adds in Settings. Online requests are made one at a time, cached for a long time, and
 * every caller must cope with the explorer being unavailable.
 */

export interface ExplorerMove {
  uci: string;
  san: string;
  white: number;
  draws: number;
  black: number;
  averageRating?: number;
}

export interface ExplorerTopGame {
  id: string;
  uci: string;
  winner: "white" | "black" | null;
  white: { name: string; rating: number };
  black: { name: string; rating: number };
  year: number;
}

export interface ExplorerResult {
  white: number;
  draws: number;
  black: number;
  moves: ExplorerMove[];
  topGames: ExplorerTopGame[];
  opening: { eco: string; name: string } | null;
  /** Where masters numbers came from: your reference databases, or the Lichess masters database online. */
  source?: "reference" | "lichess";
}

/**
 * Games count as master games when their players average between these ratings. The top end leaves
 * out engines, which some collections of online games include with ratings above 3000.
 */
export const MASTER_BAND: [number, number] = [2200, 2900];

/** A database of online games (by its name): its ratings are not over-the-board ratings, so it is left out of masters numbers. */
const ONLINE_NAME = /online|lichess|chess\.?com|internet|blitz|bullet|engine|computer|\bbots?\b/i;

/**
 * The games to show as examples. Big collections carry some noise at the top of the rating list
 * (engine games, entries with a wrong rating, the same game from two sources), so a game is shown
 * only when both players have a rating in the masters band, it has a year, neither name is an
 * engine or "NN", and the two players haven't been listed already.
 */
function modelGames(games: RefGameAt[]): RefGameAt[] {
  const [lo, hi] = MASTER_BAND;
  const rated = (e: number | null) => e !== null && e >= lo && e <= hi;
  const notAPerson = /\b(NN|CPU|x64|bot)\b|N\.N\.|\d\.\d|^\?*$/i;
  const surname = (n: string) => n.split(",")[0].trim().toLowerCase().replace(/[^a-z]/g, "");
  const seen = new Set<string>();
  const out: RefGameAt[] = [];
  for (const g of games) {
    if (!rated(g.whiteElo) || !rated(g.blackElo) || !g.year || g.year < 1850) continue;
    if (notAPerson.test(g.white) || notAPerson.test(g.black)) continue;
    // One game for each pair of players, so six games aren't one match.
    const key = [surname(g.white), surname(g.black)].sort().join("|");
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(g);
    if (out.length === 6) break;
  }
  return out;
}

/** Masters numbers from your over-the-board reference databases: null when there is none to ask. */
async function mastersFromReference(fen: string): Promise<ExplorerResult | null> {
  const { databases } = await listDatabases().catch(() => ({ databases: [] }));
  const otb = databases.filter((d) => d.status === "ready" && !ONLINE_NAME.test(d.name)).map((d) => d.id);
  if (otb.length === 0) return null;
  const r = await positionLookup(fen, { band: MASTER_BAND, limit: 60, dbs: otb }).catch(() => null);
  if (!r || r.databases === 0) return null;
  const sum = (k: "white" | "draws" | "black") => r.moves.reduce((n, m) => n + m[k], 0);
  return {
    white: sum("white"),
    draws: sum("draws"),
    black: sum("black"),
    moves: r.moves.slice(0, 12).map((m) => ({ uci: m.uci, san: m.san, white: m.white, draws: m.draws, black: m.black, averageRating: m.avgElo ?? undefined })),
    // The id is the game's place in your databases ("5-123"); masterGameHref turns it into a link.
    topGames: modelGames(r.games).map((g) => ({
      id: `${g.db}-${g.id}`,
      uci: "",
      winner: g.result === "1-0" ? ("white" as const) : g.result === "0-1" ? ("black" as const) : null,
      white: { name: g.white, rating: g.whiteElo ?? 0 },
      black: { name: g.black, rating: g.blackElo ?? 0 },
      year: g.year ?? 0,
    })),
    opening: openingAt(fen),
    source: "reference",
  };
}

export type ExplorerResponse =
  | { ok: true; data: ExplorerResult; cached: boolean }
  | { ok: false; reason: "needs-token" | "unavailable" | "rate-limited"; message: string };

const HOST = "https://explorer.lichess.ovh";
const USER_AGENT = "Bastion/1.0 (+https://github.com/kr40/bastion)";
const DAY = 86_400_000;
const TTL = { masters: 60 * DAY, lichess: 14 * DAY };

/** Lichess rating bands the explorer accepts. */
export const RATING_BANDS = [400, 1000, 1200, 1400, 1600, 1800, 2000, 2200, 2500] as const;

/** The two bands either side of a rating, e.g. 1100 → [1000, 1200]. */
export function bandsFor(rating: number): number[] {
  let i = RATING_BANDS.findIndex((b, k) => rating >= b && (k === RATING_BANDS.length - 1 || rating < RATING_BANDS[k + 1]));
  if (i < 0) i = 0;
  return [RATING_BANDS[i], RATING_BANDS[Math.min(i + 1, RATING_BANDS.length - 1)]].filter((v, k, a) => a.indexOf(v) === k);
}

// One request at a time, with a cool-down after a 429.
let chain: Promise<unknown> = Promise.resolve();
let coolDownUntil = 0;

function serial<T>(fn: () => Promise<T>): Promise<T> {
  const next = chain.then(fn, fn);
  chain = next.catch(() => {});
  return next;
}

export async function getLichessToken(): Promise<string | null> {
  const row = await db.query.settings.findFirst({ where: eq(settings.key, "lichessToken") });
  return typeof row?.value === "string" && row.value.length > 10 ? row.value : null;
}

function normalise(raw: Record<string, unknown>): ExplorerResult {
  const r = raw as unknown as ExplorerResult & { topGames?: ExplorerTopGame[]; recentGames?: ExplorerTopGame[] };
  return {
    white: r.white ?? 0,
    draws: r.draws ?? 0,
    black: r.black ?? 0,
    moves: (r.moves ?? []).map((m) => ({
      uci: m.uci,
      san: m.san,
      white: m.white,
      draws: m.draws,
      black: m.black,
      averageRating: m.averageRating,
    })),
    topGames: (r.topGames ?? []).slice(0, 8).map((g) => ({
      id: g.id,
      uci: g.uci,
      winner: g.winner ?? null,
      white: { name: g.white.name, rating: g.white.rating },
      black: { name: g.black.name, rating: g.black.rating },
      year: g.year,
    })),
    opening: r.opening ?? null,
  };
}

export async function explore(
  db_: "masters" | "lichess",
  fen: string,
  opts: { ratings?: number[]; speeds?: string[] } = {},
): Promise<ExplorerResponse> {
  const params = new URLSearchParams({ fen, moves: "12", topGames: db_ === "masters" ? "6" : "0" });
  if (db_ === "lichess") {
    params.set("ratings", (opts.ratings ?? [1000, 1200]).join(","));
    params.set("speeds", (opts.speeds ?? ["blitz", "rapid", "classical"]).join(","));
    params.set("recentGames", "0");
  }
  const key = `${db_}|${positionKey(fen)}|${params.get("ratings") ?? ""}|${params.get("speeds") ?? ""}`;

  if (db_ === "masters") {
    const local = await mastersFromReference(fen);
    if (local) return { ok: true, data: local, cached: false };
  }

  const cached = await db.query.explorerCache.findFirst({ where: eq(explorerCache.key, key) });
  if (cached && Date.now() - cached.fetchedAt.getTime() < TTL[db_]) {
    return { ok: true, data: cached.data as ExplorerResult, cached: true };
  }

  const token = db_ === "lichess" ? await getLichessToken() : null;
  if (db_ === "lichess" && !token) {
    if (cached) return { ok: true, data: cached.data as ExplorerResult, cached: true };
    return { ok: false, reason: "needs-token", message: "Statistics for players at your level need a Lichess token (Settings → Lichess)." };
  }
  if (Date.now() < coolDownUntil) {
    if (cached) return { ok: true, data: cached.data as ExplorerResult, cached: true };
    return { ok: false, reason: "rate-limited", message: "The Lichess explorer asked us to slow down. Try again in a minute." };
  }

  return serial(async () => {
    let res: Response;
    try {
      res = await fetch(`${HOST}/${db_}?${params}`, {
        headers: { "User-Agent": USER_AGENT, Accept: "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        cache: "no-store",
        signal: AbortSignal.timeout(10_000),
      });
    } catch {
      if (cached) return { ok: true, data: cached.data as ExplorerResult, cached: true } as const;
      return { ok: false, reason: "unavailable", message: "Couldn't reach the Lichess opening explorer." } as const;
    }
    if (res.status === 429) {
      coolDownUntil = Date.now() + 61_000;
      if (cached) return { ok: true, data: cached.data as ExplorerResult, cached: true } as const;
      return { ok: false, reason: "rate-limited", message: "The Lichess explorer asked us to slow down. Try again in a minute." } as const;
    }
    if (res.status === 401) {
      return { ok: false, reason: "needs-token", message: "Lichess didn't accept the token. Check it in Settings → Lichess." } as const;
    }
    if (!res.ok) {
      if (cached) return { ok: true, data: cached.data as ExplorerResult, cached: true } as const;
      return { ok: false, reason: "unavailable", message: `The Lichess explorer answered with an error (${res.status}).` } as const;
    }
    const data = normalise((await res.json()) as Record<string, unknown>);
    const row = { key, data, fetchedAt: new Date() };
    await db.insert(explorerCache).values(row).onConflictDoUpdate({ target: explorerCache.key, set: row });
    return { ok: true, data, cached: false } as const;
  });
}

/** A master game's PGN, cached forever (games don't change). */
export async function masterGamePgn(id: string): Promise<string | null> {
  if (!/^[A-Za-z0-9]{8}$/.test(id)) return null;
  const key = `mastergame|${id}`;
  const cached = await db.query.explorerCache.findFirst({ where: eq(explorerCache.key, key) });
  if (cached) return cached.data as string;
  return serial(async () => {
    try {
      const res = await fetch(`${HOST}/masters/pgn/${id}`, {
        headers: { "User-Agent": USER_AGENT },
        cache: "no-store",
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) return null;
      const pgn = await res.text();
      const row = { key, data: pgn, fetchedAt: new Date() };
      await db.insert(explorerCache).values(row).onConflictDoUpdate({ target: explorerCache.key, set: row });
      return pgn;
    } catch {
      return null;
    }
  });
}

import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db/client";
import { settings } from "@/db/schema";
import { getAccounts } from "./games";
import { politeFetch } from "./import/http";
import { playUci, sanToUci, validateFen } from "@/lib/chess/position";
import { USERNAME } from "./import/types";

/**
 * Chess.com's public data (PLAN-6, item 20): a player's picture, title and country, their official
 * ratings and records, and the daily games waiting for a move. Everything here is what the site
 * publishes about any account without signing in (https://www.chess.com/news/view/published-data-api);
 * the only thing sent is a username. Requests are made one at a time and the answers are kept, so a
 * profile is asked for once a fortnight and the ratings once an hour. One switch in Settings turns
 * it all off.
 */

export interface SitePlayer {
  username: string;
  /** The real name, when the account shows one. */
  name: string | null;
  /** "GM", "IM", … */
  title: string | null;
  /** Two-letter country code ("IN"). */
  country: string | null;
  avatar: string | null;
}

export interface SiteRating {
  /** "Blitz", "Rapid", "Bullet", "Daily" */
  speed: string;
  now: number;
  best: number | null;
  bestAt: number | null;
  win: number;
  draw: number;
  loss: number;
}

export interface DailyToMove {
  url: string;
  /** When your time runs out, if the site gives it. */
  moveBy: number | null;
}

const DAY = 86_400_000;

async function kept<T>(key: string, ms: number, load: () => Promise<T | undefined>): Promise<T | null> {
  const row = await db.query.settings.findFirst({ where: eq(settings.key, key) });
  const have = row?.value as { at: number; value: T | null } | undefined;
  if (have && Date.now() - have.at < ms) return have.value;
  let value: T | null | undefined;
  try {
    value = await load();
  } catch {
    value = undefined;
  }
  // No answer (no internet, the site is busy): what there was stands, and it is asked again next time.
  if (value === undefined) return have?.value ?? null;
  const next = { key, value: { at: Date.now(), value }, updatedAt: new Date() };
  await db.insert(settings).values(next).onConflictDoUpdate({ target: settings.key, set: next });
  return value;
}

/** Requests go one after another, as the site asks of its public API. */
let queue: Promise<unknown> = Promise.resolve();
function inTurn<T>(job: () => Promise<T>): Promise<T> {
  const run = queue.then(job, job);
  queue = run.catch(() => {});
  return run;
}

async function getJson(path: string): Promise<{ status: number; body: Record<string, unknown> | null }> {
  return inTurn(async () => {
    // A page never waits long for this: no answer in eight seconds counts as none.
    const res = await Promise.race([
      politeFetch(`https://api.chess.com/pub/${path}`, "application/json", "Chess.com"),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error("Chess.com did not answer in time")), 8000)),
    ]);
    return { status: res.status, body: res.ok ? ((await res.json()) as Record<string, unknown>) : null };
  });
}

export async function siteDataEnabled(): Promise<boolean> {
  const row = await db.query.settings.findFirst({ where: eq(settings.key, "sitedata") });
  return (row?.value as { enabled?: boolean } | undefined)?.enabled !== false;
}

export async function setSiteDataEnabled(enabled: boolean) {
  const row = { key: "sitedata", value: { enabled }, updatedAt: new Date() };
  await db.insert(settings).values(row).onConflictDoUpdate({ target: settings.key, set: row });
}

const picture = (url: unknown) => (typeof url === "string" && /^https:\/\/images\.chesscomfiles\.com\//.test(url) ? url : null);

/** A Chess.com account's public profile, or null when there is none (or the switch is off). */
export async function chesscomPlayer(username: string): Promise<SitePlayer | null> {
  if (!USERNAME.test(username) || !(await siteDataEnabled())) return null;
  const user = username.toLowerCase();
  return kept<SitePlayer>(`cc:player:${user}`, 14 * DAY, async () => {
    const { status, body } = await getJson(`player/${encodeURIComponent(user)}`);
    if (status === 404 || status === 410) return { username, name: null, title: null, country: null, avatar: null };
    if (!body) return undefined;
    return {
      username: typeof body.username === "string" ? body.username : username,
      name: typeof body.name === "string" ? body.name.slice(0, 60) : null,
      title: typeof body.title === "string" ? body.title.slice(0, 4) : null,
      country: typeof body.country === "string" ? (body.country.split("/").pop() ?? null) : null,
      avatar: picture(body.avatar),
    };
  });
}

export interface DailyPuzzle {
  title: string;
  /** Its page on Chess.com. */
  url: string;
  /** The day it was published, "2026-11-25". */
  date: string;
  /** The position, with the solver to move. */
  fen: string;
  /** The solution in UCI: your move, the reply, your move, and so on. */
  line: string[];
}

/** The moves of a PGN's main line, without its headers, comments, side lines and marks. */
function mainLine(pgn: string): string[] {
  let text = pgn.replace(/^\s*\[[^\]]*\]\s*$/gm, " ").replace(/\{[^}]*\}/g, " ").replace(/;[^\n]*/g, " ");
  // Side lines can sit inside side lines: take the innermost away until none is left.
  while (/\([^()]*\)/.test(text)) text = text.replace(/\([^()]*\)/g, " ");
  return text
    .split(/\s+/)
    .map((t) => t.replace(/^\d+\.+/, "").replace(/[!?]+$/, ""))
    .filter((t) => t && !/^\$\d+$/.test(t) && !/^(\*|1-0|0-1|1\/2-1\/2)$/.test(t));
}

/**
 * Chess.com's puzzle of the day (https://api.chess.com/pub/puzzle): the position and the solution,
 * shown on this app's own board with a link to its page there. Nothing is sent but the request.
 * Asked for once an hour at most, and kept, so the last one is still there without the internet.
 * Null when the switch for Chess.com's data is off, or there has never been an answer.
 */
export async function chesscomDailyPuzzle(): Promise<DailyPuzzle | null> {
  if (!(await siteDataEnabled())) return null;
  return kept<DailyPuzzle>("cc:dailyPuzzle", 3_600_000, async () => {
    const { body } = await getJson("puzzle");
    if (!body || typeof body.fen !== "string" || typeof body.pgn !== "string") return undefined;
    const start = validateFen(body.fen);
    if ("error" in start) return undefined;
    const line: string[] = [];
    let fen = start.fen;
    for (const san of mainLine(body.pgn)) {
      const uci = sanToUci(fen, san);
      const next = uci ? playUci(fen, uci) : null;
      if (!uci || !next) break;
      line.push(uci);
      fen = next;
    }
    // You move first and last: a reply left hanging at the end is not part of the puzzle.
    if (line.length % 2 === 0) line.pop();
    if (!line.length) return undefined;
    const url = typeof body.url === "string" && /^https:\/\/www\.chess\.com\//.test(body.url) ? body.url : "https://www.chess.com/daily-chess-puzzle";
    const date = /(\d{4}-\d{2}-\d{2})/.exec(url)?.[1] ?? new Date(Number(body.publish_time) * 1000 || Date.now()).toISOString().slice(0, 10);
    return { title: typeof body.title === "string" ? body.title.slice(0, 80) : "Daily puzzle", url, date, fen: start.fen, line };
  });
}

const SPEEDS: [string, string][] = [
  ["chess_blitz", "Blitz"],
  ["chess_rapid", "Rapid"],
  ["chess_bullet", "Bullet"],
  ["chess_daily", "Daily"],
];

/** Your official ratings, best ratings and records on Chess.com, per time control. */
export async function chesscomRatings(username?: string | null): Promise<{ username: string; ratings: SiteRating[] } | null> {
  const chesscom = username?.trim() || (await getAccounts()).chesscom;
  if (!chesscom || !(await siteDataEnabled())) return null;
  const user = chesscom.toLowerCase();
  const ratings = await kept<SiteRating[]>(`cc:stats:${user}`, 3_600_000, async () => {
    const { body } = await getJson(`player/${encodeURIComponent(user)}/stats`);
    if (!body) return undefined;
    const out: SiteRating[] = [];
    for (const [key, speed] of SPEEDS) {
      const s = body[key] as { last?: { rating?: number }; best?: { rating?: number; date?: number }; record?: { win?: number; loss?: number; draw?: number } } | undefined;
      if (!s?.last?.rating) continue;
      out.push({ speed, now: s.last.rating, best: s.best?.rating ?? null, bestAt: s.best?.date ? s.best.date * 1000 : null, win: s.record?.win ?? 0, draw: s.record?.draw ?? 0, loss: s.record?.loss ?? 0 });
    }
    return out;
  });
  return ratings ? { username: chesscom, ratings } : null;
}

/** Your daily (correspondence) games on Chess.com where it is your move. */
export async function chesscomToMove(): Promise<DailyToMove[]> {
  const { chesscom } = await getAccounts();
  if (!chesscom || !(await siteDataEnabled())) return [];
  const user = chesscom.toLowerCase();
  const games = await kept<DailyToMove[]>(`cc:tomove:${user}`, 10 * 60_000, async () => {
    const { body } = await getJson(`player/${encodeURIComponent(user)}/games/to-move`);
    if (!body) return undefined;
    const list = Array.isArray(body.games) ? (body.games as { url?: unknown; move_by?: unknown }[]) : [];
    return list
      .filter((g) => typeof g.url === "string" && g.url.startsWith("https://www.chess.com/"))
      .map((g) => ({ url: g.url as string, moveBy: typeof g.move_by === "number" && g.move_by > 0 ? g.move_by * 1000 : null }))
      .slice(0, 50);
  });
  return games ?? [];
}

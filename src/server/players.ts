import { chesscomPlayer } from "./chesscom";
import { fidePlayer } from "./watch";
import "server-only";
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { and, asc, eq, isNotNull, ne, sql } from "drizzle-orm";
import { db } from "@/db/client";
import { games, playerAliases, playerProfiles } from "@/db/schema";
import { type ConnectedAccount, accountGamesWhere, listConnectedAccounts } from "./accounts";
import { engine, engineStatus } from "@/server/engine";
import { fideById, matchFide } from "@/server/fide";
import { uciLineToSan } from "@/lib/chess/line";
import { START_FEN, replaySan } from "@/lib/chess/position";
import { ecoName } from "@/server/eco";
import { openingAt } from "@/server/openings/names";

/**
 * Players: pages built from the games in your reference databases, plus what
 * you add or fetch on request (FIDE record, photo, biography, other spellings).
 */

import { dataPath } from "./paths";

export const PHOTO_DIR = dataPath("photos");
const UA = "Bastion chess study app (local, single user)";
export const keyOf = (name: string) => name.trim().toLowerCase();

export type Profile = typeof playerProfiles.$inferSelect;

export async function getProfile(name: string): Promise<{ profile: Profile | null; aliases: string[]; canonical: string }> {
  const key = keyOf(name);
  // A spelling merged into another player opens that player.
  const [alias] = await db.select().from(playerAliases).where(eq(playerAliases.aliasKey, key));
  const playerKey = alias?.playerKey ?? key;
  const [profile] = await db.select().from(playerProfiles).where(eq(playerProfiles.key, playerKey));
  const aliases = (await db.select().from(playerAliases).where(eq(playerAliases.playerKey, playerKey))).map((a) => a.alias);
  return { profile: profile ?? null, aliases, canonical: profile?.name ?? (alias ? playerKey : name) };
}

async function saveProfile(name: string, change: Partial<Profile>) {
  const key = keyOf(name);
  const now = new Date();
  const [existing] = await db.select().from(playerProfiles).where(eq(playerProfiles.key, key));
  if (existing) await db.update(playerProfiles).set({ ...change, updatedAt: now }).where(eq(playerProfiles.key, key));
  else await db.insert(playerProfiles).values({ key, name, ...change, updatedAt: now });
}

export interface PlayerPage {
  found: boolean;
  name: string;
  title: string | null;
  fide: number | null;
  total: Score;
  white: Score;
  black: Score;
  peak: { rating: number; date: string } | null;
  firstYear: number | null;
  lastYear: number | null;
  byYear: (Score & { year: number })[];
  ratingHistory: { month: string; rating: number }[];
  openings: { white: Line[]; black: Line[] };
  ecos: { white: EcoScore[]; black: EcoScore[] };
  opponents: (Score & { name: string; rating: number | null })[];
  bestWins: Record<string, unknown>[];
  ms: number;
}
export interface Score {
  games: number;
  wins: number;
  draws: number;
  losses: number;
  score: number;
}
/** `name` is the opening the line belongs to: the deepest named position along its moves. */
export type Line = Score & { moves: string[]; fen: string; name?: string | null };
export type EcoScore = Score & { eco: string; name?: string | null };

/** Puts names on a page's opening lines and ECO codes. The lines' moves are SAN from the start position. */
function withNames<T extends Pick<PlayerPage, "openings" | "ecos">>(page: T): T {
  const lineName = (moves: string[]): string | null => {
    let name: string | null = null;
    try {
      for (const step of replaySan(START_FEN, moves)) name = openingAt(step.fen)?.name ?? name;
    } catch {
      // A line that doesn't replay keeps the name found so far.
    }
    return name;
  };
  for (const c of ["white", "black"] as const) {
    page.openings[c] = page.openings[c].map((l) => ({ ...l, name: lineName(l.moves) }));
    page.ecos[c] = page.ecos[c].map((e) => ({ ...e, name: ecoName(e.eco) }));
  }
  return page;
}

/** A player's page from the reference databases, with every merged spelling. */
export async function playerPage(name: string) {
  const { profile, aliases, canonical } = await getProfile(name);
  const status = await engineStatus();
  const names = [...new Set([canonical, name, ...aliases])];
  const page = status.available ? await engine<PlayerPage | { found: false }>("player", { names }, 60_000) : { found: false as const };
  return { page: "openings" in page ? withNames(page) : page, profile, aliases, engine: status };
}

const NON_PERSON_NAME = /^(?:\?+|nn|n\.n\.|unknown|anonymous|bot[\s_-]?.*|.*[\s_-]bot)$/i;

export async function listPlayers(q: Record<string, unknown>) {
  const hasSearch = typeof q.query === "string" && q.query.trim().length > 0;
  const askingBots = typeof q.title === "string" && q.title.toUpperCase() === "BOT";
  const res = await engine<{ players: Record<string, unknown>[]; more: boolean; ms: number }>("players", q);
  if (hasSearch || askingBots) return res;
  const players = res.players.filter((p) => {
    const name = typeof p.name === "string" ? p.name.trim() : "";
    const title = typeof p.title === "string" ? p.title.trim().toUpperCase() : "";
    if (!name || NON_PERSON_NAME.test(name)) return false;
    if (title === "BOT") return false;
    return true;
  });
  return { ...res, players };
}

export function headToHead(a: string[], b: string[]) {
  return engine<{ score: Score; games: Record<string, unknown>[] }>("h2h", { a, b });
}

export async function addAlias(player: string, alias: string) {
  if (keyOf(alias) === keyOf(player)) return;
  await db
    .insert(playerAliases)
    .values({ aliasKey: keyOf(alias), alias: alias.trim(), playerKey: keyOf(player) })
    .onConflictDoUpdate({ target: playerAliases.aliasKey, set: { playerKey: keyOf(player), alias: alias.trim() } });
}

export async function removeAlias(alias: string) {
  await db.delete(playerAliases).where(eq(playerAliases.aliasKey, keyOf(alias)));
}

/** Sets (or clears) the FIDE record for a player and copies its ratings, title, federation and birth year. */
export async function linkFide(name: string, fideId: number | null, how: Profile["fideMatch"] = "manual") {
  if (fideId === null) {
    await saveProfile(name, { fideId: null, fideMatch: null, federation: null, birthYear: null, ratingStandard: null, ratingRapid: null, ratingBlitz: null });
    return;
  }
  const f = await fideById(fideId);
  await saveProfile(name, {
    fideId,
    fideMatch: how,
    federation: f?.fed ?? null,
    birthYear: f?.birth ?? null,
    title: f?.title ?? null,
    ratingStandard: f?.standard ?? null,
    ratingRapid: f?.rapid ?? null,
    ratingBlitz: f?.blitz ?? null,
  });
}

async function getJson<T>(url: string): Promise<T | null> {
  try {
    const r = await fetch(url, { headers: { "user-agent": UA, accept: "application/json" }, signal: AbortSignal.timeout(15_000) });
    return r.ok ? ((await r.json()) as T) : null;
  } catch {
    return null;
  }
}

const strip = (html: string) =>
  html
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();

/** "Carlsen, Magnus" -> "Magnus Carlsen", for searching Wikidata by name. */
const natural = (name: string) => {
  const [surname, first] = name.split(",").map((s) => s.trim());
  return first ? `${first} ${surname}` : name;
};

type WdEntity = { claims?: Record<string, { mainsnak?: { datavalue?: { value?: unknown } } }[]>; sitelinks?: Record<string, { title: string }> };

async function wikidataItem(fideId: number | null, name: string): Promise<string | null> {
  if (fideId) {
    const q = `SELECT ?item WHERE { ?item wdt:P1440 "${fideId}". } LIMIT 1`;
    const r = await getJson<{ results: { bindings: { item: { value: string } }[] } }>(`https://query.wikidata.org/sparql?format=json&query=${encodeURIComponent(q)}`);
    const item = r?.results.bindings[0]?.item.value.split("/").pop();
    if (item) return item;
  }
  // No FIDE id: search by name and keep the first result that is a chess player (has a FIDE id, or occupation chess player).
  const s = await getJson<{ search: { id: string }[] }>(`https://www.wikidata.org/w/api.php?action=wbsearchentities&format=json&language=en&type=item&limit=5&search=${encodeURIComponent(natural(name))}`);
  for (const hit of s?.search ?? []) {
    const e = await getJson<{ entities: Record<string, WdEntity> }>(`https://www.wikidata.org/w/api.php?action=wbgetentities&format=json&props=claims&ids=${hit.id}`);
    const claims = e?.entities[hit.id]?.claims ?? {};
    const chess = !!claims.P1440 || (claims.P106 ?? []).some((c) => (c.mainsnak?.datavalue?.value as { id?: string })?.id === "Q10873124");
    if (chess) return hit.id;
  }
  return null;
}

/**
 * On request: match the player to FIDE's list (if downloaded) and look up a
 * photo and short biography on Wikidata, Wikimedia Commons and Wikipedia. The
 * photo is saved under data/photos with its photographer and licence.
 */
export async function lookUp(name: string, hints: { fide: number | null; peak: number | null }) {
  const { profile, canonical } = await getProfile(name);
  let fideId = profile?.fideId ?? hints.fide ?? null;
  if (!profile?.fideId) {
    if (hints.fide) await linkFide(canonical, hints.fide, "header");
    else {
      const m = await matchFide(canonical, hints.peak);
      if (m) {
        fideId = m.player.id;
        await linkFide(canonical, m.player.id, m.match);
      }
    }
  }
  const item = await wikidataItem(fideId, canonical);
  const change: Partial<Profile> = { lookedUpAt: new Date(), wikidata: item };
  if (item) {
    const e = await getJson<{ entities: Record<string, WdEntity> }>(`https://www.wikidata.org/w/api.php?action=wbgetentities&format=json&props=claims|sitelinks&sitefilter=enwiki&ids=${item}`);
    const ent = e?.entities[item];
    // Wikidata also knows the FIDE id and birth date of most well-known players.
    const wdFide = Number(ent?.claims?.P1440?.[0]?.mainsnak?.datavalue?.value);
    if (!fideId && wdFide) {
      fideId = wdFide;
      change.fideId = wdFide;
      change.fideMatch = "likely";
      const f = await fideById(wdFide);
      if (f) Object.assign(change, { federation: f.fed, birthYear: f.birth, title: f.title, ratingStandard: f.standard, ratingRapid: f.rapid, ratingBlitz: f.blitz });
    }
    const born = (ent?.claims?.P569?.[0]?.mainsnak?.datavalue?.value as { time?: string } | undefined)?.time;
    if (born && !profile?.birthYear && !change.birthYear) change.birthYear = Number(born.slice(1, 5)) || null;
    const own = (profile?.photo ?? "").startsWith("own-");
    // One order of pictures for every page: the player's Chess.com profile (Wikidata knows the account of most
    // well-known players), then Wikimedia Commons, then FIDE's photograph as Lichess has it. Your own picture always wins.
    const account = ent?.claims?.P3654?.[0]?.mainsnak?.datavalue?.value;
    if (!own && typeof account === "string") {
      const cc = await chesscomPlayer(account).catch(() => null);
      const file = cc?.avatar ? await keepPicture(canonical, "cc", cc.avatar) : null;
      if (file) {
        change.photo = file;
        change.photoCredit = "Chess.com profile";
        change.photoLicense = null;
        change.photoSource = `https://www.chess.com/member/${encodeURIComponent(account)}`;
      }
    }
    const image = ent?.claims?.P18?.[0]?.mainsnak?.datavalue?.value as string | undefined;
    if (image && !own && !change.photo) {
      const info = await getJson<{ query: { pages: Record<string, { imageinfo?: { thumburl?: string; descriptionurl?: string; extmetadata?: Record<string, { value: string }> }[] }> } }>(
        `https://commons.wikimedia.org/w/api.php?action=query&format=json&prop=imageinfo&iiprop=url|extmetadata&iiurlwidth=480&titles=${encodeURIComponent(`File:${image}`)}`,
      );
      const ii = Object.values(info?.query.pages ?? {})[0]?.imageinfo?.[0];
      if (ii?.thumburl) {
        try {
          const img = await fetch(ii.thumburl, { headers: { "user-agent": UA }, signal: AbortSignal.timeout(20_000) });
          if (img.ok) {
            const type = img.headers.get("content-type") ?? "";
            const ext = type.includes("png") ? "png" : type.includes("webp") ? "webp" : "jpg";
            const file = `wd-${createHash("sha1").update(keyOf(canonical)).digest("hex").slice(0, 16)}.${ext}`;
            mkdirSync(PHOTO_DIR, { recursive: true });
            writeFileSync(path.join(PHOTO_DIR, file), Buffer.from(await img.arrayBuffer()));
            const meta = ii.extmetadata ?? {};
            change.photo = file;
            change.photoCredit = strip(meta.Artist?.value ?? "") || "Wikimedia Commons";
            change.photoLicense = strip(meta.LicenseShortName?.value ?? "") || null;
            change.photoSource = ii.descriptionurl ?? null;
          }
        } catch {
          // No photo this time; the rest of the page stands.
        }
      }
    }
    const title = ent?.sitelinks?.enwiki?.title;
    if (title) {
      const sum = await getJson<{ extract?: string; content_urls?: { desktop?: { page?: string } } }>(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title)}`);
      if (sum?.extract) {
        change.bio = sum.extract;
        change.bioSource = sum.content_urls?.desktop?.page ?? `https://en.wikipedia.org/wiki/${encodeURIComponent(title)}`;
      }
    }
  }
  // Still no picture: FIDE's photograph of the player, where Lichess has one.
  if (!change.photo && !profile?.photo) {
    const f = await fidePlayer(canonical).catch(() => null);
    const file = f?.photo ? await keepPicture(canonical, "fide", f.photo) : null;
    if (file) {
      change.photo = file;
      change.photoCredit = f?.photoCredit ?? "FIDE, by way of Lichess";
      change.photoLicense = null;
      change.photoSource = f?.id ? `https://lichess.org/fide/${f.id}` : null;
    }
  }
  await saveProfile(canonical, change);
  return (await getProfile(canonical)).profile;
}

/** Saves a picture from one of the known picture hosts under data/photos; answers with its file name, or null. */
async function keepPicture(name: string, kind: "cc" | "fide", url: string): Promise<string | null> {
  if (!/^https:\/\/(images\.chesscomfiles\.com|image\.lichess\.org)\//.test(url)) return null;
  const base = `${kind}-${createHash("sha1").update(keyOf(name)).digest("hex").slice(0, 16)}`;
  try {
    const img = await fetch(url, { headers: { "user-agent": UA }, signal: AbortSignal.timeout(20_000) });
    if (!img.ok) return null;
    const type = img.headers.get("content-type") ?? "";
    if (!type.startsWith("image/")) return null;
    const file = `${base}.${type.includes("png") ? "png" : type.includes("webp") ? "webp" : "jpg"}`;
    mkdirSync(PHOTO_DIR, { recursive: true });
    writeFileSync(path.join(PHOTO_DIR, file), Buffer.from(await img.arrayBuffer()));
    return file;
  } catch {
    return null;
  }
}

/**
 * A player's face for a board's player bar, from the same place on every screen: the picture their
 * player page has (yours, Chess.com's, Wikimedia's), else FIDE's photograph as Lichess has it. With
 * their title and federation from FIDE's list.
 */
export async function playerFace(name: string): Promise<{ title: string | null; fed: string | null; photo: string | null; photoCredit: string | null } | null> {
  const [{ profile }, f] = await Promise.all([getProfile(name).catch(() => ({ profile: null })), fidePlayer(name).catch(() => null)]);
  if (!profile && !f) return null;
  const stored = profile?.photo ? `/api/players/photo?file=${encodeURIComponent(profile.photo)}` : null;
  return { title: profile?.title ?? f?.title ?? null, fed: profile?.federation ?? f?.fed ?? null, photo: stored ?? f?.photo ?? null, photoCredit: stored ? (profile?.photoCredit ?? null) : (f?.photoCredit ?? null) };
}

/** Your own photo for a player, saved under data/photos. */
export async function savePhoto(name: string, bytes: Buffer, type: string) {
  const ext = type.includes("png") ? "png" : type.includes("webp") ? "webp" : "jpg";
  const file = `own-${createHash("sha1").update(keyOf(name)).digest("hex").slice(0, 16)}-${Date.now().toString(36)}.${ext}`;
  mkdirSync(PHOTO_DIR, { recursive: true });
  writeFileSync(path.join(PHOTO_DIR, file), bytes);
  await saveProfile((await getProfile(name)).canonical, { photo: file, photoCredit: "Added by you", photoLicense: null, photoSource: null });
}

/** Your own page, in the same shape as anyone else's, from the games you've imported. */
export async function myPage(account?: ConnectedAccount | null): Promise<PlayerPage> {
  const notKept = sql<number>`not (coalesce(${games.sourceId}, '') like 'broadcast:%' or coalesce(${games.sourceId}, '') like 'ref:%')`;
  const rows = await db
    .select()
    .from(games)
    .where(and(isNotNull(games.playerColor), ne(games.source, "practice"), notKept, accountGamesWhere(account)))
    .orderBy(asc(games.playedAt));

  // If viewing all accounts combined when multiple accounts exist, keep rating history & peak isolated
  // to the Primary account so a new alt's provisional games never spike the peak.
  let ratingOwner = account ?? null;
  if (!ratingOwner) {
    const connected = await listConnectedAccounts().catch(() => []);
    if (connected.length > 1) ratingOwner = connected.find((a) => a.role === "primary") ?? connected[0];
  }
  const ratingMatches = (g: (typeof rows)[number]) => {
    if (!ratingOwner) return true;
    if (g.source !== ratingOwner.site) return false;
    const me = g.playerColor === "white" ? g.white : g.black;
    return me.toLowerCase() === ratingOwner.username.toLowerCase();
  };

  const score = (): Score => ({ games: 0, wins: 0, draws: 0, losses: 0, score: 0 });
  const add = (s: Score, r: number) => {
    s.games++;
    if (r === 1) s.wins++;
    else if (r === 0.5) s.draws++;
    else if (r === 0) s.losses++;
  };
  const finish = <T extends Score>(s: T): T => {
    const d = s.wins + s.draws + s.losses;
    s.score = d ? Math.round(((s.wins + s.draws / 2) / d) * 1000) / 10 : 0;
    return s;
  };
  const total = score();
  const side = { white: score(), black: score() };
  const years = new Map<number, Score>();
  const months = new Map<string, { sum: number; n: number }>();
  const lines = { white: new Map<string, Line>(), black: new Map<string, Line>() };
  const ecos = { white: new Map<string, Score>(), black: new Map<string, Score>() };
  const opp = new Map<string, Score & { name: string; rating: number | null }>();
  const ratedTimeline: { rating: number; date: string }[] = [];
  const wins: { rating: number; row: Record<string, unknown> }[] = [];
  for (const g of rows) {
    if (!g.playerColor) continue;
    const c = g.playerColor;
    const r = g.result === "1/2-1/2" ? 0.5 : (g.result === "1-0") === (c === "white") ? 1 : g.result === "*" ? -1 : 0;
    add(total, r);
    add(side[c], r);
    const mine = c === "white" ? g.whiteRating : g.blackRating;
    const theirs = c === "white" ? g.blackRating : g.whiteRating;
    if (g.playedAt) {
      const y = g.playedAt.getFullYear();
      if (!years.has(y)) years.set(y, score());
      add(years.get(y)!, r);
      if (mine && ratingMatches(g)) {
        // Your own games are few and recent: by day rather than by month.
        const m = g.playedAt.toISOString().slice(0, 10);
        const e = months.get(m) ?? { sum: 0, n: 0 };
        e.sum += mine;
        e.n++;
        months.set(m, e);
        ratedTimeline.push({ rating: mine, date: m.replace(/-/g, ".") });
      }
    }
    if (g.eco) {
      if (!ecos[c].has(g.eco)) ecos[c].set(g.eco, score());
      add(ecos[c].get(g.eco)!, r);
    }
    if (g.moves.length >= 6 && g.startFen.startsWith("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR")) {
      const key = g.moves.slice(0, 6).join(" ");
      const l = lines[c].get(key) ?? { ...score(), moves: g.moves.slice(0, 6), fen: "" };
      add(l, r);
      lines[c].set(key, l);
    }
    const oppName = c === "white" ? g.black : g.white;
    const o = opp.get(oppName.toLowerCase()) ?? { ...score(), name: oppName, rating: null };
    add(o, r);
    o.rating = Math.max(o.rating ?? 0, theirs ?? 0) || null;
    opp.set(oppName.toLowerCase(), o);
    if (r === 1) wins.push({ rating: theirs ?? 0, row: { id: g.id, white: g.white, black: g.black, whiteElo: g.whiteRating, blackElo: g.blackRating, result: g.result, date: g.playedAt?.toISOString().slice(0, 10).replace(/-/g, ".") ?? "", event: g.timeControl ?? "", eco: g.eco, plies: g.moves.length, own: true } });
  }
  const settled = ratedTimeline.length > 60 ? ratedTimeline.slice(30) : ratedTimeline;
  const peak = settled.reduce<{ rating: number; date: string } | null>((best, x) => (!best || x.rating > best.rating ? x : best), null);
  // The opening lines' moves come from your games as UCI; they're turned into SAN and a position below.
  const top = <T extends Score>(m: Map<string, T>, n = 12) => [...m.values()].sort((a, b) => b.games - a.games).slice(0, n).map(finish);
  return withNames({
    found: rows.length > 0,
    name: account ? account.username : "You",
    title: null,
    fide: null,
    total: finish(total),
    white: finish(side.white),
    black: finish(side.black),
    peak,
    firstYear: years.size ? Math.min(...years.keys()) : null,
    lastYear: years.size ? Math.max(...years.keys()) : null,
    byYear: [...years.entries()].sort((a, b) => a[0] - b[0]).map(([year, s]) => ({ ...finish(s), year })),
    ratingHistory: [...months.entries()].sort().map(([month, e]) => ({ month, rating: Math.round(e.sum / e.n) })),
    openings: {
      white: top(lines.white).map((l) => ({ ...l, ...uciLineToSan(l.moves) })),
      black: top(lines.black).map((l) => ({ ...l, ...uciLineToSan(l.moves) })),
    },
    ecos: { white: [...ecos.white.entries()].map(([eco, s]) => ({ ...finish(s), eco })).sort((a, b) => b.games - a.games).slice(0, 12), black: [...ecos.black.entries()].map(([eco, s]) => ({ ...finish(s), eco })).sort((a, b) => b.games - a.games).slice(0, 12) },
    opponents: top(opp, 15),
    bestWins: wins.sort((a, b) => b.rating - a.rating).slice(0, 10).map((w) => w.row),
    ms: 0,
  });
}

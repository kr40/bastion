import "server-only";
import { and, eq, inArray, or, sql } from "drizzle-orm";
import { db } from "@/db/client";
import { games, reviewLog, settings, srsCards } from "@/db/schema";
import { getAccounts, setAccounts } from "./games";
import { politeFetch } from "./import/http";
import { ImportError, USERNAME } from "./import/types";

export type AccountSite = "chesscom" | "lichess";

export const MAX_ACCOUNTS_PER_SITE = 2;

export interface AccountMismatch {
  detectedAt: number;
  actualPlayerId: string;
  message: string;
}

export interface ConnectedAccount {
  id: string;
  site: AccountSite;
  username: string;
  /** Immutable upstream player id (Chess.com player_id, Lichess id) to detect account swaps/renames. */
  sitePlayerId?: string | null;
  role: "primary" | "secondary";
  addedAt: number;
  mismatch?: AccountMismatch | null;
}

export interface AccountPreview {
  site: AccountSite;
  username: string;
  name: string | null;
  avatar: string | null;
  joinedYear: number | null;
  sitePlayerId: string | null;
  ratings: { speed: string; rating: number; games: number }[];
  totalGames: number;
}

const KEY = "connectedAccounts";
const KEPT = sql<number>`(coalesce(${games.sourceId}, '') like 'broadcast:%' or coalesce(${games.sourceId}, '') like 'ref:%')`;

export interface AccountFilter {
  /** "all" or a connected account id like "chesscom:k4rt1k". */
  param: string;
  /** Null when viewing all accounts combined (or when 0–1 accounts are connected). */
  account: ConnectedAccount | null;
  /** All connected accounts for rendering the account dropdown. */
  accounts: ConnectedAccount[];
}

/**
 * Resolves an `?account=` URL parameter into an active account filter.
 * When 2+ accounts are connected and no parameter is passed, defaults to the Primary
 * account so a secondary/alt account never distorts ratings, peaks, or insights.
 */
export async function resolveAccountFilter(raw?: string | null): Promise<AccountFilter> {
  const accounts = await listConnectedAccounts();
  const v = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  if (v === "all") return { param: "all", account: null, accounts };
  if (v) {
    const match = accounts.find((a) => a.id === v || a.username.toLowerCase() === v);
    if (match) return { param: match.id, account: match, accounts };
  }
  if (accounts.length > 1) {
    const primary = accounts.find((a) => a.role === "primary") ?? accounts[0];
    return { param: primary.id, account: primary, accounts };
  }
  return { param: "all", account: null, accounts };
}

/** SQL `where` predicate restricting `games` rows to a single connected account. */
export function accountGamesWhere(account: ConnectedAccount | null | undefined) {
  if (!account) return undefined;
  const low = account.username.toLowerCase();
  return and(
    eq(games.source, account.site),
    sql`not ${KEPT}`,
    or(
      and(eq(games.playerColor, "white"), sql`lower(${games.white}) = ${low}`),
      and(eq(games.playerColor, "black"), sql`lower(${games.black}) = ${low}`),
    ),
  );
}

const makeId = (site: AccountSite, username: string) => `${site}:${username.toLowerCase()}`;

function normalizeList(raw: unknown): ConnectedAccount[] {
  if (!Array.isArray(raw)) return [];
  const out: ConnectedAccount[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const r = item as Partial<ConnectedAccount>;
    if (r.site !== "chesscom" && r.site !== "lichess") continue;
    if (typeof r.username !== "string" || !USERNAME.test(r.username.trim())) continue;
    const username = r.username.trim();
    const id = makeId(r.site, username);
    if (seen.has(id)) continue;
    seen.add(id);
    out.push({
      id,
      site: r.site,
      username,
      sitePlayerId: typeof r.sitePlayerId === "string" && r.sitePlayerId ? r.sitePlayerId : null,
      role: r.role === "primary" ? "primary" : "secondary",
      addedAt: typeof r.addedAt === "number" ? r.addedAt : Date.now(),
      mismatch: r.mismatch && typeof r.mismatch.message === "string" ? r.mismatch : null,
    });
  }
  // Ensure exactly one primary account when at least one account exists.
  if (out.length > 0 && !out.some((a) => a.role === "primary")) {
    out[0].role = "primary";
  }
  return out;
}

/**
 * Returns all connected accounts (up to 2 per site).
 * Lazily hydrates from the legacy `accounts` setting if `connectedAccounts` hasn't been written yet.
 */
export async function listConnectedAccounts(): Promise<ConnectedAccount[]> {
  const row = await db.query.settings.findFirst({ where: eq(settings.key, KEY) });
  if (row) return normalizeList(row.value);
  const legacy = await getAccounts();
  const seeded: ConnectedAccount[] = [];
  if (legacy.chesscom) {
    seeded.push({ id: makeId("chesscom", legacy.chesscom), site: "chesscom", username: legacy.chesscom, sitePlayerId: null, role: "primary", addedAt: Date.now(), mismatch: null });
  }
  if (legacy.lichess) {
    seeded.push({
      id: makeId("lichess", legacy.lichess),
      site: "lichess",
      username: legacy.lichess,
      sitePlayerId: null,
      role: seeded.length === 0 ? "primary" : "secondary",
      addedAt: Date.now(),
      mismatch: null,
    });
  }
  return seeded;
}

/** Persists connected accounts and keeps the legacy `accounts` setting synced to the primary per site. */
export async function saveConnectedAccounts(list: ConnectedAccount[]): Promise<ConnectedAccount[]> {
  const clean = normalizeList(list);
  const row = { key: KEY, value: clean, updatedAt: new Date() };
  await db.insert(settings).values(row).onConflictDoUpdate({ target: settings.key, set: row });

  const pickSite = (site: AccountSite) =>
    clean.find((a) => a.site === site && a.role === "primary")?.username ??
    clean.find((a) => a.site === site)?.username;
  await setAccounts({
    chesscom: pickSite("chesscom"),
    lichess: pickSite("lichess"),
  });
  return clean;
}

async function fetchWithTimeout(url: string, accept: string, siteName: string): Promise<Response> {
  return Promise.race([
    politeFetch(url, accept, siteName),
    new Promise<never>((_, reject) => setTimeout(() => reject(new ImportError(`${siteName} didn't answer in time.`, 504)), 8000)),
  ]);
}

/**
 * Fetches a public account preview (avatar, joined year, ratings, immutable player id)
 * so users can verify they typed the right username before importing any games.
 */
export async function lookupAccountProfile(site: AccountSite, rawUsername: string): Promise<AccountPreview> {
  const username = rawUsername.trim();
  if (!USERNAME.test(username)) {
    throw new ImportError("Enter a valid username (letters, numbers, - and _ only).", 400);
  }
  if (site === "chesscom") {
    const user = username.toLowerCase();
    const res = await fetchWithTimeout(`https://api.chess.com/pub/player/${encodeURIComponent(user)}`, "application/json", "Chess.com");
    if (res.status === 404 || res.status === 410) throw new ImportError(`Chess.com has no player called "${username}".`, 404);
    if (!res.ok) throw new ImportError(`Chess.com answered with an error (${res.status}).`, 502);
    const body = (await res.json()) as Record<string, unknown>;
    const statsRes = await fetchWithTimeout(`https://api.chess.com/pub/player/${encodeURIComponent(user)}/stats`, "application/json", "Chess.com").catch(() => null);
    const stats = statsRes?.ok ? ((await statsRes.json()) as Record<string, unknown>) : null;
    const ratings: AccountPreview["ratings"] = [];
    let totalGames = 0;
    for (const [k, speed] of [
      ["chess_rapid", "Rapid"],
      ["chess_blitz", "Blitz"],
      ["chess_bullet", "Bullet"],
      ["chess_daily", "Daily"],
    ] as const) {
      const s = stats?.[k] as { last?: { rating?: number }; record?: { win?: number; loss?: number; draw?: number } } | undefined;
      const g = (s?.record?.win ?? 0) + (s?.record?.loss ?? 0) + (s?.record?.draw ?? 0);
      totalGames += g;
      if (typeof s?.last?.rating === "number") ratings.push({ speed, rating: s.last.rating, games: g });
    }
    const avatar = typeof body.avatar === "string" && /^https:\/\/images\.chesscomfiles\.com\//.test(body.avatar) ? body.avatar : null;
    const joined = typeof body.joined === "number" ? new Date(body.joined * 1000).getUTCFullYear() : null;
    const playerId = typeof body.player_id === "number" || typeof body.player_id === "string" ? String(body.player_id) : null;
    const canonicalName = typeof body.url === "string" ? body.url.split("/").pop() ?? username : typeof body.username === "string" ? body.username : username;
    return {
      site: "chesscom",
      username: canonicalName,
      name: typeof body.name === "string" ? body.name.slice(0, 60) : null,
      avatar,
      joinedYear: joined,
      sitePlayerId: playerId,
      ratings,
      totalGames,
    };
  }

  // Lichess public profile
  const res = await fetchWithTimeout(`https://lichess.org/api/user/${encodeURIComponent(username)}`, "application/json", "Lichess");
  if (res.status === 404) throw new ImportError(`Lichess has no player called "${username}".`, 404);
  if (!res.ok) throw new ImportError(`Lichess answered with an error (${res.status}).`, 502);
  const body = (await res.json()) as Record<string, unknown>;
  const perfs = (body.perfs ?? {}) as Record<string, { rating?: number; games?: number }>;
  const ratings: AccountPreview["ratings"] = [];
  for (const [k, speed] of [
    ["rapid", "Rapid"],
    ["blitz", "Blitz"],
    ["bullet", "Bullet"],
    ["classical", "Classical"],
  ] as const) {
    const p = perfs[k];
    if (typeof p?.rating === "number" && (p.games ?? 0) > 0) {
      ratings.push({ speed, rating: p.rating, games: p.games ?? 0 });
    }
  }
  const count = (body.count as { all?: number } | undefined)?.all ?? ratings.reduce((s, r) => s + r.games, 0);
  const joined = typeof body.createdAt === "number" ? new Date(body.createdAt).getUTCFullYear() : null;
  const profile = (body.profile as { realName?: string } | undefined) ?? {};
  return {
    site: "lichess",
    username: typeof body.username === "string" ? body.username : username,
    name: typeof profile.realName === "string" ? profile.realName.slice(0, 60) : null,
    avatar: null,
    joinedYear: joined,
    sitePlayerId: typeof body.id === "string" ? body.id : username.toLowerCase(),
    ratings,
    totalGames: count,
  };
}

/**
 * Verifies a Chess.com account's immutable `player_id` before syncing so a username rename or swap
 * can never silently pull another account's games into your history.
 */
export async function verifyAccountIdentity(account: ConnectedAccount): Promise<{ ok: true; account: ConnectedAccount } | { ok: false; message: string }> {
  if (account.site !== "chesscom") return { ok: true, account };
  try {
    const preview = await lookupAccountProfile("chesscom", account.username);
    if (!preview.sitePlayerId) return { ok: true, account };
    if (!account.sitePlayerId) {
      const list = await listConnectedAccounts();
      const updated = list.map((a) => (a.id === account.id ? { ...a, sitePlayerId: preview.sitePlayerId, mismatch: null } : a));
      await saveConnectedAccounts(updated);
      return { ok: true, account: { ...account, sitePlayerId: preview.sitePlayerId, mismatch: null } };
    }
    if (account.sitePlayerId !== preview.sitePlayerId) {
      const message = `"${account.username}" now points to a different Chess.com account (renamed or swapped). Sync paused for this account — update or confirm it in Settings.`;
      const list = await listConnectedAccounts();
      const updated = list.map((a) =>
        a.id === account.id
          ? { ...a, mismatch: { detectedAt: Date.now(), actualPlayerId: preview.sitePlayerId!, message } }
          : a,
      );
      await saveConnectedAccounts(updated);
      return { ok: false, message };
    }
    if (account.mismatch) {
      const list = await listConnectedAccounts();
      const updated = list.map((a) => (a.id === account.id ? { ...a, mismatch: null } : a));
      await saveConnectedAccounts(updated);
    }
    return { ok: true, account: { ...account, mismatch: null } };
  } catch {
    // Transient network error: don't flag a false mismatch; let sync handle network errors normally.
    return { ok: true, account };
  }
}

/** Counts non-kept games belonging to each connected account. */
export async function accountGameCounts(accounts?: ConnectedAccount[]): Promise<Record<string, number>> {
  const list = accounts ?? (await listConnectedAccounts());
  const out: Record<string, number> = {};
  for (const a of list) {
    const low = a.username.toLowerCase();
    const [r] = await db
      .select({ n: sql<number>`count(*)` })
      .from(games)
      .where(
        and(
          eq(games.source, a.site),
          sql`not ${KEPT}`,
          or(
            and(eq(games.playerColor, "white"), sql`lower(${games.white}) = ${low}`),
            and(eq(games.playerColor, "black"), sql`lower(${games.black}) = ${low}`),
          ),
        ),
      );
    out[a.id] = r?.n ?? 0;
  }
  return out;
}

async function clearAccountSiteCaches(site: AccountSite, username: string) {
  if (site !== "chesscom") return;
  const u = username.toLowerCase();
  await db.delete(settings).where(inArray(settings.key, [`cc:stats:${u}`, `cc:player:${u}`, `cc:tomove:${u}`]));
}

/** Purges all games (and their SRS mistake cards & review logs) belonging to a specific account. */
export async function purgeAccountGames(site: AccountSite, username: string): Promise<{ deletedGames: number; deletedCards: number }> {
  const low = username.toLowerCase();
  const rows = await db
    .select({ id: games.id })
    .from(games)
    .where(
      and(
        eq(games.source, site),
        sql`not ${KEPT}`,
        or(
          and(eq(games.playerColor, "white"), sql`lower(${games.white}) = ${low}`),
          and(eq(games.playerColor, "black"), sql`lower(${games.black}) = ${low}`),
        ),
      ),
    );
  const ids = rows.map((r) => r.id);
  if (ids.length === 0) {
    await clearAccountSiteCaches(site, username);
    return { deletedGames: 0, deletedCards: 0 };
  }

  let deletedCards = 0;
  // Process in safe chunks of 200 to stay well within SQLite parameter limits.
  for (let i = 0; i < ids.length; i += 200) {
    const chunk = ids.slice(i, i + 200);
    const cardLike = or(...chunk.map((id) => sql`${srsCards.source} like ${`game:${id}:%`}`));
    const matchingCards = await db.select({ id: srsCards.id }).from(srsCards).where(cardLike);
    if (matchingCards.length > 0) {
      const cardIds = matchingCards.map((c) => c.id);
      await db.delete(reviewLog).where(inArray(reviewLog.cardId, cardIds));
      const del = await db.delete(srsCards).where(inArray(srsCards.id, cardIds));
      deletedCards += del.rowsAffected;
    }
    await db.delete(games).where(inArray(games.id, chunk));
  }
  await clearAccountSiteCaches(site, username);
  return { deletedGames: ids.length, deletedCards };
}

/** Adds or updates a connected account (supporting up to 2 per site). */
export async function upsertConnectedAccount(opts: {
  site: AccountSite;
  username: string;
  sitePlayerId?: string | null;
  role?: "primary" | "secondary";
  replaceId?: string;
  purgeOldGames?: boolean;
}): Promise<{ accounts: ConnectedAccount[]; account: ConnectedAccount; purged?: { deletedGames: number; deletedCards: number } }> {
  const username = opts.username.trim();
  if (!USERNAME.test(username)) throw new ImportError("Enter a valid username (letters, numbers, - and _ only).", 400);
  let list = await listConnectedAccounts();
  let purged: { deletedGames: number; deletedCards: number } | undefined;

  if (opts.replaceId) {
    const target = list.find((a) => a.id === opts.replaceId);
    if (target) {
      if (opts.purgeOldGames) purged = await purgeAccountGames(target.site, target.username);
      else await clearAccountSiteCaches(target.site, target.username);
      list = list.filter((a) => a.id !== target.id);
    }
  }

  const id = makeId(opts.site, username);
  const existing = list.find((a) => a.id === id);
  if (existing) {
    const updatedAcc: ConnectedAccount = {
      ...existing,
      username,
      sitePlayerId: opts.sitePlayerId ?? existing.sitePlayerId ?? null,
      role: opts.role ?? existing.role,
      mismatch: null,
    };
    const next = list.map((a) =>
      a.id === id ? updatedAcc : updatedAcc.role === "primary" ? { ...a, role: "secondary" as const } : a,
    );
    const saved = await saveConnectedAccounts(next);
    return { accounts: saved, account: saved.find((a) => a.id === id)!, purged };
  }

  const sameSiteCount = list.filter((a) => a.site === opts.site).length;
  if (sameSiteCount >= MAX_ACCOUNTS_PER_SITE) {
    throw new ImportError(`You can connect up to ${MAX_ACCOUNTS_PER_SITE} ${opts.site === "chesscom" ? "Chess.com" : "Lichess"} accounts. Remove or replace one first.`, 400);
  }

  const role: "primary" | "secondary" = opts.role ?? (list.length === 0 ? "primary" : "secondary");
  const created: ConnectedAccount = {
    id,
    site: opts.site,
    username,
    sitePlayerId: opts.sitePlayerId ?? null,
    role,
    addedAt: Date.now(),
    mismatch: null,
  };
  const next = role === "primary" ? [...list.map((a) => ({ ...a, role: "secondary" as const })), created] : [...list, created];
  const saved = await saveConnectedAccounts(next);
  return { accounts: saved, account: saved.find((a) => a.id === id)!, purged };
}

export async function setPrimaryAccount(id: string): Promise<ConnectedAccount[]> {
  const list = await listConnectedAccounts();
  if (!list.some((a) => a.id === id)) throw new ImportError("Account not found.", 404);
  const next = list.map((a) => ({ ...a, role: (a.id === id ? "primary" : "secondary") as "primary" | "secondary" }));
  return saveConnectedAccounts(next);
}

export async function removeConnectedAccount(id: string, purgeGames: boolean): Promise<{ accounts: ConnectedAccount[]; purged: { deletedGames: number; deletedCards: number } }> {
  const list = await listConnectedAccounts();
  const target = list.find((a) => a.id === id);
  if (!target) throw new ImportError("Account not found.", 404);
  const purged = purgeGames ? await purgeAccountGames(target.site, target.username) : { deletedGames: 0, deletedCards: 0 };
  if (!purgeGames) await clearAccountSiteCaches(target.site, target.username);
  const remaining = list.filter((a) => a.id !== id);
  const saved = await saveConnectedAccounts(remaining);
  return { accounts: saved, purged };
}

/** Renames a connected account after an upstream username rename, migrating stored games and SRS notes cleanly. */
export async function renameConnectedAccount(id: string, rawNewUsername: string): Promise<{ accounts: ConnectedAccount[]; updatedGames: number }> {
  const newUsername = rawNewUsername.trim();
  if (!USERNAME.test(newUsername)) throw new ImportError("Enter a valid username (letters, numbers, - and _ only).", 400);
  const list = await listConnectedAccounts();
  const target = list.find((a) => a.id === id);
  if (!target) throw new ImportError("Account not found.", 404);

  const preview = await lookupAccountProfile(target.site, newUsername);
  const oldLow = target.username.toLowerCase();
  const canonical = preview.username;

  const wRes = await db
    .update(games)
    .set({
      white: canonical,
      pgn: sql`replace(${games.pgn}, ${`[White "${target.username}"]`}, ${`[White "${canonical}"]`})`,
    })
    .where(and(eq(games.source, target.site), sql`not ${KEPT}`, sql`lower(${games.white}) = ${oldLow}`));
  const bRes = await db
    .update(games)
    .set({
      black: canonical,
      pgn: sql`replace(${games.pgn}, ${`[Black "${target.username}"]`}, ${`[Black "${canonical}"]`})`,
    })
    .where(and(eq(games.source, target.site), sql`not ${KEPT}`, sql`lower(${games.black}) = ${oldLow}`));

  await db
    .update(srsCards)
    .set({ note: sql`replace(${srsCards.note}, ${target.username}, ${canonical})` })
    .where(sql`${srsCards.note} like ${`%${target.username}%`}`);

  await clearAccountSiteCaches(target.site, target.username);
  const newId = makeId(target.site, canonical);
  const next = list
    .filter((a) => a.id !== newId || a.id === target.id)
    .map((a) =>
      a.id === target.id
        ? { ...a, id: newId, username: canonical, sitePlayerId: preview.sitePlayerId ?? a.sitePlayerId ?? null, mismatch: null }
        : a,
    );
  const saved = await saveConnectedAccounts(next);
  return { accounts: saved, updatedGames: wRes.rowsAffected + bRes.rowsAffected };
}

/** Confirms an intentional account swap when a username now belongs to a different upstream player_id. */
export async function confirmAccountSwap(id: string): Promise<ConnectedAccount[]> {
  const list = await listConnectedAccounts();
  const target = list.find((a) => a.id === id);
  if (!target) throw new ImportError("Account not found.", 404);
  const preview = await lookupAccountProfile(target.site, target.username);
  await clearAccountSiteCaches(target.site, target.username);
  const next = list.map((a) =>
    a.id === id ? { ...a, username: preview.username, sitePlayerId: preview.sitePlayerId ?? a.sitePlayerId ?? null, mismatch: null } : a,
  );
  return saveConnectedAccounts(next);
}

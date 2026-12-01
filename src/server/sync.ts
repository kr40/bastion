import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db/client";
import { settings } from "@/db/schema";
import { startQueue } from "./analysis/queue";
import { getAccounts, saveGames } from "./games";
import { fetchChesscomGames } from "./import/chesscom";
import { fetchLichessGames } from "./import/lichess";
import { ImportError } from "./import/types";

/**
 * Sync on open (PLAN-3 phase 20): new games from your saved Chess.com and
 * Lichess accounts are fetched when Bastion opens, at most every few minutes,
 * and queued for analysis. You're asked once; a setting turns it off.
 */

/** Opening the app again within this long doesn't fetch again. */
export const SYNC_EVERY_MS = 10 * 60_000;
/** Recent games asked for per account; anything already here is skipped. */
const PER_ACCOUNT = 30;

export interface SyncState {
  /** null until you've answered the question. */
  enabled: boolean | null;
  lastSyncAt: number | null;
  last: { added: number; at: number; errors: string[] } | null;
}

export interface SyncStatus extends SyncState {
  /** Which accounts are saved. Without any there's nothing to sync. */
  accounts: { chesscom?: string; lichess?: string };
  /** True when it's on and the last fetch was long enough ago. */
  due: boolean;
  running: boolean;
}

const KEY = "autoSync";
const g = globalThis as unknown as { __outpostSync?: Promise<SyncState["last"]> | null };

async function readState(): Promise<SyncState> {
  const row = await db.query.settings.findFirst({ where: eq(settings.key, KEY) });
  const v = (row?.value ?? {}) as Partial<SyncState>;
  return {
    enabled: typeof v.enabled === "boolean" ? v.enabled : null,
    lastSyncAt: typeof v.lastSyncAt === "number" ? v.lastSyncAt : null,
    last: v.last && typeof v.last.added === "number" ? v.last : null,
  };
}

async function writeState(next: SyncState) {
  const row = { key: KEY, value: next, updatedAt: new Date() };
  await db.insert(settings).values(row).onConflictDoUpdate({ target: settings.key, set: row });
}

export async function syncStatus(now = Date.now()): Promise<SyncStatus> {
  const [state, accounts] = await Promise.all([readState(), getAccounts()]);
  const has = !!(accounts.chesscom || accounts.lichess);
  return {
    ...state,
    accounts,
    due: has && state.enabled === true && (!state.lastSyncAt || now - state.lastSyncAt >= SYNC_EVERY_MS),
    running: !!g.__outpostSync,
  };
}

export async function setSyncEnabled(enabled: boolean) {
  await writeState({ ...(await readState()), enabled });
}

/** Fetches new games from every saved account. One at a time: a second call while one runs waits for it. */
export function syncNow(): Promise<SyncState["last"]> {
  g.__outpostSync ??= run().finally(() => {
    g.__outpostSync = null;
  });
  return g.__outpostSync;
}

async function run(): Promise<SyncState["last"]> {
  const accounts = await getAccounts();
  let added = 0;
  const errors: string[] = [];
  const sources = [
    accounts.chesscom && { site: "Chess.com", fetch: () => fetchChesscomGames(accounts.chesscom!, PER_ACCOUNT) },
    accounts.lichess && { site: "Lichess", fetch: () => fetchLichessGames(accounts.lichess!, PER_ACCOUNT) },
  ].filter((s): s is { site: string; fetch: () => ReturnType<typeof fetchLichessGames> } => !!s);
  for (const s of sources) {
    try {
      const list = await s.fetch();
      added += (await saveGames(list)).added;
    } catch (e) {
      errors.push(e instanceof ImportError ? e.message : `${s.site} couldn't be reached.`);
      if (!(e instanceof ImportError)) console.error(e);
    }
  }
  if (added > 0) startQueue();
  const last = { added, at: Date.now(), errors };
  // Errors still count as a try, so a site that's down isn't asked again on every page.
  await writeState({ ...(await readState()), lastSyncAt: last.at, last });
  return last;
}

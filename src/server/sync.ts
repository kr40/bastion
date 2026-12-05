import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db/client";
import { settings } from "@/db/schema";
import { type ConnectedAccount, listConnectedAccounts, verifyAccountIdentity } from "./accounts";
import { startQueue } from "./analysis/queue";
import { getAccounts, saveGames } from "./games";
import { fetchChesscomGames } from "./import/chesscom";
import { fetchLichessGames } from "./import/lichess";
import { ImportError } from "./import/types";

/**
 * Scheduled automatic sync: new games from all connected Chess.com and Lichess
 * accounts are fetched on a configurable interval (default every 2 hours) by a
 * background timer on the Bastion host (so it works 24/7 even when Bastion stays
 * open or closed) and queued for analysis. You're asked once; a setting turns it
 * off or changes the interval.
 */

export const SYNC_INTERVAL_OPTIONS = [
  { minutes: 30, label: "Every 30 minutes" },
  { minutes: 60, label: "Every hour" },
  { minutes: 120, label: "Every 2 hours" },
  { minutes: 240, label: "Every 4 hours" },
  { minutes: 360, label: "Every 6 hours" },
  { minutes: 720, label: "Every 12 hours" },
  { minutes: 1440, label: "Once a day" },
] as const;

export const DEFAULT_SYNC_INTERVAL_MINUTES = 120;
const ALLOWED_INTERVALS = new Set<number>(SYNC_INTERVAL_OPTIONS.map((o) => o.minutes));

/** Default minimum interval between automatic fetches (2 hours). */
export const SYNC_EVERY_MS = DEFAULT_SYNC_INTERVAL_MINUTES * 60_000;
/** How often the server-side background scheduler wakes up to check if a sync is due. */
const SCHEDULER_POLL_MS = 5 * 60_000;
/** Recent games asked for per account; anything already here is skipped. */
const PER_ACCOUNT = 30;

export interface SyncState {
  /** null until you've answered the question. */
  enabled: boolean | null;
  /** How often to fetch new games automatically, in minutes. */
  intervalMinutes: number;
  lastSyncAt: number | null;
  last: { added: number; at: number; errors: string[] } | null;
}

export interface SyncStatus extends SyncState {
  /** Legacy primary username per site (kept for backwards compatibility). */
  accounts: { chesscom?: string; lichess?: string };
  /** All connected accounts (up to 2 per site), with primary/secondary roles and swap mismatch warnings. */
  connectedAccounts: ConnectedAccount[];
  /** Timestamp of the next scheduled check, when enabled. */
  nextSyncAt: number | null;
  /** True when it's on and the last fetch was at least `intervalMinutes` ago. */
  due: boolean;
  running: boolean;
}

const KEY = "autoSync";
const g = globalThis as unknown as {
  __outpostSync?: Promise<SyncState["last"]> | null;
  __outpostSyncTimer?: ReturnType<typeof setInterval> | null;
};

function normalizeInterval(v: unknown): number {
  return typeof v === "number" && ALLOWED_INTERVALS.has(v) ? v : DEFAULT_SYNC_INTERVAL_MINUTES;
}

async function readState(): Promise<SyncState> {
  const row = await db.query.settings.findFirst({ where: eq(settings.key, KEY) });
  const v = (row?.value ?? {}) as Partial<SyncState>;
  return {
    enabled: typeof v.enabled === "boolean" ? v.enabled : null,
    intervalMinutes: normalizeInterval(v.intervalMinutes),
    lastSyncAt: typeof v.lastSyncAt === "number" ? v.lastSyncAt : null,
    last: v.last && typeof v.last.added === "number" ? v.last : null,
  };
}

async function writeState(next: SyncState) {
  const row = { key: KEY, value: next, updatedAt: new Date() };
  await db.insert(settings).values(row).onConflictDoUpdate({ target: settings.key, set: row });
}

export async function syncStatus(now = Date.now()): Promise<SyncStatus> {
  const [state, accounts, connectedAccounts] = await Promise.all([readState(), getAccounts(), listConnectedAccounts()]);
  const has = connectedAccounts.length > 0 || !!(accounts.chesscom || accounts.lichess);
  const intervalMs = state.intervalMinutes * 60_000;
  const nextSyncAt = has && state.enabled === true && state.lastSyncAt ? state.lastSyncAt + intervalMs : null;
  return {
    ...state,
    accounts,
    connectedAccounts,
    nextSyncAt,
    due: has && state.enabled === true && (!state.lastSyncAt || now - state.lastSyncAt >= intervalMs),
    running: !!g.__outpostSync,
  };
}

export async function setSyncEnabled(enabled: boolean) {
  await writeState({ ...(await readState()), enabled });
  if (enabled) startSyncScheduler();
}

export async function setSyncInterval(minutes: number) {
  if (!ALLOWED_INTERVALS.has(minutes)) {
    throw new ImportError("Choose a valid sync interval.", 400);
  }
  await writeState({ ...(await readState()), intervalMinutes: minutes });
  startSyncScheduler();
}

/**
 * Starts a lightweight server-side background scheduler on the Bastion host so automatic
 * fetching runs reliably every `intervalMinutes` even when Bastion stays open or closed.
 */
export function startSyncScheduler(): void {
  if (process.env.VITEST || g.__outpostSyncTimer) return;
  const tick = async () => {
    try {
      const s = await syncStatus();
      if (s.due && !s.running) await syncNow();
    } catch {
      // Transient DB or network issue: retry on the next tick.
    }
  };
  g.__outpostSyncTimer = setInterval(() => {
    void tick();
  }, SCHEDULER_POLL_MS);
  g.__outpostSyncTimer.unref?.();
}

export function stopSyncScheduler(): void {
  if (!g.__outpostSyncTimer) return;
  clearInterval(g.__outpostSyncTimer);
  g.__outpostSyncTimer = null;
}

/** Fetches new games from every saved account. One at a time: a second call while one runs waits for it. */
export function syncNow(): Promise<SyncState["last"]> {
  g.__outpostSync ??= run().finally(() => {
    g.__outpostSync = null;
  });
  return g.__outpostSync;
}

async function run(): Promise<SyncState["last"]> {
  const connected = await listConnectedAccounts();
  let added = 0;
  const errors: string[] = [];
  for (const acc of connected) {
    const siteLabel = acc.site === "chesscom" ? "Chess.com" : "Lichess";
    // Verify immutable Chess.com player_id so an upstream rename/swap never silently mixes two accounts.
    const check = await verifyAccountIdentity(acc);
    if (!check.ok) {
      errors.push(check.message);
      continue;
    }
    try {
      const list =
        acc.site === "chesscom"
          ? await fetchChesscomGames(acc.username, PER_ACCOUNT)
          : await fetchLichessGames(acc.username, PER_ACCOUNT);
      added += (await saveGames(list)).added;
    } catch (e) {
      errors.push(e instanceof ImportError ? e.message : `${siteLabel} (${acc.username}) couldn't be reached.`);
      if (!(e instanceof ImportError)) console.error(e);
    }
  }
  if (added > 0) startQueue();
  const last = { added, at: Date.now(), errors };
  // Errors still count as a try, so a site that's down isn't asked again on every page.
  await writeState({ ...(await readState()), lastSyncAt: last.at, last });
  return last;
}

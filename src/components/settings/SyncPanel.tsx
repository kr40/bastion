"use client";

import { AlertTriangle, CheckCircle2, Pencil, Plus, Search, Star, Trash2 } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Dialog, PromptDialog } from "@/components/ui/Dialog";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { Switch } from "@/components/ui/Switch";
import { timeOfDay } from "@/lib/region";

type AccountSite = "chesscom" | "lichess";

interface ConnectedAccount {
  id: string;
  site: AccountSite;
  username: string;
  sitePlayerId?: string | null;
  role: "primary" | "secondary";
  addedAt: number;
  mismatch?: { detectedAt: number; actualPlayerId: string; message: string } | null;
}

interface AccountPreview {
  site: AccountSite;
  username: string;
  name: string | null;
  avatar: string | null;
  joinedYear: number | null;
  sitePlayerId: string | null;
  ratings: { speed: string; rating: number; games: number }[];
  totalGames: number;
}

interface Status {
  enabled: boolean | null;
  intervalMinutes?: number;
  nextSyncAt?: number | null;
  due?: boolean;
  accounts: { chesscom?: string; lichess?: string };
  connectedAccounts?: ConnectedAccount[];
  lastSyncAt: number | null;
}

const INTERVAL_OPTIONS = [
  { minutes: 30, label: "Every 30 minutes" },
  { minutes: 60, label: "Every hour" },
  { minutes: 120, label: "Every 2 hours" },
  { minutes: 240, label: "Every 4 hours" },
  { minutes: 360, label: "Every 6 hours" },
  { minutes: 720, label: "Every 12 hours" },
  { minutes: 1440, label: "Once a day" },
] as const;

const SITE_LABEL: Record<AccountSite, string> = { chesscom: "Chess.com", lichess: "Lichess" };
const fmt = new Intl.NumberFormat("en-US");

/**
 * Connected accounts manager (up to 2 Chess.com + 2 Lichess accounts), primary-account rating
 * selector, rename/swap recovery, safe account removal (keep vs purge games), and auto-sync toggle.
 */
export function SyncPanel() {
  const [s, setS] = useState<Status | null>(null);
  const [accounts, setAccounts] = useState<ConnectedAccount[]>([]);
  const [gameCounts, setGameCounts] = useState<Record<string, number>>({});
  const [maxPerSite, setMaxPerSite] = useState(2);
  const [clock, setClock] = useState<"12" | "24">("24");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<ConnectedAccount | null>(null);
  const [renaming, setRenaming] = useState<ConnectedAccount | null>(null);

  const reloadAccounts = useCallback(async () => {
    try {
      const r = await fetch("/api/accounts");
      if (!r.ok) return;
      const d = (await r.json()) as { accounts?: ConnectedAccount[]; gameCounts?: Record<string, number>; maxPerSite?: number };
      setAccounts(d.accounts ?? []);
      setGameCounts(d.gameCounts ?? {});
      if (d.maxPerSite) setMaxPerSite(d.maxPerSite);
    } catch {}
  }, []);

  useEffect(() => {
    fetch("/api/sync")
      .then((r) => r.json() as Promise<Status>)
      .then(setS)
      .catch(() => {});
    fetch("/api/accounts")
      .then((r) => (r.ok ? (r.json() as Promise<{ accounts?: ConnectedAccount[]; gameCounts?: Record<string, number>; maxPerSite?: number }>) : null))
      .then((d) => {
        if (!d) return;
        setAccounts(d.accounts ?? []);
        setGameCounts(d.gameCounts ?? {});
        if (d.maxPerSite) setMaxPerSite(d.maxPerSite);
      })
      .catch(() => {});
    fetch("/api/region")
      .then((r) => r.json())
      .then((r: { clock?: "12" | "24" } | null) => setClock(r?.clock === "12" ? "12" : "24"))
      .catch(() => {});
  }, []);

  const postAccount = async (payload: Record<string, unknown>) => {
    setError(null);
    setNotice(null);
    const res = await fetch("/api/accounts", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
    });
    const j = (await res.json().catch(() => ({}))) as {
      accounts?: ConnectedAccount[];
      gameCounts?: Record<string, number>;
      purged?: { deletedGames: number; deletedCards: number };
      updatedGames?: number;
      error?: string;
    };
    if (!res.ok) {
      setError(j.error ?? "Couldn't update account.");
      return null;
    }
    if (j.accounts) setAccounts(j.accounts);
    if (j.gameCounts) setGameCounts(j.gameCounts);
    return j;
  };

  if (!s) return <p className="text-small text-ink-soft">Loading…</p>;

  const canAddMore =
    accounts.filter((a) => a.site === "chesscom").length < maxPerSite ||
    accounts.filter((a) => a.site === "lichess").length < maxPerSite;

  return (
    <div className="flex flex-col gap-4">
      {/* Connected accounts list */}
      <div className="rounded-2xl border border-line bg-surface p-4 sm:rounded-panel">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-small font-semibold text-ink">Connected accounts</p>
            <p className="text-caption text-ink-soft">
              Connect up to {maxPerSite} Chess.com and {maxPerSite} Lichess accounts. Your primary account sets Today&apos;s rating and Road to 2000.
            </p>
          </div>
          {canAddMore && (
            <Button
              variant="secondary"
              onClick={() => {
                setError(null);
                setNotice(null);
                setAdding(true);
              }}
              icon={<Plus aria-hidden className="size-4" />}
              className="rounded-full sm:rounded-control"
            >
              Add account
            </Button>
          )}
        </div>

        {accounts.length === 0 ? (
          <p className="mt-3 border-t border-line pt-3 text-small text-ink-soft">
            No accounts connected yet. Add one above or{" "}
            <Link href="/games" className="font-semibold text-brass-text underline-offset-2 hover:underline">
              import games from the Games page
            </Link>
            .
          </p>
        ) : (
          <ul className="mt-3 divide-y divide-line border-t border-line">
            {accounts.map((acc) => {
              const count = gameCounts[acc.id] ?? 0;
              const isBusy = busyId === acc.id;
              return (
                <li key={acc.id} className="py-3 first:pt-3 last:pb-0">
                  <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-body font-semibold text-ink">{acc.username}</span>
                        <span className="rounded-full border border-line bg-surface-sunk px-2 py-0.5 text-caption text-ink-soft">
                          {SITE_LABEL[acc.site]}
                        </span>
                        {acc.role === "primary" ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-brass-wash px-2 py-0.5 text-caption font-semibold text-ink">
                            <Star aria-hidden className="size-3 fill-brass text-brass" />
                            Primary
                          </span>
                        ) : (
                          <span className="rounded-full bg-surface-sunk px-2 py-0.5 text-caption text-ink-soft">Secondary</span>
                        )}
                      </div>
                      <p className="tabular mt-0.5 text-caption text-ink-soft">
                        {fmt.format(count)} {count === 1 ? "game" : "games"} stored
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {acc.role !== "primary" && (
                        <Button
                          variant="quiet"
                          disabled={isBusy}
                          onClick={async () => {
                            setBusyId(acc.id);
                            const r = await postAccount({ action: "set-primary", id: acc.id });
                            setBusyId(null);
                            if (r) setNotice(`${acc.username} is now your primary account for ratings and Road to 2000.`);
                          }}
                          className="h-8 px-2.5 text-caption"
                        >
                          Make primary
                        </Button>
                      )}
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => setRenaming(acc)}
                        aria-label={`Rename ${acc.username}`}
                        title="Update username (if you renamed your account)"
                        className="inline-flex h-8 items-center gap-1 rounded-control px-2 text-caption font-semibold text-ink-soft transition-colors hover:bg-surface-sunk hover:text-ink disabled:opacity-40"
                      >
                        <Pencil aria-hidden className="size-3.5" />
                        Rename
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => setRemoving(acc)}
                        aria-label={`Remove ${acc.username}`}
                        title="Disconnect account"
                        className="inline-flex h-8 items-center gap-1 rounded-control px-2 text-caption font-semibold text-blunder transition-colors hover:bg-blunder-wash disabled:opacity-40"
                      >
                        <Trash2 aria-hidden className="size-3.5" />
                        Remove
                      </button>
                    </div>
                  </div>
                  {acc.mismatch && (
                    <div role="alert" className="mt-2.5 rounded-control border border-inaccuracy/50 bg-inaccuracy-wash px-3 py-2.5 text-caption text-ink">
                      <p className="flex items-start gap-2 font-semibold">
                        <AlertTriangle aria-hidden className="mt-0.5 size-4 shrink-0 text-inaccuracy" />
                        <span>{acc.mismatch.message}</span>
                      </p>
                      <div className="mt-2 flex flex-wrap gap-2 pl-6">
                        <Button variant="secondary" className="h-8 px-2.5 text-caption" onClick={() => setRenaming(acc)}>
                          Update to new username
                        </Button>
                        <Button
                          variant="quiet"
                          className="h-8 px-2.5 text-caption"
                          disabled={isBusy}
                          onClick={async () => {
                            setBusyId(acc.id);
                            const r = await postAccount({ action: "confirm-swap", id: acc.id });
                            setBusyId(null);
                            if (r) setNotice(`Confirmed ${acc.username} and resumed syncing.`);
                          }}
                        >
                          Keep &ldquo;{acc.username}&rdquo; (intentional swap)
                        </Button>
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {notice && (
        <p role="status" className="flex items-center gap-2 text-small text-good">
          <CheckCircle2 aria-hidden className="size-4 shrink-0" />
          <span>{notice}</span>
        </p>
      )}
      {error && (
        <p role="alert" className="text-small text-blunder">
          {error}
        </p>
      )}

      {/* Auto-sync schedule */}
      <div>
        <div className="border-y border-line">
          <Switch
            checked={s.enabled === true}
            onChange={async (v) => {
              setS({ ...s, enabled: v });
              const r = await fetch("/api/sync", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: v ? "enable" : "disable" }) });
              if (r.ok) setS(await r.json());
            }}
            label="Fetch new games automatically"
            hint="Runs in the background on the Bastion host across all connected accounts. New games are analyzed and wait for you on Today."
          />
          {s.enabled === true && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line py-3">
              <label htmlFor="sync-interval" className="text-small font-medium text-ink">
                Check frequency
              </label>
              <select
                id="sync-interval"
                value={s.intervalMinutes ?? 120}
                onChange={async (e) => {
                  const minutes = Number(e.target.value);
                  setS({ ...s, intervalMinutes: minutes });
                  const r = await fetch("/api/sync", {
                    method: "POST",
                    headers: { "content-type": "application/json" },
                    body: JSON.stringify({ action: "interval", minutes }),
                  });
                  if (r.ok) setS(await r.json());
                }}
                className="h-9 rounded-control border border-line-strong bg-paper px-3 text-small font-medium text-ink outline-none focus:border-brass"
              >
                {INTERVAL_OPTIONS.map((o) => (
                  <option key={o.minutes} value={o.minutes}>
                    {o.label}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
        <p className="mt-2 text-small text-ink-soft">
          {s.lastSyncAt ? `Last fetched ${new Date(s.lastSyncAt).toLocaleString("en-GB", { day: "numeric", month: "short", ...timeOfDay({ clock }) })}.` : "Not fetched yet."}
          {s.enabled === true && s.nextSyncAt && (
            <>
              {" "}
              Next check {s.due ? "shortly" : `around ${new Date(s.nextSyncAt).toLocaleTimeString("en-GB", timeOfDay({ clock }))}`}.
            </>
          )}{" "}
          <Link href="/games" className="font-semibold text-brass-text underline-offset-2 hover:underline">
            Import history on the Games page
          </Link>
        </p>
      </div>

      {/* Add account dialog with live profile verification */}
      {adding && (
        <AddAccountDialog
          accounts={accounts}
          maxPerSite={maxPerSite}
          onClose={() => setAdding(false)}
          onAdded={async (msg) => {
            setAdding(false);
            setNotice(msg);
            await reloadAccounts();
          }}
        />
      )}

      {/* Rename account dialog */}
      {renaming && (
        <PromptDialog
          title={`Rename ${renaming.username}`}
          label={`New ${SITE_LABEL[renaming.site]} username (updates your stored games & mistake cards)`}
          defaultValue={renaming.username}
          placeholder="new-username"
          confirmLabel="Update username"
          onClose={() => setRenaming(null)}
          onSubmit={async (newName) => {
            const target = renaming;
            setBusyId(target.id);
            const r = await postAccount({ action: "rename", id: target.id, newUsername: newName });
            setBusyId(null);
            if (r) setNotice(`Updated ${target.username} → ${newName} across ${fmt.format(r.updatedGames ?? 0)} stored games.`);
          }}
        />
      )}

      {/* Safe remove account dialog: Disconnect only vs Disconnect & purge games */}
      {removing && (
        <RemoveAccountDialog
          account={removing}
          gameCount={gameCounts[removing.id] ?? 0}
          onClose={() => setRemoving(null)}
          onConfirm={async (purgeGames) => {
            const target = removing;
            setRemoving(null);
            setBusyId(target.id);
            const r = await postAccount({ action: "remove", id: target.id, purgeGames });
            setBusyId(null);
            if (r) {
              setNotice(
                purgeGames
                  ? `Removed ${target.username} and deleted ${fmt.format(r.purged?.deletedGames ?? 0)} games and ${fmt.format(r.purged?.deletedCards ?? 0)} mistake cards.`
                  : `Disconnected ${target.username} (kept stored games in your history).`,
              );
            }
          }}
        />
      )}
    </div>
  );
}

function AddAccountDialog({
  accounts,
  maxPerSite,
  onClose,
  onAdded,
}: {
  accounts: ConnectedAccount[];
  maxPerSite: number;
  onClose: () => void;
  onAdded: (message: string) => void;
}) {
  const ccFull = accounts.filter((a) => a.site === "chesscom").length >= maxPerSite;
  const liFull = accounts.filter((a) => a.site === "lichess").length >= maxPerSite;
  const [site, setSite] = useState<AccountSite>(ccFull && !liFull ? "lichess" : "chesscom");
  const [username, setUsername] = useState("");
  const [preview, setPreview] = useState<AccountPreview | null>(null);
  const [checking, setChecking] = useState(false);
  const [saving, setSaving] = useState(false);
  const [makePrimary, setMakePrimary] = useState(accounts.length === 0);
  const [err, setErr] = useState<string | null>(null);

  const checkProfile = async () => {
    const u = username.trim();
    if (!u) return;
    setChecking(true);
    setErr(null);
    setPreview(null);
    try {
      const res = await fetch(`/api/accounts?lookup=1&site=${site}&username=${encodeURIComponent(u)}`);
      const j = (await res.json().catch(() => ({}))) as { preview?: AccountPreview; error?: string };
      if (!res.ok || !j.preview) return setErr(j.error ?? "Account not found.");
      setPreview(j.preview);
    } catch {
      setErr("Couldn't reach the server to verify that account.");
    } finally {
      setChecking(false);
    }
  };

  const save = async () => {
    if (!preview) return;
    setSaving(true);
    setErr(null);
    try {
      const res = await fetch("/api/accounts", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "add", site, username: preview.username, role: makePrimary ? "primary" : undefined }),
      });
      const j = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) return setErr(j.error ?? "Couldn't connect account.");
      onAdded(`Connected ${preview.username} (${SITE_LABEL[site]}). Go to Games to import its history or wait for auto-sync.`);
    } catch {
      setErr("Couldn't reach the server.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog label="Add chess account" onClose={onClose} width="max-w-md">
      <div className="p-5">
        <h2 className="pr-8 text-h3">Add chess account</h2>
        <p className="mt-1 text-small text-ink-soft">Verify the profile first so you never import the wrong account by mistake.</p>

        <div className="mt-4">
          <SegmentedControl
            label="Site"
            value={site}
            onChange={(v) => {
              setSite(v);
              setPreview(null);
              setErr(null);
            }}
            options={[
              { value: "chesscom", label: `Chess.com${ccFull ? " (max 2)" : ""}` },
              { value: "lichess", label: `Lichess${liFull ? " (max 2)" : ""}` },
            ]}
            fullWidth
          />
        </div>

        <form
          className="mt-4 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void checkProfile();
          }}
        >
          <input
            type="text"
            data-autofocus
            value={username}
            onChange={(e) => {
              setUsername(e.target.value);
              setPreview(null);
              setErr(null);
            }}
            autoCapitalize="off"
            spellCheck={false}
            placeholder={`${SITE_LABEL[site]} username`}
            className="h-11 min-w-0 flex-1 rounded-control border border-line-strong bg-paper px-3 text-body outline-none placeholder:text-ink-faint focus:border-brass"
          />
          <Button type="submit" variant="secondary" disabled={checking || !username.trim()} icon={<Search aria-hidden className="size-4" />}>
            {checking ? "Checking…" : "Verify"}
          </Button>
        </form>

        {err && (
          <p role="alert" className="mt-3 text-small text-blunder">
            {err}
          </p>
        )}

        {preview && (
          <div className="mt-4 rounded-2xl border border-brass/50 bg-surface-sunk/60 p-3.5 sm:rounded-panel">
            <div className="flex items-center gap-3">
              {preview.avatar ? (
                // eslint-disable-next-line @next/next/no-img-element -- public Chess.com avatar
                <img src={preview.avatar} alt="" className="size-11 shrink-0 rounded-full object-cover ring-1 ring-line" />
              ) : (
                <span className="grid size-11 shrink-0 place-items-center rounded-full bg-surface text-body font-bold text-ink ring-1 ring-line">
                  {preview.username.charAt(0).toUpperCase()}
                </span>
              )}
              <div className="min-w-0 flex-1">
                <p className="truncate text-body font-semibold text-ink">
                  {preview.username}
                  {preview.name ? <span className="ml-1.5 font-normal text-ink-soft">({preview.name})</span> : null}
                </p>
                <p className="text-caption text-ink-soft">
                  {SITE_LABEL[preview.site]}
                  {preview.joinedYear ? ` · Joined ${preview.joinedYear}` : ""}
                  {preview.totalGames > 0 ? ` · ${fmt.format(preview.totalGames)} games` : ""}
                </p>
              </div>
            </div>
            {preview.ratings.length > 0 && (
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {preview.ratings.map((r) => (
                  <span key={r.speed} className="tabular rounded-full border border-line bg-surface px-2.5 py-0.5 text-caption font-semibold text-ink">
                    {r.speed} {r.rating}
                  </span>
                ))}
              </div>
            )}
            {accounts.length > 0 && (
              <label className="mt-3 flex cursor-pointer items-center gap-2 text-small text-ink">
                <input type="checkbox" checked={makePrimary} onChange={(e) => setMakePrimary(e.target.checked)} className="accent-[var(--brass)]" />
                Make this my primary account (used for ratings &amp; Road to 2000)
              </label>
            )}
          </div>
        )}

        <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onClose} className="h-11 w-full justify-center rounded-full sm:h-10 sm:w-auto sm:rounded-control">
            Cancel
          </Button>
          <Button
            variant="primary"
            disabled={!preview || saving || (site === "chesscom" ? ccFull : liFull)}
            onClick={() => void save()}
            className="h-11 w-full justify-center rounded-full sm:h-10 sm:w-auto sm:rounded-control"
          >
            {saving ? "Connecting…" : preview ? `Connect ${preview.username}` : "Verify first"}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}

function RemoveAccountDialog({
  account,
  gameCount,
  onClose,
  onConfirm,
}: {
  account: ConnectedAccount;
  gameCount: number;
  onClose: () => void;
  onConfirm: (purgeGames: boolean) => void;
}) {
  return (
    <Dialog label={`Remove ${account.username}`} onClose={onClose} width="max-w-md">
      <div className="p-5">
        <h2 className="pr-8 text-h3">Remove {account.username}?</h2>
        <p className="mt-2 text-small text-ink-soft">
          Choose whether to keep the {fmt.format(gameCount)} stored {gameCount === 1 ? "game" : "games"} from this {SITE_LABEL[account.site]} account, or wipe them cleanly (useful if you connected the wrong account). Your lessons, puzzles, courses, and other accounts are never touched.
        </p>
        <div className="mt-5 flex flex-col gap-2">
          <button
            type="button"
            onClick={() => onConfirm(false)}
            className="inline-flex h-11 w-full items-center justify-center rounded-full border border-line-strong bg-surface px-4 text-small font-semibold text-ink transition-colors hover:bg-surface-sunk sm:h-10 sm:rounded-control"
          >
            Disconnect only (keep {fmt.format(gameCount)} games)
          </button>
          {gameCount > 0 && (
            <button
              type="button"
              onClick={() => onConfirm(true)}
              className="inline-flex h-11 w-full items-center justify-center rounded-full bg-blunder px-4 text-small font-semibold text-paper transition-colors hover:brightness-110 sm:h-10 sm:rounded-control"
            >
              Disconnect &amp; remove {fmt.format(gameCount)} games and mistake cards
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-10 w-full items-center justify-center rounded-full px-4 text-small font-semibold text-ink-soft hover:text-ink"
          >
            Cancel
          </button>
        </div>
      </div>
    </Dialog>
  );
}

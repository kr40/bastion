"use client";

import { FolderPlus } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { PromptDialog } from "@/components/ui/Dialog";

export interface UserDb {
  id: number;
  name: string;
  games: number;
}

const fmt = new Intl.NumberFormat("en-GB");

export async function userDbPost(body: Record<string, unknown>) {
  const r = await fetch("/api/userdb", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error ?? "That didn't work.");
  return j;
}

/** Databases you make yourself: listed under your reference databases, each opening to its games. */
export function MyDatabases() {
  const [dbs, setDbs] = useState<UserDb[] | null>(null);
  const [creating, setCreating] = useState(false);
  // "Reviewed games": other people's games that were given a review. The app keeps it; it is listed first.
  const [reviewed, setReviewed] = useState<number | null>(null);
  const load = useCallback(() => {
    fetch("/api/userdb")
      .then((r) => r.json())
      .then((j) => setDbs(j.databases))
      .catch(() => setDbs([]));
    fetch("/api/games?kept=count")
      .then((r) => r.json())
      .then((j: { games?: number }) => setReviewed(j.games ?? 0))
      .catch(() => setReviewed(0));
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  return (
    <section aria-labelledby="mine-heading" className="mt-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="mine-heading" className="text-h3">
          My databases
        </h2>
        <Button variant="secondary" onClick={() => setCreating(true)} icon={<FolderPlus aria-hidden className="size-4" />}>
          New database
        </Button>
      </div>
      {!dbs || reviewed === null ? (
        <div className="skeleton mt-3 h-10 w-full" />
      ) : (
        <ul className="mt-3 border-t border-line">
          <li>
            <Link href="/games/databases/mine/reviewed" title="Other people's games you asked for a review of: from a broadcast, a database or the masters. Kept with their review." className="flex items-center justify-between gap-3 border-b border-line px-1 py-2.5 hover:bg-surface-sunk">
              <span className="font-semibold">Reviewed games</span>
              <span className="tabular text-small text-ink-soft">{fmt.format(reviewed)} {reviewed === 1 ? "game" : "games"}</span>
            </Link>
          </li>
          {dbs.map((d) => (
            <li key={d.id}>
              <Link href={`/games/databases/mine/${d.id}`} className="flex items-center justify-between gap-3 border-b border-line px-1 py-2.5 hover:bg-surface-sunk">
                <span className="font-semibold">{d.name}</span>
                <span className="tabular text-small text-ink-soft">{fmt.format(d.games)} {d.games === 1 ? "game" : "games"}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {dbs && dbs.length === 0 && (
        <p className="mt-3 rounded-panel border border-dashed border-line-strong px-4 py-4 text-small text-ink-soft">
          Your own collections of games, kept with every comment, side line and arrow. Save a game into one from the analysis board, or copy games in from the clipboard.
        </p>
      )}
      {creating && (
        <PromptDialog
          title="New database"
          label="Database name"
          defaultValue="My analysis"
          confirmLabel="Create"
          onSubmit={(name) => {
            void userDbPost({ action: "create", name }).then(load);
          }}
          onClose={() => setCreating(false)}
        />
      )}
    </section>
  );
}

/** Choose one of your databases (or name a new one), then do something with it. */
export function PickUserDb({ label, onPick, onCancel }: { label: string; onPick: (id: number) => Promise<void> | void; onCancel: () => void }) {
  const [dbs, setDbs] = useState<UserDb[] | null>(null);
  const [pick, setPick] = useState<number | "new">("new");
  const [name, setName] = useState("My games");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    fetch("/api/userdb")
      .then((r) => r.json())
      .then((j) => {
        setDbs(j.databases);
        if (j.databases.length) setPick(j.databases[0].id);
      })
      .catch(() => setDbs([]));
  }, []);
  return (
    <form
      className="flex flex-col gap-4 p-6"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        const id = pick === "new" ? (await userDbPost({ action: "create", name })).id : pick;
        await onPick(id);
        setBusy(false);
      }}
    >
      <h2 className="text-h3">{label}</h2>
      {!dbs ? (
        <div className="skeleton h-10 w-full" />
      ) : (
        <fieldset className="flex flex-col gap-1.5 text-small">
          <legend className="sr-only">Database</legend>
          {dbs.map((d) => (
            <label key={d.id} className="inline-flex items-center gap-2">
              <input type="radio" checked={pick === d.id} onChange={() => setPick(d.id)} className="accent-[var(--brass)]" />
              {d.name} <span className="text-ink-faint">({fmt.format(d.games)})</span>
            </label>
          ))}
          <label className="inline-flex items-center gap-2">
            <input type="radio" checked={pick === "new"} onChange={() => setPick("new")} className="accent-[var(--brass)]" />A new database:
            <input value={name} onChange={(e) => setName(e.target.value)} onFocus={() => setPick("new")} className="h-8 flex-1 rounded-control border border-line-strong bg-paper px-2 outline-none focus:border-brass" />
          </label>
        </fieldset>
      )}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="quiet" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" variant="primary" disabled={busy}>
          {busy ? "Working…" : "OK"}
        </Button>
      </div>
    </form>
  );
}

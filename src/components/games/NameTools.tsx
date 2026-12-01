"use client";

import { Merge, Search } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/Dialog";
import { FIELD_LABEL } from "@/components/ui/Text";

interface Group {
  kind: "spelling" | "order" | "initial";
  /** The spelling a merge keeps unless you choose another. */
  keep?: string;
  names: { name: string; games: number }[];
}

const fmt = new Intl.NumberFormat("en-GB");
const KIND = {
  spelling: "Differs only in case, spacing or punctuation",
  order: "The same name written first name first",
  initial: "Initials that match one full name",
};

async function merge(from: string[], to: string) {
  const res = await fetch("/api/databases", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "merge-names", from, to }) });
  const d = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(d.error ?? "The merge didn't work.");
  return d.games as number;
}

/** The spelling to keep by default: the full name for initials, else the most-used spelling. */
const keepOf = (g: Group) => g.keep ?? (g.kind === "initial" ? (g.names.find((n) => !/,\s*([A-Za-z]\.?\s*)+$/.test(n.name))?.name ?? g.names[0].name) : g.names[0].name);

const groupKey = (g: Group) => g.names.map((n) => n.name).join("|");

/** Find spellings of one player and merge them across every database. */
export function NameTools() {
  const [query, setQuery] = useState("");
  const [groups, setGroups] = useState<Group[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [keep, setKeep] = useState<Record<string, string>>({});
  // How many groups of each kind there are in all (the list shows the 150 biggest).
  const [totals, setTotals] = useState<{ spellings: number; initials: number } | null>(null);
  const [confirmAction, setConfirmAction] = useState<{ title: string; body: string; label: string; run: () => Promise<void> } | null>(null);

  const load = async (q: string) => {
    setGroups(null);
    setError(null);
    try {
      const res = await fetch(`/api/databases?names=1&q=${encodeURIComponent(q)}`);
      const d = await res.json();
      if (!res.ok) throw new Error(d.error ?? "Couldn't look for spellings.");
      setGroups(d.groups);
      setTotals(typeof d.spellings === "number" && typeof d.initials === "number" ? { spellings: d.spellings, initials: d.initials } : null);
      setKeep({});
    } catch (e) {
      setError((e as Error).message);
      setGroups([]);
    }
  };
  useEffect(() => {
    const t = setTimeout(() => void load(""), 0);
    return () => clearTimeout(t);
  }, []);


  return (
    <div className="mt-6">
      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          void load(query.trim());
        }}
      >
        <label className={`min-w-[14rem] flex-1 ${FIELD_LABEL}`}>
          Only names containing
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="carlsen" className="mt-1.5 h-10 w-full rounded-control border border-line-strong bg-paper px-3 font-normal outline-none focus:border-brass" />
        </label>
        <Button type="submit" variant="secondary" icon={<Search aria-hidden className="size-4" />}>
          Look
        </Button>
        <Button
          type="button"
          variant="primary"
          disabled={busy}
          icon={<Merge aria-hidden className="size-4" />}
          onClick={() =>
            setConfirmAction({
              title: "Fix all obvious spellings?",
              body: 'Merge every group of spellings that differ only in case, spacing or punctuation, and every name written first name first into its "Surname, First" form, in all your databases? Each group keeps its most-used spelling. This changes the games and can\'t be undone.',
              label: "Fix spellings",
              run: async () => {
                setBusy(true);
                setNotice(null);
                setError(null);
                try {
                  const res = await fetch("/api/databases", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "merge-obvious" }) });
                  const d = await res.json();
                  if (!res.ok) throw new Error(d.error ?? "The merge didn't work.");
                  setNotice(`Merged ${fmt.format(d.spellingsRemoved)} spellings into ${fmt.format(d.groups)} names; ${fmt.format(d.games)} games now carry the kept spelling.`);
                  await load(query.trim());
                } catch (e) {
                  setError((e as Error).message);
                } finally {
                  setBusy(false);
                }
              },
            })
          }
        >
          {busy ? "Merging…" : "Fix all obvious spellings"}
        </Button>
        <Button
          type="button"
          variant="secondary"
          disabled={busy}
          icon={<Merge aria-hidden className="size-4" />}
          onClick={() =>
            setConfirmAction({
              title: "Merge all initials?",
              body: 'Merge every initial into the full name it matches ("Bacrot, E" into "Bacrot, Etienne"), in all your databases? An initial is merged when it fits one full first name, or when one name has at least 95% of the games; "Polgar, S" stays as it is. Now and then two different people share a surname and an initial, and they would become one. This changes the games and can\'t be undone.',
              label: "Merge initials",
              run: async () => {
                setBusy(true);
                setNotice(null);
                setError(null);
                try {
                  const res = await fetch("/api/databases", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "merge-initials" }) });
                  const d = await res.json();
                  if (!res.ok) throw new Error(d.error ?? "The merge didn't work.");
                  setNotice(`Merged ${fmt.format(d.spellingsRemoved)} initials into ${fmt.format(d.groups)} full names; ${fmt.format(d.games)} games now carry the full name. Run "Find duplicates" on each database to catch games that were stored under both.`);
                  await load(query.trim());
                } catch (e) {
                  setError((e as Error).message);
                } finally {
                  setBusy(false);
                }
              },
            })
          }
        >
          {busy ? "Merging…" : "Merge all initials"}
        </Button>
      </form>
      {totals && (
        <p className="tabular mt-3 text-small" aria-live="polite">
          {totals.spellings === 0 && totals.initials === 0 ? (
            "Nothing left to merge."
          ) : (
            <>
              Left to merge{query ? ` for "${query}"` : ""}: <span className="font-semibold">{fmt.format(totals.spellings)}</span> {totals.spellings === 1 ? "group" : "groups"} that differ only in spelling or in the order of the names (the first button), and{" "}
              <span className="font-semibold">{fmt.format(totals.initials)}</span> {totals.initials === 1 ? "initial that matches" : "initials that match"} one full name (the second). The list below shows the 150 biggest.
            </>
          )}
        </p>
      )}
      <p className="mt-2 text-caption text-ink-soft">
        Merging changes the games in your reference databases: the other spellings disappear and their games move to the name you keep. To link spellings without changing games, use &ldquo;Spellings&rdquo; on a{" "}
        <Link href="/games/players" className="text-brass-text hover:underline">
          player&apos;s page
        </Link>
        .
      </p>
      {notice && (
        <p role="status" className="mt-3 text-small text-good">
          {notice}
        </p>
      )}
      {error && <p className="mt-3 text-small text-blunder">{error}</p>}

      {groups === null ? (
        <div className="skeleton mt-6 h-64 w-full" aria-busy aria-label="Looking for spellings" />
      ) : groups.length === 0 ? (
        <p className="mt-6 text-body text-ink-soft">No likely spellings of one player found{query ? ` for "${query}"` : ""}.</p>
      ) : (
        <ul className="mt-6 flex flex-col gap-3">
          {groups.map((g) => {
            const gKey = groupKey(g);
            const kept = keep[gKey] ?? keepOf(g);
            return (
              <li key={gKey} className="rounded-panel border border-line bg-surface p-4">
                <p className="text-caption font-semibold text-ink-soft">{KIND[g.kind]}</p>
                <fieldset className="mt-1">
                  <legend className="sr-only">Spelling to keep</legend>
                  {g.names.map((n) => (
                    <label key={n.name} className="flex items-center gap-2 py-0.5 text-small">
                      <input type="radio" name={`keep-${gKey}`} checked={kept === n.name} onChange={() => setKeep((cur) => ({ ...cur, [gKey]: n.name }))} className="accent-[var(--brass)]" />
                      <span className={kept === n.name ? "font-semibold" : ""}>{n.name}</span>
                      <span className="tabular text-ink-soft">{fmt.format(n.games)} games</span>
                    </label>
                  ))}
                </fieldset>
                <Button
                  variant="secondary"
                  className="mt-2"
                  disabled={busy}
                  icon={<Merge aria-hidden className="size-4" />}
                  onClick={() => {
                    const from = g.names.map((n) => n.name).filter((n) => n !== kept);
                    setConfirmAction({
                      title: `Merge into ${kept}?`,
                      body: `Merge ${from.join(", ")} into ${kept}? This changes the games in your databases and can't be undone.`,
                      label: "Merge",
                      run: async () => {
                        setBusy(true);
                        setNotice(null);
                        try {
                          const n = await merge(from, kept);
                          setNotice(`${fmt.format(n)} games moved to ${kept}.`);
                          setGroups((cur) => (cur ? cur.filter((item) => groupKey(item) !== gKey) : cur));
                          setKeep((cur) => {
                            const next = { ...cur };
                            delete next[gKey];
                            return next;
                          });
                        } catch (e) {
                          setError((e as Error).message);
                        } finally {
                          setBusy(false);
                        }
                      },
                    });
                  }}
                >
                  Merge into {kept}
                </Button>
              </li>
            );
          })}
        </ul>
      )}
      {confirmAction && (
        <ConfirmDialog
          title={confirmAction.title}
          body={confirmAction.body}
          confirmLabel={confirmAction.label}
          onConfirm={() => void confirmAction.run()}
          onClose={() => setConfirmAction(null)}
        />
      )}
    </div>
  );
}

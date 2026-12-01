"use client";

import { BookOpen, Plus, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/Dialog";
import { FIELD_LABEL } from "@/components/ui/Text";
import { hostLabel, useHostInfo } from "@/lib/host";

interface BookRow {
  id: string;
  name: string;
  path: string;
  entries: number;
  note: string | null;
  problem: string | null;
}

const inputClass = "h-10 w-full rounded-control border border-line-strong bg-paper px-3 text-small outline-none placeholder:text-ink-faint focus:border-brass";

async function post(body: Record<string, unknown>) {
  const res = await fetch("/api/books", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? "That didn't work.");
  return data;
}

/** Polyglot opening books (.bin) on this computer: shown on the analysis board, played by the practice opponent, and importable into a repertoire. */
export function BooksPanel() {
  const host = hostLabel(useHostInfo());
  const [state, setState] = useState<{ books: BookRow[]; practice: string | null } | null>(null);
  const [adding, setAdding] = useState(false);
  const [file, setFile] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState<BookRow | null>(null);

  const load = () =>
    fetch("/api/books")
      .then((r) => r.json())
      .then(setState)
      .catch(() => setState({ books: [], practice: null }));
  useEffect(() => {
    void load();
  }, []);

  if (!state) return <div className="skeleton h-20 w-full" aria-busy aria-label="Loading opening books" />;

  return (
    <div>
      {state.books.length === 0 ? (
        <p className="text-small text-ink-soft">
          No books yet. Add a Polyglot book (.bin) and its moves show on the analysis board, the practice opponent plays from it, and you can turn it into a repertoire. Free books are available on GitHub at{" "}
          <a href="https://github.com/ChrisWhittington/polyglot-books" target="_blank" rel="noreferrer" className="font-semibold text-brass-text underline-offset-2 hover:underline">
            ChrisWhittington/polyglot-books
          </a>
          .
        </p>
      ) : (
        <ul className="flex flex-col gap-2">
          {state.books.map((b) => (
            <li key={b.id} className={`rounded-panel border px-4 py-3.5 ${state.practice === b.id ? "border-brass bg-surface" : "border-line"}`}>
              <div className="flex flex-wrap items-start gap-3">
                <BookOpen aria-hidden className="mt-1 size-4 shrink-0 text-ink-soft" />
                <div className="min-w-0 flex-1">
                  <p className="text-body font-semibold">{b.name}</p>
                  <p className="break-all font-mono text-caption text-ink-soft">{b.path}</p>
                  <p className="text-caption text-ink-soft">
                    {b.problem ? <span className="text-blunder">{b.problem}</span> : `${b.entries.toLocaleString("en-US")} moves${b.note ? `. ${b.note}` : ""}`}
                  </p>
                  <label className="mt-1.5 flex items-center gap-2 text-small">
                    <input
                      type="checkbox"
                      checked={state.practice === b.id}
                      onChange={async (e) => {
                        await post({ action: "practice", id: e.target.checked ? b.id : null });
                        await load();
                      }}
                      className="accent-[var(--brass)]"
                    />
                    The practice opponent plays its opening moves from this book
                  </label>
                </div>
                <Button variant="quiet" icon={<Trash2 aria-hidden className="size-4" />} onClick={() => setRemoving(b)}>
                  Remove
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {adding ? (
        <form
          className="mt-4 rounded-panel border border-line-strong bg-surface p-5"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setError(null);
            try {
              await post({ action: "add", name, path: file });
              setAdding(false);
              setFile("");
              setName("");
              await load();
            } catch (err) {
              setError((err as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <h3 className="text-h3">Add an opening book</h3>
          <p className="mt-1 text-small text-ink-soft">
            A Polyglot book (.bin) stored on {host} (where Bastion is running). It&apos;s read where it is, not copied, so it can be as big as you like. Need one? Download free books from{" "}
            <a href="https://github.com/ChrisWhittington/polyglot-books" target="_blank" rel="noreferrer" className="font-semibold text-brass-text underline-offset-2 hover:underline">
              ChrisWhittington/polyglot-books
            </a>
            .
          </p>
          <div className="mt-4 grid gap-4 sm:grid-cols-[2fr_1fr]">
            <label className={FIELD_LABEL}>
              Book file
              <input value={file} onChange={(e) => setFile(e.target.value)} placeholder="/path/to/book.bin or C:\Books\book.bin" spellCheck={false} className={`${inputClass} mt-1.5 font-mono font-normal`} />
            </label>
            <label className={FIELD_LABEL}>
              Name
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="From the file name" maxLength={60} className={`${inputClass} mt-1.5 font-normal`} />
            </label>
          </div>
          {error && <p className="mt-3 text-small text-blunder">{error}</p>}
          <div className="mt-4 flex gap-2">
            <Button type="submit" variant="primary" disabled={busy || !file.trim()}>
              {busy ? "Checking…" : "Add book"}
            </Button>
            <Button type="button" variant="quiet" onClick={() => setAdding(false)}>
              Cancel
            </Button>
          </div>
        </form>
      ) : (
        <div className="mt-4">
          <Button variant="secondary" icon={<Plus aria-hidden className="size-4" />} onClick={() => setAdding(true)}>
            Add an opening book
          </Button>
        </div>
      )}
      {removing && (
        <ConfirmDialog
          title="Remove opening book?"
          body={`Remove ${removing.name} from Bastion? The file itself stays where it is on ${host}.`}
          confirmLabel="Remove"
          tone="danger"
          onConfirm={() => {
            void post({ action: "remove", id: removing.id }).then(load);
          }}
          onClose={() => setRemoving(null)}
        />
      )}
    </div>
  );
}

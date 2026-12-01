"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import type { Color } from "@/lib/chess/types";
import { postJson } from "@/lib/http";
import type { Proposal } from "@/server/deeper";
import { MovePreview } from "./MovePreview";

interface Suggestion {
  fen: string;
  line: string[];
  uci: string;
  san: string;
  games: number;
  share: number;
  score: number;
}

const numberedLine = (line: string[]) => line.map((san, i) => (i % 2 === 0 ? `${i / 2 + 1}.${san}` : san)).join(" ");
const nextMoveLabel = (line: string[], san: string) => {
  const n = Math.floor(line.length / 2) + 1;
  if (line.length % 2 === 0) return `${n}.${san}`;
  return line.length > 0 ? san : `${n}…${san}`;
};

async function postRepertoire(body: Record<string, unknown>) {
  const res = await postJson("/api/repertoire", body);
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) throw new Error((data.error as string) ?? "Something went wrong.");
  return data;
}

export function ImportDialog({ side, set, onClose, onDone }: { side: Color; set: string; onClose: () => void; onDone: () => Promise<void> }) {
  const [pgn, setPgn] = useState("");
  const [overwrite, setOverwrite] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  return (
    <Dialog label="Import PGN" onClose={onClose}>
      <div className="max-h-[85vh] overflow-y-auto p-6">
        <h2 className="pr-8 text-h3">Import a PGN</h2>
        <p className="mt-1 text-small text-ink-soft">
          Your moves as {side === "white" ? "White" : "Black"} are taken from every game and variation in the PGN, into {set === "main" ? "your main repertoire" : `the set “${set}”`}.
        </p>
        <textarea
          data-autofocus
          value={pgn}
          onChange={(e) => setPgn(e.target.value)}
          rows={10}
          className="mt-3 w-full rounded-control border border-line-strong bg-paper p-2 font-mono text-small"
          placeholder="1. e4 e5 2. Nf3 Nc6 (2... d6 3. d4) 3. Bb5 *"
        />
        <label className="mt-2 flex items-center gap-2 text-small">
          <input type="checkbox" checked={overwrite} onChange={(e) => setOverwrite(e.target.checked)} />
          Where I already have a different move, use the PGN&apos;s
        </label>
        <label className="mt-2 inline-flex cursor-pointer text-small text-brass-text hover:underline">
          Or choose a file
          <input
            type="file"
            accept=".pgn,text/plain"
            className="sr-only"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (f) setPgn(await f.text());
            }}
          />
        </label>
        {result && <p className="mt-3 text-small">{result}</p>}
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="quiet" onClick={onClose}>
            {result ? "Close" : "Cancel"}
          </Button>
          <Button
            variant="primary"
            disabled={busy || !pgn.trim()}
            onClick={async () => {
              setBusy(true);
              try {
                const r = (await postRepertoire({ action: "importPgn", side, set, pgn, overwrite })) as { added: number; kept: number; games: number };
                setResult(`Added ${r.added} ${r.added === 1 ? "move" : "moves"} from ${r.games} ${r.games === 1 ? "game" : "games"}.${r.kept ? ` Kept your own move in ${r.kept} ${r.kept === 1 ? "position" : "positions"}.` : ""}`);
                await onDone();
              } catch (e) {
                setResult((e as Error).message);
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy ? "Importing…" : "Import"}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}

export function SuggestDialog({ side, set, onClose, onDone }: { side: Color; set: string; onClose: () => void; onDone: () => Promise<void> }) {
  const [list, setList] = useState<Suggestion[] | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let live = true;
    fetch(`/api/repertoire?suggest=1&side=${side}`)
      .then((r) => r.json())
      .then((d: Suggestion[]) => {
        if (!live) return;
        setList(d);
        setPicked(new Set(d.map((s) => s.fen)));
      });
    return () => {
      live = false;
    };
  }, [side]);
  return (
    <Dialog label="Add from my games" onClose={onClose} width="max-w-2xl">
      <div className="max-h-[85vh] overflow-y-auto p-6">
        <h2 className="pr-8 text-h3">Add the moves you already play</h2>
        <p className="mt-1 text-small text-ink-soft">Positions you reached at least 3 times as {side === "white" ? "White" : "Black"}, where you played the same move most of the time.</p>
        {list === null ? (
          <div className="skeleton mt-4 h-40 w-full" />
        ) : list.length === 0 ? (
          <p className="mt-4 text-small">Nothing new: your repertoire already has every move you play consistently.</p>
        ) : (
          <ul className="mt-3 max-h-[50vh] overflow-y-auto border-t border-line">
            {list.map((s) => (
              <li key={s.fen} className="border-b border-line">
                <label className="flex cursor-pointer items-center gap-3 py-2 text-small">
                  <input
                    type="checkbox"
                    checked={picked.has(s.fen)}
                    onChange={(e) => {
                      const next = new Set(picked);
                      if (e.target.checked) next.add(s.fen);
                      else next.delete(s.fen);
                      setPicked(next);
                    }}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="text-ink-soft">{numberedLine(s.line)} </span>
                    <b>{nextMoveLabel(s.line, s.san)}</b>
                  </span>
                  <span className="tabular shrink-0 text-ink-soft">
                    {s.games} games, {s.score}%
                  </span>
                </label>
              </li>
            ))}
          </ul>
        )}
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="quiet" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="primary"
            disabled={busy || picked.size === 0}
            onClick={async () => {
              setBusy(true);
              try {
                await postRepertoire({ action: "addMany", side, set, moves: (list ?? []).filter((s) => picked.has(s.fen)).map((s) => ({ fen: s.fen, uci: s.uci })) });
                await onDone();
                onClose();
              } finally {
                setBusy(false);
              }
            }}
          >
            Add {picked.size} {picked.size === 1 ? "move" : "moves"}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}

export function NewSetDialog({ taken, onClose, onCreate }: { taken: string[]; onClose: () => void; onCreate: (name: string) => void }) {
  const [name, setName] = useState("");
  const clean = name.trim().slice(0, 60);
  const clash = taken.includes(clean) || clean.toLowerCase() === "main";
  return (
    <Dialog label="New experimental set" onClose={onClose}>
      <div className="max-h-[85vh] overflow-y-auto p-6">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (clean && !clash) onCreate(clean);
          }}
        >
          <h2 className="pr-8 text-h3">New experimental set</h2>
          <p className="mt-1 text-small text-ink-soft">Try out a new opening without touching your main repertoire. It starts empty; add moves by importing a PGN or from coverage gaps.</p>
          <input data-autofocus value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Trying the Caro-Kann" className="mt-3 h-10 w-full rounded-control border border-line-strong bg-paper px-2 text-small" maxLength={60} />
          {clash && <p className="mt-1 text-small text-blunder">You already have a set with that name.</p>}
          <div className="mt-4 flex justify-end gap-2">
            <Button type="button" variant="quiet" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={!clean || clash}>
              Create
            </Button>
          </div>
        </form>
      </div>
    </Dialog>
  );
}

export function BookDialog({ side, set, onClose, onDone }: { side: Color; set: string; onClose: () => void; onDone: () => Promise<void> }) {
  const [books, setBooks] = useState<{ id: string; name: string; entries: number; problem: string | null }[] | null>(null);
  const [book, setBook] = useState("");
  const [plies, setPlies] = useState(16);
  const [minShare, setMinShare] = useState(0.1);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ proposals: Proposal[]; source: string } | null>(null);
  useEffect(() => {
    let live = true;
    fetch("/api/books")
      .then((r) => r.json())
      .then((d) => {
        if (!live) return;
        const usable = (d.books as { id: string; name: string; entries: number; problem: string | null }[]).filter((b) => !b.problem);
        setBooks(usable);
        setBook(usable[0]?.id ?? "");
      });
    return () => {
      live = false;
    };
  }, []);
  const select = "mt-0.5 h-10 w-full rounded-control border border-line-strong bg-paper px-2 text-small text-ink";
  return (
    <Dialog label="From an opening book" onClose={onClose}>
      <div className="max-h-[85vh] overflow-y-auto p-6">
        <h2 className="pr-8 text-h3">Build lines from an opening book</h2>
        <p className="mt-1 text-small text-ink-soft">
          For each of your moves as {side === "white" ? "White" : "Black"} the book&apos;s top choice; for the opponent every reply the book gives at least the share you pick, down to the depth you pick. You&apos;ll see the moves first, and where you already play something else you choose which to keep.
        </p>
        {books === null ? (
          <div className="skeleton mt-4 h-24 w-full" />
        ) : books.length === 0 ? (
          <p className="mt-4 text-small">
            No opening books yet. Add one in{" "}
            <Link href="/settings" className="font-semibold text-brass-text hover:underline">
              Settings
            </Link>
            .
          </p>
        ) : (
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            <label className="text-caption text-ink-soft">
              Book
              <select value={book} onChange={(e) => setBook(e.target.value)} className={select}>
                {books.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-caption text-ink-soft">
              How deep
              <select value={plies} onChange={(e) => setPlies(Number(e.target.value))} className={select}>
                {[8, 12, 16, 20, 24].map((n) => (
                  <option key={n} value={n}>
                    {n / 2} moves each
                  </option>
                ))}
              </select>
            </label>
            <label className="text-caption text-ink-soft">
              Their replies played at least
              <select value={minShare} onChange={(e) => setMinShare(Number(e.target.value))} className={select}>
                <option value={0.2}>20% of the time</option>
                <option value={0.1}>10% of the time</option>
                <option value={0.05}>5% of the time</option>
              </select>
            </label>
          </div>
        )}
        {result && <p className="mt-3 text-small">{result}</p>}
        {preview && !result && set === "main" ? (
          <div className="mt-4">
            <MovePreview
              side={side}
              proposals={preview.proposals}
              source={() => preview.source}
              onCancel={() => setPreview(null)}
              onApplied={async (r) => {
                setResult(`Added ${r.added} ${r.added === 1 ? "move" : "moves"}${r.replaced ? `, replaced ${r.replaced}` : ""}${r.kept ? `, kept ${r.kept} of yours` : ""}.`);
                await onDone();
              }}
            />
          </div>
        ) : (
          <div className="mt-5 flex justify-end gap-2">
            <Button variant="quiet" onClick={onClose}>
              {result ? "Close" : "Cancel"}
            </Button>
            {!result && (
              <Button
                variant="primary"
                disabled={busy || !book}
                onClick={async () => {
                  setBusy(true);
                  try {
                    if (set === "main") {
                      const res = await postJson("/api/books", { action: "bookPreview", id: book, side, plies, minShare });
                      const d = await res.json();
                      if (!res.ok) setResult(d.error ?? "That didn't work.");
                      else setPreview({ proposals: d.proposals, source: d.source });
                      return;
                    }
                    const res = await postJson("/api/books", { action: "toRepertoire", id: book, side, set, plies, minShare });
                    const d = await res.json();
                    setResult(res.ok ? `Added ${d.added} ${d.added === 1 ? "position" : "positions"} to “${set}”${d.kept ? `; kept your move in ${d.kept}` : ""}.` : (d.error ?? "That didn't work."));
                    if (res.ok) await onDone();
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                {busy ? "Reading the book…" : set === "main" ? "Preview the lines" : "Add the lines"}
              </Button>
            )}
          </div>
        )}
      </div>
    </Dialog>
  );
}

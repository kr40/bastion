"use client";

import { FileUp } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/Button";

/**
 * A course from a PGN (PLAN-4 phase 38): choose an annotated PGN file (or paste one) and it becomes a
 * course to read with the board, each game a section. The file stays on this computer.
 */
export function AddPgnCourse() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [pgn, setPgn] = useState("");
  const [fileName, setFileName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const choose = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setFileName(file.name);
    setPgn(await file.text());
    if (!title) setTitle(file.name.replace(/\.pgn$/i, "").replace(/[_-]+/g, " "));
  };

  const add = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/courses", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "pgn", title, pgn }) });
      const d = (await res.json()) as { id?: string; games?: number; skipped?: { game: number; why: string }[]; error?: string };
      if (!res.ok || !d.id) throw new Error(d.error ?? "That didn't work.");
      if (d.skipped?.length) setNote(`${d.games} games read. ${d.skipped.length} could not be: game ${d.skipped[0].game}, ${d.skipped[0].why}`);
      router.push(`/learn/my-courses/${d.id}`);
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (!open) {
    return (
      <Button variant="secondary" onClick={() => setOpen(true)} icon={<FileUp aria-hidden className="size-4" />}>
        Add a course from a PGN
      </Button>
    );
  }
  const field = "mt-1 w-full rounded-control border border-line-strong bg-paper px-3 text-body outline-none focus:border-brass";
  return (
    <form
      className="rounded-panel border border-line bg-surface px-5 py-4"
      onSubmit={(e) => {
        e.preventDefault();
        void add();
      }}
    >
      <h2 className="text-h3">A course from a PGN</h2>
      <p className="mt-1 max-w-[65ch] text-small text-ink-soft">
        An annotated PGN (a study you exported, a book sold as PGN, your own analysis) becomes a course: each game is a section, with its comments as text and every move selectable so the board follows. The file is kept on the Bastion host only.
      </p>
      <label className="mt-4 block max-w-md text-small">
        <span className="text-ink-soft">The PGN file</span>
        <input type="file" accept=".pgn,text/plain" onChange={(e) => void choose(e.target.files?.[0])} className="mt-1 block w-full text-small" />
      </label>
      <label className="mt-3 block text-small">
        <span className="text-ink-soft">{fileName ? `Or edit the text (${fileName})` : "Or paste the PGN text"}</span>
        <textarea value={pgn} onChange={(e) => setPgn(e.target.value)} rows={5} spellCheck={false} className={`${field} py-2 font-mono text-caption`} placeholder='[Event "My study"] 1. e4 e5 { a comment } 2. Nf3 ...' />
      </label>
      <label className="mt-3 block max-w-md text-small">
        <span className="text-ink-soft">What to call the course</span>
        <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={100} className={`${field} h-10`} />
      </label>
      {error && (
        <p role="alert" className="mt-3 text-small text-blunder">
          {error}
        </p>
      )}
      {note && <p className="mt-3 text-small text-ink-soft">{note}</p>}
      <div className="mt-4 flex flex-wrap gap-2">
        <Button type="submit" variant="primary" disabled={busy || !title.trim() || !pgn.trim()}>
          {busy ? "Reading the games" : "Make the course"}
        </Button>
        <Button type="button" variant="quiet" onClick={() => setOpen(false)}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

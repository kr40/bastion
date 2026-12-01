"use client";

import { useState } from "react";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import type { Color } from "@/lib/chess/types";
import type { Proposal } from "@/server/deeper";
import { MovePreview } from "./MovePreview";

/**
 * Go deeper (PLAN-3 phase 27): build further lines from a repertoire branch or
 * a lesson, check them with the engine, and show them before anything goes in.
 */
export function DeeperDialog({ side, slug, fromPath, title, onClose, onDone }: { side: Color; slug?: string; fromPath?: string[]; title: string; onClose: () => void; onDone?: () => void }) {
  const [depth, setDepth] = useState(8);
  const [busy, setBusy] = useState(false);
  const [proposals, setProposals] = useState<Proposal[] | null>(null);
  const [result, setResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const build = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/repertoire", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "deeperPreview", side, slug, fromPath, depth }) });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error ?? "That didn't work.");
      setProposals(d.proposals);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const select = "mt-0.5 h-10 w-full rounded-control border border-line-strong bg-surface px-2 text-small text-ink";
  return (
    <Dialog label="Go deeper" onClose={onClose}>
      <div className="max-h-[85vh] overflow-y-auto p-6">
        <h2 className="pr-8 text-h3">Go deeper: {title}</h2>
        {result ? (
          <>
            <p className="mt-3 text-small">{result}</p>
            <p className="mt-1 text-small text-ink-soft">They are in your repertoire now, and come up in Opening review like the rest of it.</p>
            <div className="mt-5 flex flex-wrap justify-end gap-2">
              <ButtonLink href="/train/openings" variant="secondary">
                Drill them now
              </ButtonLink>
              <Button variant="primary" onClick={onClose}>
                Close
              </Button>
            </div>
          </>
        ) : proposals ? (
          <div className="mt-3">
            {proposals.length === 0 ? (
              <p className="text-small text-ink-soft">Nothing new to add at this depth: your repertoire already covers these lines.</p>
            ) : (
              <MovePreview
                side={side}
                proposals={proposals}
                source={(p) => `deeper:${p.source}`}
                onCancel={onClose}
                onApplied={(r) => {
                  setResult(`Added ${r.added} ${r.added === 1 ? "move" : "moves"}${r.replaced ? `, replaced ${r.replaced}` : ""}${r.kept ? `, kept ${r.kept} of yours` : ""}. They come up in your opening review.`);
                  onDone?.();
                }}
              />
            )}
          </div>
        ) : (
          <>
            <p className="mt-1 max-w-[60ch] text-small text-ink-soft">
              Your move comes from your repertoire or the lesson where they have one, then your opening book, then the most played move in your databases, then players at your level. Each new move is checked by the engine and swapped for its own choice if it&apos;s more than half a pawn worse. Your opponent&apos;s common replies branch the lines. You&apos;ll see everything before it&apos;s added.
            </p>
            <label className="mt-4 block max-w-xs text-caption text-ink-soft">
              How deep
              <select value={depth} onChange={(e) => setDepth(Number(e.target.value))} className={select}>
                {[6, 8, 10, 12].map((n) => (
                  <option key={n} value={n}>
                    Up to move {n}
                  </option>
                ))}
              </select>
            </label>
            {error && <p className="mt-3 text-small text-blunder">{error}</p>}
            <div className="mt-5 flex justify-end gap-2">
              <Button variant="quiet" onClick={onClose}>
                Cancel
              </Button>
              <Button variant="primary" disabled={busy} onClick={() => void build()}>
                {busy ? "Building and checking the lines…" : "Build the lines"}
              </Button>
            </div>
          </>
        )}
      </div>
    </Dialog>
  );
}

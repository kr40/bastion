"use client";

import { useState } from "react";
import { MoveText } from "@/components/board/MoveText";
import { Button } from "@/components/ui/Button";
import { moveNumberLabel } from "@/lib/chess/analysis";
import { positionKey } from "@/lib/chess/position";
import type { Color } from "@/lib/chess/types";
import type { Proposal } from "@/server/deeper";
import { GROUP_HEAD } from "@/components/ui/Text";

const SOURCE: Record<string, string> = { lesson: "lesson", book: "book", database: "most played", level: "your level", engine: "engine", repertoire: "yours" };

/**
 * A preview of moves before they go into your repertoire (PLAN-3 phase 27):
 * the new ones with where they came from and why, and the positions where you
 * already have a different move, each with "keep mine" or "take the new one".
 * Nothing is written until you choose Add.
 */
export function MovePreview({
  side,
  proposals,
  source,
  onApplied,
  onCancel,
}: {
  side: Color;
  proposals: Proposal[];
  /** Stored as the moves' source ("book:Performance", "deeper"). */
  source: (p: Proposal) => string;
  onApplied: (r: { added: number; replaced: number; kept: number }) => void;
  onCancel: () => void;
}) {
  const conflicts = proposals.filter((p) => p.existing);
  const fresh = proposals.filter((p) => !p.existing);
  const [take, setTake] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const label = (p: Proposal) => (p.path.length ? moveNumberLabel(p.path.length) : "");

  const apply = async () => {
    setBusy(true);
    try {
      const res = await fetch("/api/repertoire", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "applyMoves", side, moves: proposals.map((p) => ({ fen: p.fen, uci: p.uci, source: source(p) })), take: [...take] }),
      });
      if (res.ok) onApplied(await res.json());
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <p className="text-small">
        {fresh.length} new {fresh.length === 1 ? "move" : "moves"}
        {conflicts.length > 0 ? `, and ${conflicts.length} ${conflicts.length === 1 ? "position" : "positions"} where you already play something else` : ""}. Each new move becomes a review card.
      </p>
      {conflicts.length > 0 && (
        <>
          <h3 className={`mt-4 ${GROUP_HEAD}`}>Where you already have a move</h3>
          <ul className="mt-1 border-t border-line">
            {conflicts.map((p) => {
              const k = positionKey(p.fen);
              const taking = take.has(k);
              return (
                <li key={k} className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-line py-2 text-small">
                  <span className="min-w-0 flex-1">
                    Yours: <MoveText san={p.existing!.san} className="font-semibold" />, new: <MoveText san={p.san} className="font-semibold" />
                    {p.reason && <span className="text-ink-soft"> ({p.reason.replace(/\.$/, "").toLowerCase()})</span>}
                  </span>
                  <span role="radiogroup" aria-label="Which move" className="inline-flex rounded-control border border-line bg-surface-sunk p-0.5">
                    {[false, true].map((t) => (
                      <button
                        key={String(t)}
                        type="button"
                        role="radio"
                        aria-checked={taking === t}
                        onClick={() => setTake((s) => {
                          const n = new Set(s);
                          if (t) n.add(k);
                          else n.delete(k);
                          return n;
                        })}
                        className={`inline-flex h-7 items-center rounded-[5px] px-2.5 text-caption font-semibold transition-colors ${taking === t ? "border border-line-strong/80 bg-surface text-ink shadow-[var(--shadow-xs)]" : "border border-transparent text-ink-soft hover:text-ink"}`}
                      >
                        {t ? "Take the new one" : "Keep mine"}
                      </button>
                    ))}
                  </span>
                </li>
              );
            })}
          </ul>
        </>
      )}
      {fresh.length > 0 && (
        <>
          <h3 className={`mt-4 ${GROUP_HEAD}`}>New moves</h3>
          <ul className="mt-1 max-h-72 overflow-y-auto border-t border-line">
            {fresh.map((p) => (
              <li key={positionKey(p.fen)} className="flex flex-wrap items-baseline gap-x-2 border-b border-line py-1.5 text-small">
                <span className="tabular w-10 shrink-0 text-ink-faint">{label(p)}</span>
                <MoveText san={p.san} className="font-semibold" />
                <span className="text-caption text-ink-soft">{SOURCE[p.source] ?? p.source}</span>
                {p.reason && <span className="min-w-0 flex-1 text-ink-soft">{p.reason}</span>}
              </li>
            ))}
          </ul>
        </>
      )}
      <div className="mt-5 flex justify-end gap-2">
        <Button variant="quiet" onClick={onCancel}>
          Cancel
        </Button>
        <Button variant="primary" disabled={busy || (fresh.length === 0 && take.size === 0)} onClick={() => void apply()}>
          {busy ? "Adding…" : `Add ${fresh.length + take.size} ${fresh.length + take.size === 1 ? "move" : "moves"}`}
        </Button>
      </div>
    </div>
  );
}

"use client";

import { ArrowDownToLine, BookmarkPlus, Check } from "lucide-react";
import Link from "next/link";
import { type ReactNode, useState } from "react";
import { MoveText } from "@/components/board/MoveText";
import { Button } from "@/components/ui/Button";
import type { Color } from "@/lib/chess/types";
import { DeeperDialog } from "./DeeperDialog";

type Result = { added: number; conflicts: { san: string; yours: string }[] };

/**
 * Adds an opening's lesson lines to your repertoire. Gambits have chapters for
 * both sides, so they get one button per side.
 */
export function AddToRepertoire({ slug, sides, children }: { slug: string; sides: Color[]; children?: ReactNode }) {
  const [busy, setBusy] = useState<Color | null>(null);
  const [results, setResults] = useState<Partial<Record<Color, Result | { error: string }>>>({});
  const [deeper, setDeeper] = useState<Color | null>(null);

  const add = async (side: Color) => {
    setBusy(side);
    try {
      const res = await fetch("/api/repertoire", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "addOpening", side, slug }),
      });
      const j = (await res.json()) as Result & { error?: string };
      setResults((r) => ({ ...r, [side]: res.ok ? j : { error: j.error ?? "Couldn't add it." } }));
    } catch {
      setResults((r) => ({ ...r, [side]: { error: "Couldn't reach the app's server." } }));
    } finally {
      setBusy(null);
    }
  };

  const name = (c: Color) => (c === "white" ? "White" : "Black");

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        {sides.map((side) => {
          const r = results[side];
          const done = r && !("error" in r) ? r : null;
          const ok = done !== null && done.conflicts.length === 0;
          const label = ok
            ? "In your repertoire"
            : done
              ? done.added > 0
                ? "Partly added"
                : "Not added"
              : sides.length > 1
                ? `Add to my ${name(side)} repertoire`
                : "Add to my repertoire";
          return (
            <Button
              key={side}
              variant="secondary"
              disabled={busy !== null || done !== null}
              onClick={() => add(side)}
              icon={ok ? <Check aria-hidden className="size-4 text-good" /> : <BookmarkPlus aria-hidden className="size-4" />}
            >
              {label}
            </Button>
          );
        })}
        {sides.map((side) => (
          <Button key={`deeper-${side}`} variant="quiet" onClick={() => setDeeper(side)} icon={<ArrowDownToLine aria-hidden className="size-4" />}>
            {sides.length > 1 ? `Go deeper as ${name(side)}` : "Go deeper"}
          </Button>
        ))}
        {children}
      </div>
      {deeper && <DeeperDialog side={deeper} slug={slug} title="the lesson's lines and beyond" onClose={() => setDeeper(null)} />}
      {sides.map((side) => {
        const r = results[side];
        if (!r) return null;
        if ("error" in r) return <p key={side} className="text-small text-blunder">{r.error}</p>;
        return (
          <p key={side} aria-live="polite" className="max-w-[60ch] text-small text-ink-soft">
            {r.added > 0
              ? `Added ${r.added} ${r.added === 1 ? "move" : "moves"} for ${name(side)}. `
              : r.conflicts.length === 0
                ? "These moves were already in your repertoire. "
                : ""}
            {r.conflicts.length > 0 && (
              <>
                You already play <MoveText san={r.conflicts[0].yours} /> where this opening plays <MoveText san={r.conflicts[0].san} />
                {r.conflicts.length > 1 ? ` (and ${r.conflicts.length - 1} more)` : ""}, so your choice was kept and the lines after it
                weren&apos;t added. You can switch on the prep board.{" "}
              </>
            )}
            <Link href={`/learn/prep/board?side=${side}`} className="font-semibold text-brass-text underline-offset-2 hover:underline">
              Open the prep board
            </Link>
          </p>
        );
      })}
    </div>
  );
}

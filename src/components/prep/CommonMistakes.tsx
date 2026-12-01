"use client";

import { Search } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { moveNumberLabel } from "@/lib/chess/analysis";
import { playUci, positionKey, pvToSan } from "@/lib/chess/position";
import type { Color } from "@/lib/chess/types";
import { lossSentence, shareSentence } from "@/lib/repertoire/common";
import type { CommonMistake } from "@/server/common-mistakes";
import { Why } from "@/components/ui/More";

interface Status {
  running: boolean;
  side: Color | null;
  done: number;
  total: number;
  found: number;
  error: string | null;
}

/** The common mistakes found against one side's repertoire, and the scan that finds them. */
export function useCommonMistakes(side: Color) {
  const [items, setItems] = useState<CommonMistake[]>([]);
  const [status, setStatus] = useState<Status | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let live = true;
    fetch(`/api/repertoire/common?side=${side}`)
      .then((x) => x.json() as Promise<{ items: CommonMistake[]; status: Status }>)
      .then((r) => {
        if (!live) return;
        setItems(r.items);
        setStatus(r.status);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [side, tick]);
  // While a scan runs, check on it every couple of seconds.
  useEffect(() => {
    if (!status?.running) return;
    const t = setTimeout(() => setTick((n) => n + 1), 2000);
    return () => clearTimeout(t);
  }, [status]);
  const start = useCallback(async () => {
    await fetch("/api/repertoire/common", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ side }) });
    setTick((n) => n + 1);
  }, [side]);
  /** By the position where your opponent is to move. */
  const byKey = new Map<string, CommonMistake[]>();
  for (const m of items) byKey.set(m.positionKey, [...(byKey.get(m.positionKey) ?? []), m]);
  return { items, status, start, byKey };
}

/** "7% of club players in your databases play 4…Nxe4 here. The engine rates it 1.5 pawns worse than the best reply. 5.Re1 punishes it." */
export function CommonMistakeLine({ m, side }: { m: CommonMistake; side: Color }) {
  const ply = m.path ? m.path.length : null;
  const label = ply !== null ? moveNumberLabel(ply) : "";
  const after = playUci(m.fen, m.replyUci);
  const answer = after ? pvToSan(after, m.refutation, 3) : [];
  return (
    <span>
      {shareSentence(m.share, m.source, m.replySan, label)} {lossSentence(m.loss)}{" "}
      {answer.length > 0 && (
        <>
          Punish it with <b>{ply !== null ? moveNumberLabel(ply + 1) : ""}{answer[0]}</b>
          {answer.length > 1 ? ` (then ${answer.slice(1).join(" ")})` : ""}.{" "}
        </>
      )}
      {after && (
        <Link href={`/learn/prep/board?side=${side}&fen=${encodeURIComponent(after)}`} className="font-semibold text-brass-text underline-offset-2 hover:underline">
          Prep board
        </Link>
      )}
    </span>
  );
}

/** The section on the repertoire page: find them, then the list. */
export function CommonMistakesPanel({ side, data, empty }: { side: Color; data: ReturnType<typeof useCommonMistakes>; empty: boolean }) {
  const { items, status, start } = data;
  const running = status?.running && status.side === side;
  return (
    <section aria-labelledby="common-heading">
      {/* One line says what this is; how it is counted is behind the "?". */}
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
        <h2 id="common-heading" className="text-h3">
          Common mistakes against your lines
        </h2>
        <Why label="About the common mistakes">
          Replies people at your level often play (at least 5% of the time) that the engine says lose a pawn or more, with the move that punishes each. The numbers come from your own opponents first, then club-level games in your databases, then Lichess at your rating if you&apos;ve saved a token, then Maia&apos;s prediction for your rating if it&apos;s set up.
        </Why>
        <span className="flex-1" />
        {!empty && (
          <Button variant="secondary" className="h-9" disabled={!!status?.running} onClick={start} icon={<Search aria-hidden className="size-4" />}>
            {running ? `Checking ${status!.done} of ${status!.total}…` : items.length ? "Check again" : "Find them"}
          </Button>
        )}
      </div>
      <p className="mt-1 max-w-[70ch] text-small text-ink-soft">
        Moves your opponents often get wrong, and how to punish each. They also join{" "}
        <Link href="/train/punish" className="font-semibold text-brass-text underline-offset-2 hover:underline">
          Punish their mistakes
        </Link>
        .
      </p>
      {status?.error && <p className="mt-2 text-small text-blunder">{status.error}</p>}
      {running && <p className="mt-2 text-small text-ink-soft">Found {status!.found} so far. Each position is checked by the engine at depth 20, so this takes a few minutes.</p>}
      {items.length > 0 ? (
        <ul className="mt-3 border-t border-line">
          {items.map((m) => (
            <li key={m.id} className="border-b border-line py-2 text-small">
              <CommonMistakeLine m={m} side={side} />
            </li>
          ))}
        </ul>
      ) : (
        !running && !empty && status && <p className="mt-3 text-small text-ink-soft">None found yet. Choose Find them to check your lines.</p>
      )}
    </section>
  );
}

/** The key of the position after your repertoire move, where common mistakes are filed. */
export const keyAfter = (fen: string, uci: string) => {
  const f = playUci(fen, uci);
  return f ? positionKey(f) : null;
};

"use client";

import { masterGameHref } from "@/lib/openings/master-game";
import { ExternalLink, Microscope } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { MoveText } from "@/components/board/MoveText";
import type { Color } from "@/lib/chess/types";
import { GROUP_HEAD } from "@/components/ui/Text";

interface Move {
  uci: string;
  san: string;
  white: number;
  draws: number;
  black: number;
}
interface Data {
  white: number;
  draws: number;
  black: number;
  moves: Move[];
  topGames: { id: string; winner: "white" | "black" | null; white: { name: string; rating: number }; black: { name: string; rating: number }; year: number }[];
}
type Resp = { ok: true; data: Data } | { ok: false; reason: string; message: string };

const total = (d: { white: number; draws: number; black: number }) => d.white + d.draws + d.black;
/** Score for a side: wins plus half the draws. */
const score = (d: { white: number; draws: number; black: number }, side: Color) =>
  total(d) === 0 ? 0 : Math.round((((side === "white" ? d.white : d.black) + d.draws / 2) / total(d)) * 100);

function ResultBar({ d }: { d: { white: number; draws: number; black: number } }) {
  const t = total(d) || 1;
  const pct = (n: number) => `${(n / t) * 100}%`;
  return (
    <div
      className="flex h-2.5 overflow-hidden rounded-full"
      role="img"
      aria-label={`White won ${Math.round((d.white / t) * 100)}%, draws ${Math.round((d.draws / t) * 100)}%, Black won ${Math.round((d.black / t) * 100)}%`}
    >
      <span style={{ width: pct(d.white), background: "var(--eval-white)" }} className="border-y border-l border-line-strong" />
      <span style={{ width: pct(d.draws), background: "var(--ink-faint)" }} />
      <span style={{ width: pct(d.black), background: "var(--eval-black)" }} />
    </div>
  );
}

function useExplorer(db: "masters" | "lichess", fen: string) {
  const [r, setR] = useState<Resp | null>(null);
  useEffect(() => {
    fetch(`/api/explorer?db=${db}&fen=${encodeURIComponent(fen)}`)
      .then((res) => res.json() as Promise<Resp>)
      .then(setR)
      .catch(() => setR({ ok: false, reason: "unavailable", message: "Couldn't reach the opening explorer." }));
  }, [db, fen]);
  return r;
}

function Block({ title, r, side, note }: { title: string; r: Resp | null; side: Color; note?: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <h3 className={GROUP_HEAD}>{title}</h3>
      {!r ? (
        <div className="mt-3 flex flex-col gap-2" aria-busy aria-label="Loading">
          <div className="skeleton h-2.5 w-full" />
          <div className="skeleton h-4 w-2/3" />
        </div>
      ) : !r.ok ? (
        <p className="mt-2 text-small text-ink-soft">{note ?? r.message}</p>
      ) : total(r.data) === 0 ? (
        <p className="mt-2 text-small text-ink-soft">No games reach this position.</p>
      ) : (
        <>
          <p className="mt-1 text-small text-ink-soft">
            Scores <span className="font-semibold text-ink">{score(r.data, side)}%</span> for {side === "white" ? "White" : "Black"} across{" "}
            {total(r.data).toLocaleString("en-US")} games
          </p>
          <div className="mt-2">
            <ResultBar d={r.data} />
          </div>
          <p className="mt-4 text-caption text-ink-soft">Most common next moves</p>
          <ul className="mt-1">
            {r.data.moves
              .filter((m) => total(m) / total(r.data) >= 0.01)
              .slice(0, 4)
              .map((m) => (
              <li key={m.uci} className="flex items-center gap-3 border-b border-line py-1.5 text-small last:border-0">
                <span className="w-14 font-semibold">
                  <MoveText san={m.san} />
                </span>
                <span className="tabular w-12 text-ink-soft">{Math.round((total(m) / total(r.data)) * 100)}%</span>
                <span className="min-w-0 flex-1">
                  <ResultBar d={m} />
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

/** How the opening does in practice: masters, and players near your rating. */
export function OpeningStats({ fen, side }: { fen: string; side: Color }) {
  const masters = useExplorer("masters", fen);
  const level = useExplorer("lichess", fen);
  return (
    <div className="grid gap-8 sm:grid-cols-2">
      <Block title="Players at your level" r={level} side={side} note={
        level && !level.ok && level.reason === "needs-token" ? (
          <>
            See how this scores for players near your rating: add a free Lichess token in{" "}
            <Link href="/settings" className="font-semibold text-brass-text underline-offset-2 hover:underline">
              Settings
            </Link>
            .
          </>
        ) : undefined
      } />
      <Block title="Masters" r={masters} side={side} />
    </div>
  );
}

/** A few strong games that reached this position. */
export function ModelGames({ fen }: { fen: string }) {
  const r = useExplorer("masters", fen);
  if (!r) return <div className="skeleton h-24 w-full" aria-busy aria-label="Loading games" />;
  if (!r.ok || r.data.topGames.length === 0) {
    return <p className="text-small text-ink-soft">{!r.ok ? r.message : "No master games reach this exact position."}</p>;
  }
  return (
    <ul className="border-t border-line">
      {r.data.topGames.slice(0, 4).map((g) => (
        <li key={g.id} className="border-b border-line">
          <Link href={masterGameHref(g.id)} className="flex items-center gap-3 px-1 py-3 hover:bg-surface-sunk">
            <span className="min-w-0 flex-1">
              <span className="block truncate text-small font-semibold">
                {g.white.name} vs {g.black.name}
              </span>
              <span className="block text-caption text-ink-soft">
                {g.year ? `${g.year}, ` : ""}
                {g.winner === "white" ? "White won" : g.winner === "black" ? "Black won" : "draw"}
              </span>
            </span>
            <Microscope aria-hidden className="size-4 text-ink-faint" />
          </Link>
        </li>
      ))}
      <li className="pt-2 text-caption text-ink-faint">
        <a href="https://lichess.org/analysis" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 hover:text-ink">
          Statistics and games from the Lichess opening explorer
          <ExternalLink aria-hidden className="size-3" />
        </a>
      </li>
    </ul>
  );
}

"use client";

import { ExternalLink } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { MoveText } from "@/components/board/MoveText";
import { ScoreBar } from "@/components/ui/OutcomeBar";

interface RefMove {
  uci: string;
  san: string;
  white: number;
  draws: number;
  black: number;
  avgElo: number | null;
  lastYear: number | null;
}
interface RefGame {
  db: number;
  id: number;
  white: string;
  black: string;
  whiteElo: number | null;
  blackElo: number | null;
  result: string;
  year: number | null;
  event: string;
  ply: number;
}
interface Lookup {
  total: number;
  exact: boolean;
  moves: RefMove[];
  games: RefGame[];
  ms: number;
  databases: number;
}

const fmt = new Intl.NumberFormat("en-GB");
const sum = (m: { white: number; draws: number; black: number }) => m.white + m.draws + m.black;

/** True while the element is on screen (a hidden tab isn't). */
function useVisible(ref: React.RefObject<HTMLElement | null>) {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting));
    io.observe(el);
    return () => io.disconnect();
  }, [ref]);
  return visible;
}

const Bar = ({ m }: { m: { white: number; draws: number; black: number } }) => (
  <ScoreBar white={m.white} draws={m.draws} black={m.black} />
);

/**
 * Your reference databases at the position on the board: every move played
 * here with its results, average rating and the last year it was seen, and
 * the strongest games that reached it. Follows the board as you step through.
 */
export function ReferencePanel({ fen, onPlay }: { fen: string; onPlay: (uci: string) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const visible = useVisible(box);
  const [data, setData] = useState<{ fen: string; r: Lookup } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const latest = useRef(fen);

  useEffect(() => {
    latest.current = fen;
    if (!visible) return;
    // Wait for the board to settle, so holding an arrow key doesn't start a search per move.
    const t = setTimeout(() => {
      fetch(`/api/databases?position=${encodeURIComponent(fen)}&supersede=1`)
        .then(async (res) => {
          const j = await res.json();
          if (latest.current !== fen) return;
          if (!res.ok) {
            if (j.error !== "superseded") setError(j.error ?? "The search didn't work.");
            return;
          }
          setError(null);
          setData({ fen, r: j as Lookup });
        })
        .catch(() => {});
    }, 180);
    return () => clearTimeout(t);
  }, [fen, visible]);

  const r = data?.r;
  const stale = data?.fen !== fen;

  return (
    <div ref={box} aria-busy={stale} className="min-h-24">
      {!r ? (
        error ? (
          <p className="py-3 text-small text-blunder">{error}</p>
        ) : (
          <div className="skeleton mt-2 h-24 w-full rounded-control" aria-busy aria-label="Looking through your databases" />
        )
      ) : r.databases === 0 ? (
        <p className="py-3 text-small text-ink-soft">
          No reference databases yet.{" "}
          <Link href="/games/databases" className="font-semibold text-brass-text underline-offset-2 hover:underline">
            Add a PGN collection
          </Link>{" "}
          to see what strong players chose here.
        </p>
      ) : (
        <div className={stale ? "opacity-60 transition-opacity" : undefined}>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className="tabular text-small" aria-live="polite">
              <span className="font-semibold">
                {r.exact ? "" : "About "}
                {fmt.format(r.total)} {r.total === 1 ? "game" : "games"}
              </span>
              <span className="text-ink-faint"> ({Math.round(r.ms)} ms)</span>
            </p>
            {r.total > 0 && (
              <Link href={`/games/databases/report?fen=${encodeURIComponent(fen)}`} className="text-small font-semibold text-brass-text underline-offset-2 hover:underline">
                Opening report
              </Link>
            )}
          </div>
          {error && <p className="text-small text-blunder">{error}</p>}
          {r.moves.length > 0 && (
            <div className="mt-2 overflow-hidden rounded-panel border border-line bg-surface">
              <table className="w-full text-small">
                <thead>
                  <tr className="border-b border-line bg-surface-sunk/60 text-caption text-ink-soft">
                    <th scope="col" className="py-1.5 pl-2.5 text-left font-semibold">
                      Move
                    </th>
                    <th scope="col" className="py-1.5 text-right font-semibold">
                      Games
                    </th>
                    <th scope="col" className="w-[32%] py-1.5 pl-5 text-left font-semibold">
                      White, draw, Black
                    </th>
                    <th scope="col" className="py-1.5 text-right font-semibold" title="Average rating of the players">
                      Avg
                    </th>
                    <th scope="col" className="py-1.5 pr-2.5 text-right font-semibold" title="Last year it was played">
                      Last
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {r.moves.slice(0, 12).map((m) => (
                    <tr key={m.uci} className="transition-colors hover:bg-surface-sunk">
                      <td className="py-0.5 pl-1.5">
                        <button type="button" onClick={() => onPlay(m.uci)} className="rounded-[4px] px-1.5 py-1 font-semibold hover:bg-surface-sunk">
                          <MoveText san={m.san} />
                        </button>
                      </td>
                      <td className="tabular py-0.5 text-right">{fmt.format(sum(m))}</td>
                      <td className="py-0.5 pl-5">
                        <Bar m={m} />
                      </td>
                      <td className="tabular py-0.5 text-right text-ink-soft">{m.avgElo ?? ""}</td>
                      <td className="tabular py-0.5 pr-2.5 text-right text-ink-soft">{m.lastYear ?? ""}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {r.games.length > 0 && (
            <div className="mt-4">
              <p className="text-caption text-ink-soft">Strongest games that reached this position</p>
              <ul className="mt-1 flex flex-col">
                {r.games.slice(0, 25).map((g) => (
                  <li key={`${g.db}-${g.id}`}>
                    <a
                      href={`/analysis?ref=${g.db}-${g.id}&ply=${g.ply}`}
                      target="_blank"
                      rel="noopener"
                      className="group grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3 rounded-control px-1.5 py-1 text-small hover:bg-surface-sunk"
                      title={`${g.event}. Opens in a new tab at this position.`}
                    >
                      <span className="min-w-0 truncate">
                        <span className="font-semibold">{g.white}</span>
                        {g.whiteElo ? <span className="tabular text-ink-soft"> {g.whiteElo}</span> : null}
                        <span className="text-ink-faint"> vs </span>
                        <span className="font-semibold">{g.black}</span>
                        {g.blackElo ? <span className="tabular text-ink-soft"> {g.blackElo}</span> : null}
                      </span>
                      <span className="tabular flex items-center gap-2 text-ink-soft">
                        {g.result === "1/2-1/2" ? "½-½" : g.result}
                        <span>{g.year ?? ""}</span>
                        <ExternalLink aria-hidden className="size-3.5 opacity-0 group-hover:opacity-100" />
                      </span>
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {r.total === 0 && <p className="py-2 text-small text-ink-soft">No game in your databases reaches this position.</p>}
        </div>
      )}
    </div>
  );
}

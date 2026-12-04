"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { playerHref } from "./PlayerView";
import { GROUP_HEAD } from "@/components/ui/Text";

interface Score {
  games: number;
  wins: number;
  draws: number;
  losses: number;
  score: number;
}
interface Page {
  found: boolean;
  name: string;
  total: Score;
  peak: { rating: number; date: string } | null;
  ratingHistory: { month: string; rating: number }[];
}
interface Game {
  db: number;
  id: number;
  white: string;
  black: string;
  whiteElo: number | null;
  blackElo: number | null;
  result: string;
  date: string;
  event: string;
}

const COLOURS = ["var(--brass)", "#5f97d4"];

/** Two rating curves on one chart, by month (two series, so a legend names them). */
function TwoCurves({ a, b, names }: { a: Page["ratingHistory"]; b: Page["ratingHistory"]; names: [string, string] }) {
  const all = [...a, ...b];
  const months = [...new Set(all.map((p) => p.month))].sort();
  if (months.length < 2) return <p className="text-small text-ink-soft">Not enough rated games to draw their ratings.</p>;
  const min = Math.min(...all.map((p) => p.rating));
  const max = Math.max(...all.map((p) => p.rating));
  const w = 720;
  const h = 220;
  const x = (m: string) => 30 + (months.indexOf(m) / (months.length - 1)) * (w - 40);
  const y = (r: number) => 10 + (1 - (r - min) / Math.max(1, max - min)) * (h - 30);
  const path = (pts: Page["ratingHistory"]) => pts.map((p, i) => `${i ? "L" : "M"}${x(p.month).toFixed(1)},${y(p.rating).toFixed(1)}`).join(" ");
  return (
    <figure>
      <svg viewBox={`0 0 ${w} ${h}`} className="w-full" role="img" aria-label={`Ratings of ${names[0]} and ${names[1]} from ${months[0]} to ${months.at(-1)}`}>
        {[min, Math.round((min + max) / 2), max].map((r) => (
          <g key={r}>
            <line x1={30} x2={w - 10} y1={y(r)} y2={y(r)} stroke="var(--line)" strokeWidth={1} />
            <text x={0} y={y(r) + 4} fontSize={11} fill="var(--ink-faint)">
              {r}
            </text>
          </g>
        ))}
        {[a, b].map((pts, i) => (
          <path key={i} d={path(pts)} fill="none" stroke={COLOURS[i]} strokeWidth={2} strokeLinejoin="round" />
        ))}
        <text x={30} y={h - 2} fontSize={11} fill="var(--ink-faint)">
          {months[0]}
        </text>
        <text x={w - 10} y={h - 2} fontSize={11} fill="var(--ink-faint)" textAnchor="end">
          {months.at(-1)}
        </text>
      </svg>
      <figcaption className="mt-1 flex gap-4 text-caption text-ink-soft">
        {names.map((n, i) => (
          <span key={n} className="inline-flex items-center gap-1.5">
            <span aria-hidden className="h-0.5 w-4 rounded" style={{ background: COLOURS[i] }} />
            {n}
          </span>
        ))}
      </figcaption>
    </figure>
  );
}

export function CompareView({ a, b }: { a: string; b: string }) {
  const router = useRouter();
  const [pages, setPages] = useState<[Page | null, Page | null]>([null, null]);
  const [h2h, setH2h] = useState<{ score: Score; games: Game[] } | null>(null);
  const [other, setOther] = useState(b);
  // Opened from the Compare tab, the page has no first player yet: it asks for both.
  const [first, setFirst] = useState(a);

  useEffect(() => {
    if (!a || !b) return;
    let live = true;
    Promise.all(
      [a, b].map((n) =>
        fetch(`/api/players?name=${encodeURIComponent(n)}`)
          .then((r) => (r.ok ? r.json() : null))
          .then((j) => (j?.page?.found ? (j.page as Page) : null))
          .catch(() => null),
      ),
    )
      .then((p) => {
        if (live) setPages([p[0], p[1]]);
      })
      .catch(() => {});
    fetch(`/api/players?a=${encodeURIComponent(a)}&b=${encodeURIComponent(b)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (live && d) setH2h(d);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [a, b]);

  return (
    <div className="mt-6">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (first.trim() && other.trim()) router.push(`/games/players/compare?a=${encodeURIComponent(first.trim())}&b=${encodeURIComponent(other.trim())}`);
        }}
        className="flex flex-wrap items-end gap-2"
      >
        {a ? (
          <p className="text-small">
            <Link href={playerHref(a)} className="font-semibold hover:underline">
              {a}
            </Link>{" "}
            <span className="text-ink-soft">against</span>
          </p>
        ) : (
          <>
            <input value={first} onChange={(e) => setFirst(e.target.value)} aria-label="First player" placeholder="A player, exactly as in the games" className="h-9 w-72 rounded-control border border-line-strong bg-paper px-2.5 text-small outline-none focus:border-brass" />
            <span className="pb-2 text-small text-ink-soft">against</span>
          </>
        )}
        <input value={other} onChange={(e) => setOther(e.target.value)} aria-label="Second player" placeholder="Another player, exactly as in the games" className="h-9 w-72 rounded-control border border-line-strong bg-paper px-2.5 text-small outline-none focus:border-brass" />
        <Button type="submit" variant="secondary">
          Compare
        </Button>
      </form>

      {b && (
        <>
          <dl className="mt-6 grid grid-cols-3 items-end gap-4 border-y border-line py-4 text-center">
            {[0, 1].map((i) => (
              <div key={i} className={i === 1 ? "order-3" : ""}>
                <dt className="truncate font-semibold">{pages[i]?.name ?? [a, b][i]}</dt>
                <dd className="tabular text-small text-ink-soft">
                  {pages[i] ? `${pages[i]!.total.games} games, peak ${pages[i]!.peak?.rating ?? "–"}` : "No games found"}
                </dd>
              </div>
            ))}
            <div className="order-2">
              <dt className="text-caption text-ink-soft">Head to head</dt>
              <dd className="tabular font-display text-h2">{h2h ? `${h2h.score.wins + h2h.score.draws / 2} – ${h2h.score.losses + h2h.score.draws / 2}` : "…"}</dd>
              {h2h && (
                <dd className="text-caption text-ink-soft">
                  {h2h.score.games} games: +{h2h.score.wins} ={h2h.score.draws} −{h2h.score.losses}
                </dd>
              )}
            </div>
          </dl>
          {pages[0] && pages[1] && (
            <section className="mt-6">
              <h2 className={GROUP_HEAD}>Ratings in their games</h2>
              <div className="mt-2">
                <TwoCurves a={pages[0].ratingHistory} b={pages[1].ratingHistory} names={[pages[0].name, pages[1].name]} />
              </div>
            </section>
          )}
          {h2h && h2h.games.length > 0 && (
            <section className="mt-6">
              <h2 className={GROUP_HEAD}>Their games</h2>
              <ul className="mt-2">
                {h2h.games.map((g) => (
                  <li key={`${g.db}-${g.id}`}>
                    <Link href={`/analysis?ref=${g.db}-${g.id}`} className="flex items-baseline justify-between gap-3 border-t border-line px-1 py-1.5 text-small hover:bg-surface-sunk">
                      <span className="min-w-0 truncate">
                        <span className="font-semibold">{g.white}</span> {g.whiteElo ?? ""} <span className="text-ink-faint">vs</span> <span className="font-semibold">{g.black}</span> {g.blackElo ?? ""}
                        <span className="text-ink-faint"> {g.event === "?" ? "" : g.event}</span>
                      </span>
                      <span className="tabular shrink-0 text-ink-soft">
                        {g.result === "1/2-1/2" ? "½-½" : g.result}, {g.date.slice(0, 4)}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </div>
  );
}

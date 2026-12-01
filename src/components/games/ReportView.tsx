"use client";

import { RunMove } from "@/components/board/RunMove";
import { playerHref } from "@/components/players/PlayerView";
import Link from "next/link";
import { Board } from "@/components/board/Board";
import { MoveText } from "@/components/board/MoveText";
import { ScoreBar } from "@/components/ui/OutcomeBar";
import { Workspace } from "@/components/workspace/Workspace";
import { moveNumberLabel } from "@/lib/chess/analysis";
import type { OpeningReport } from "@/server/refdb";
import { GROUP_HEAD } from "@/components/ui/Text";

const fmt = new Intl.NumberFormat("en-GB");
type Wdb = { white: number; draws: number; black: number };
const games = (m: Wdb) => m.white + m.draws + m.black;
/** White's score in percent. */
const score = (m: Wdb) => (games(m) ? Math.round(((m.white + m.draws / 2) / games(m)) * 100) : 0);

const Bar = ({ m }: { m: Wdb }) => <ScoreBar white={m.white} draws={m.draws} black={m.black} />;

/** Games per year as thin columns; hover a year for its numbers. The rating table below carries the same kind of data as text. */
function YearChart({ years }: { years: OpeningReport["byYear"] }) {
  if (years.length < 2) return null;
  const max = Math.max(...years.map((y) => y.games));
  const first = years[0].year;
  const last = years[years.length - 1].year;
  const span = last - first + 1;
  const byYear = new Map(years.map((y) => [y.year, y]));
  return (
    <figure>
      <figcaption className="text-caption text-ink-soft">Games per year</figcaption>
      <div className="mt-2 flex h-28 items-end gap-px" role="img" aria-label={`Games per year from ${first} to ${last}; the most in one year was ${fmt.format(max)}.`}>
        {Array.from({ length: span }, (_, i) => {
          const y = byYear.get(first + i);
          return (
            <span key={i} className="group relative flex h-full min-w-0 flex-1 items-end">
              <span className="block w-full rounded-t-[2px] bg-brass/80 group-hover:bg-brass" style={{ height: y ? `${Math.max(2, (y.games / max) * 100)}%` : 0 }} />
              {y && (
                <span className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1 hidden -translate-x-1/2 whitespace-nowrap rounded-control border border-line-strong bg-surface px-2 py-1 text-caption shadow-[var(--shadow-popover)] group-hover:block">
                  {y.year}: {fmt.format(y.games)} games, White {score(y)}%
                </span>
              )}
            </span>
          );
        })}
      </div>
      <div className="tabular mt-1 flex justify-between text-caption text-ink-faint">
        <span>{first}</span>
        <span>{last}</span>
      </div>
    </figure>
  );
}

export function ReportView({ fen, report, ply }: { fen: string; report: OpeningReport; ply: number }) {
  const r = report;
  const lines = (
    <div className="flex flex-col gap-5">
      <section aria-labelledby="lines-heading">
        <h2 id="lines-heading" className={GROUP_HEAD}>
          Main lines
        </h2>
        <ul className="mt-2 flex flex-col">
          {r.lines.map((l, i) => (
            <li key={i} className="grid grid-cols-[minmax(0,1fr)_4.5rem_6rem] items-center gap-3 border-t border-line py-1.5 text-small">
              <span className="min-w-0">
                {l.moves.map((san, k) => {
                  const label = moveNumberLabel(ply + k);
                  return (
                    <RunMove key={k} label={(k === 0 || label.endsWith(".")) && label} san={san} className={k === 0 ? "font-semibold" : undefined} />
                  );
                })}
              </span>
              <span className="tabular text-right text-ink-soft">{fmt.format(games(l.first))}</span>
              <Bar m={l.first} />
            </li>
          ))}
        </ul>
      </section>
      <section aria-labelledby="moves-heading">
        <h2 id="moves-heading" className={GROUP_HEAD}>
          Every move played here
        </h2>
        <div className="mt-2 overflow-hidden rounded-panel border border-line bg-surface">
          <table className="w-full text-small">
            <thead>
              <tr className="border-b border-line bg-surface-sunk/60 text-caption text-ink-soft">
                <th scope="col" className="py-2 pl-3 text-left font-semibold">
                  Move
                </th>
                <th scope="col" className="py-2 text-right font-semibold">
                  Games
                </th>
                <th scope="col" className="py-2 text-right font-semibold">
                  White
                </th>
                <th scope="col" className="w-[28%] py-2 pl-3 text-left font-semibold">
                  <span className="sr-only">Results</span>
                </th>
                <th scope="col" className="py-2 text-right font-semibold">
                  Avg
                </th>
                <th scope="col" className="py-2 pr-3 text-right font-semibold">
                  Last
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {r.moves.map((m) => (
                <tr key={m.uci} className="transition-colors hover:bg-surface-sunk">
                  <td className="py-1.5 pl-3 font-semibold">
                    <MoveText san={m.san} />
                  </td>
                  <td className="tabular py-1.5 text-right">{fmt.format(games(m))}</td>
                  <td className="tabular py-1.5 text-right text-ink-soft">{score(m)}%</td>
                  <td className="py-1.5 pl-3">
                    <Bar m={m} />
                  </td>
                  <td className="tabular py-1.5 text-right text-ink-soft">{m.avgElo ?? ""}</td>
                  <td className="tabular py-1.5 pr-3 text-right text-ink-soft">{m.lastYear ?? ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );

  const time = (
    <div className="flex flex-col gap-6">
      <YearChart years={r.byYear} />
      <section aria-labelledby="rating-heading">
        <h2 id="rating-heading" className={GROUP_HEAD}>
          By average rating
        </h2>
        <div className="mt-2 overflow-hidden rounded-panel border border-line bg-surface">
          <table className="w-full text-small">
            <thead>
              <tr className="border-b border-line bg-surface-sunk/60 text-caption text-ink-soft">
                <th scope="col" className="py-2 pl-3 text-left font-semibold">
                  Rating
                </th>
                <th scope="col" className="py-2 text-right font-semibold">
                  Games
                </th>
                <th scope="col" className="py-2 text-right font-semibold">
                  White
                </th>
                <th scope="col" className="w-2/5 py-2 pl-3 pr-3 text-left font-semibold">
                  <span className="sr-only">Results</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {r.byRating.map((b) => (
                <tr key={b.from} className="transition-colors hover:bg-surface-sunk">
                  <td className="tabular py-1.5 pl-3">{b.from <= 1200 ? "Under 1400" : b.from >= 2600 ? "2600 and up" : `${b.from} to ${b.from + 199}`}</td>
                  <td className="tabular py-1.5 text-right">{fmt.format(b.games)}</td>
                  <td className="tabular py-1.5 text-right text-ink-soft">{score(b)}%</td>
                  <td className="py-1.5 pl-3 pr-3">
                    <Bar m={b} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );

  const players = (
    <section aria-labelledby="players-heading">
      <h2 id="players-heading" className={GROUP_HEAD}>
        Who plays it
      </h2>
      {r.sample < r.total && <p className="text-caption text-ink-soft">Among the {fmt.format(r.sample)} highest-rated games.</p>}
      <div className="mt-2 overflow-hidden rounded-panel border border-line bg-surface">
        <table className="w-full text-small">
          <thead>
            <tr className="border-b border-line bg-surface-sunk/60 text-caption text-ink-soft">
              <th scope="col" className="py-2 pl-3 text-left font-semibold">
                Player
              </th>
              <th scope="col" className="py-2 text-right font-semibold">
                Games
              </th>
              <th scope="col" className="py-2 text-right font-semibold">
                Score
              </th>
              <th scope="col" className="py-2 pr-3 text-right font-semibold">
                Best rating
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {r.players.map((p) => (
              <tr key={p.name} className="transition-colors hover:bg-surface-sunk">
                <td className="max-w-[14rem] truncate py-1.5 pl-3 font-semibold">
                  <Link href={playerHref(p.name)} className="hover:underline">
                    {p.name}
                  </Link>
                </td>
                <td className="tabular py-1.5 text-right">{fmt.format(p.games)}</td>
                <td className="tabular py-1.5 text-right">{p.score}%</td>
                <td className="tabular py-1.5 pr-3 text-right text-ink-soft">{p.rating ?? ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );

  return (
    <Workspace
      storageKey="report"
      board={<Board fen={fen} label="The position this report is about." sound={false} />}
      back={{ href: "/games/databases", label: "Databases" }}
      title="Opening report"
      meta={
        <>
          {fmt.format(r.total)} games, White scores {score(r)}%. <span className="text-ink-faint">({r.ms < 1000 ? `${Math.round(r.ms)} ms` : `${(r.ms / 1000).toFixed(1)} s`})</span>
        </>
      }
      actions={
        <Link href={`/analysis?fen=${encodeURIComponent(fen)}`} className="text-small font-semibold text-brass-text underline-offset-2 hover:underline">
          Analyze
        </Link>
      }
      top={<Bar m={r} />}
      tabs={[
        { id: "lines", label: "Lines", content: lines },
        { id: "time", label: "Years and ratings", content: time },
        { id: "players", label: "Players", content: players, badge: r.players.length || undefined },
      ]}
    />
  );
}

"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { BackLink } from "@/components/ui/BackLink";
import { PageHeader } from "@/components/ui/PageHeader";
import type { Crosstable, EventGame } from "@/lib/chess/crosstable";

interface Page {
  name: string;
  year: number;
  db: number;
  site: string | null;
  from: string | null;
  to: string | null;
  avgElo: number | null;
  games: (EventGame & { eco: string | null; plies: number })[];
  truncated: boolean;
  table: Crosstable;
  ms: number;
}

const pts = (n: number) => (Number.isInteger(n) ? String(n) : `${Math.floor(n) || ""}½`);
const dateText = (d: string | null) => (d ? d.replace(/\.\?\?/g, "") : "");
const playerHref = (name: string) => `/games/players/${encodeURIComponent(name)}`;
const resultText = (r: string) => (r === "1/2-1/2" ? "½–½" : r === "1-0" ? "1–0" : r === "0-1" ? "0–1" : r);

/** A tournament: standings, cross-table (round robin) or round-by-round table (Swiss), and the games. */
export function EventView() {
  const p = useSearchParams();
  const db = p.get("db");
  const name = p.get("name") ?? "";
  const year = p.get("year") ?? "0";
  const [state, setState] = useState<{ kind: "busy" } | { kind: "error"; message: string } | { kind: "done"; page: Page }>({ kind: "busy" });
  const [allGames, setAllGames] = useState(false);

  useEffect(() => {
    if (!db || !name) return;
    let live = true;
    fetch(`/api/events?db=${db}&year=${year}&name=${encodeURIComponent(name)}`)
      .then(async (r) => {
        const d = await r.json();
        if (!live) return;
        setState(r.ok ? { kind: "done", page: d } : { kind: "error", message: d.error ?? "Couldn't open that event." });
      })
      .catch(() => live && setState({ kind: "error", message: "Couldn't reach the app's server." }));
    return () => {
      live = false;
    };
  }, [db, name, year]);

  const back = <BackLink href="/games/events" label="Events" />;
  if (!db || !name)
    return (
      <div>
        <PageHeader
          back={back}
          title="Event"
          meta="Choose a tournament from the Events list to see its standings and games."
        />
      </div>
    );
  if (state.kind === "busy")
    return (
      <div>
        {back}
        <div className="skeleton mt-4 h-10 w-2/3" />
        <div className="skeleton mt-6 h-72 w-full" />
      </div>
    );
  if (state.kind === "error")
    return (
      <div>
        {back}
        <p className="mt-6 text-body text-blunder">{state.message}</p>
      </div>
    );
  const e = state.page;
  const t = e.table;
  const playoffIds = new Set(t.playoff.map((g) => g.id));
  const mainGames = e.games.filter((g) => !playoffIds.has(g.id));
  const shownGames = allGames ? mainGames : mainGames.slice(0, 300);

  return (
    <div>
      <PageHeader
        back={back}
        title={e.name}
        meta={
          <>
            {[e.site, e.from && e.to && e.from !== e.to ? `${dateText(e.from)} to ${dateText(e.to)}` : dateText(e.from) || e.year, `${e.games.length.toLocaleString("en-US")} games`, `${t.standings.length} players`, e.avgElo ? `average rating ${e.avgElo}` : null]
              .filter(Boolean)
              .join(", ")}
            <span className="text-ink-faint"> ({e.ms} ms)</span>
          </>
        }
      />
      {e.truncated && <p className="mt-2 text-small text-inaccuracy">This event has more than 5,000 games; only the first 5,000 are shown and counted.</p>}

      {t.kind === "knockout" && t.knockout && (
        <section aria-labelledby="knockout" className="mt-8">
          <h2 id="knockout" className="text-h3">
            Knockout
          </h2>
          <p className="mt-1 text-small text-ink-soft">
            Each round, players met one opponent in a match of one or more games (tiebreaks included); the winner went through.{" "}
            {(() => {
              const final = t.knockout.at(-1)!.matches.filter((m) => !m.third);
              const champ = final.length === 1 ? final[0].winner : null;
              return champ ? `Won by ${champ}.` : "";
            })()}
          </p>
          <div className="mt-3 flex flex-col gap-6">
            {[...t.knockout].reverse().map((r, i, list) => {
              const left = list.length - i;
              const real = r.matches.filter((m) => !m.third).length;
              const name = real === 1 ? (r.matches.length > 1 ? "Final, and the match for third place" : "Final") : real === 2 ? "Semi-finals" : real <= 4 ? "Quarter-finals" : `Round ${left}`;
              return (
                <div key={r.round}>
                  <h3 className="text-body font-semibold">
                    {name} <span className="font-normal text-ink-soft">({r.matches.length} {r.matches.length === 1 ? "match" : "matches"})</span>
                  </h3>
                  <ul className="mt-1 grid gap-x-8 sm:grid-cols-2">
                    {r.matches.slice(0, 128).map((m) => (
                      <li key={`${m.a}-${m.b}`} className="tabular flex items-baseline justify-between gap-3 border-b border-line py-1 text-small">
                        <Link href={playerHref(m.a)} className={`min-w-0 truncate hover:text-brass-text ${m.winner === m.a ? "font-semibold" : "text-ink-soft"}`}>
                          {m.a}
                        </Link>
                        <span className="shrink-0">
                          {pts(m.aScore)}–{pts(m.bScore)}
                        </span>
                        <Link href={playerHref(m.b)} className={`min-w-0 truncate text-right hover:text-brass-text ${m.winner === m.b ? "font-semibold" : "text-ink-soft"}`}>
                          {m.b}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {t.team && (
        <p className="mt-6 max-w-[70ch] rounded-panel border border-line bg-surface px-4 py-3 text-small text-ink-soft">
          A team event: the games don&apos;t say which team each player was on, so the standings below are each player&apos;s own score, not the team table.
        </p>
      )}

      <section aria-labelledby="standings" className="mt-8">
        <h2 id="standings" className="text-h3">
          {t.kind === "knockout" ? "Every player's score" : t.team ? "Individual scores" : "Standings"}
        </h2>
        <div className="mt-3 overflow-x-auto rounded-panel border border-line bg-surface">
          <table className="w-full min-w-[36rem] text-left text-small">
            <thead className="border-b border-line bg-surface-sunk/60 text-ink-soft">
              <tr>
                <th className="py-2.5 pl-3.5 pr-2 font-semibold">#</th>
                <th className="py-2.5 pr-2 font-semibold">Player</th>
                <th className="py-2.5 pr-2 text-right font-semibold">Rating</th>
                <th className="py-2.5 pr-2 text-right font-semibold">Points</th>
                <th className="py-2.5 pr-2 text-right font-semibold">Games</th>
                <th className="py-2.5 pr-2 text-right font-semibold" title="Wins, draws and losses">
                  W–D–L
                </th>
                <th className="py-2.5 pr-2 text-right font-semibold" title="Sonneborn-Berger tiebreak">
                  SB
                </th>
                <th className="py-2.5 pr-3.5 text-right font-semibold" title="Average opponent rating plus 400 × (wins − losses) ÷ games">
                  Perf.
                </th>
              </tr>
            </thead>
            <tbody className="tabular divide-y divide-line">
              {t.standings.slice(0, 400).map((s) => (
                <tr key={s.name} className="transition-colors hover:bg-surface-sunk">
                  <td className="py-2 pl-3.5 pr-2 text-ink-soft">{s.rank}</td>
                  <td className="py-2 pr-2">
                    {s.title && <span className="mr-1.5 text-caption font-semibold text-brass-text">{s.title}</span>}
                    <Link href={playerHref(s.name)} className="font-semibold hover:text-brass-text">
                      {s.name}
                    </Link>
                  </td>
                  <td className="py-2 pr-2 text-right">{s.rating ?? ""}</td>
                  <td className="py-2 pr-2 text-right font-semibold">{pts(s.points)}</td>
                  <td className="py-2 pr-2 text-right">{s.games}</td>
                  <td className="py-2 pr-2 text-right text-ink-soft">
                    {s.wins}–{s.draws}–{s.losses}
                  </td>
                  <td className="py-2 pr-2 text-right text-ink-soft">{s.sb % 1 ? s.sb.toFixed(2) : s.sb}</td>
                  <td className="py-2 pr-3.5 text-right">{s.performance ?? ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {t.kind === "round-robin" ? (
        <section aria-labelledby="cross" className="mt-10">
          <h2 id="cross" className="text-h3">
            Cross-table
          </h2>
          <div className="mt-3 overflow-x-auto rounded-panel border border-line bg-surface">
            <table className="tabular w-full text-small">
              <thead className="border-b border-line bg-surface-sunk/60 text-ink-soft">
                <tr>
                  <th className="py-2.5 pl-3.5 pr-3 text-left font-semibold">Player</th>
                  {t.standings.map((s, j) => (
                    <th key={s.name} className="w-9 py-2.5 text-center font-semibold" title={s.name}>
                      {j + 1}
                    </th>
                  ))}
                  <th className="py-2.5 pl-3 pr-3.5 text-right font-semibold">Points</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {t.standings.map((s, i) => (
                  <tr key={s.name} className="transition-colors hover:bg-surface-sunk">
                    <td className="whitespace-nowrap py-2 pl-3.5 pr-3">
                      <span className="mr-2 text-ink-faint">{i + 1}</span>
                      <Link href={playerHref(s.name)} className="hover:text-brass-text">
                        {s.name}
                      </Link>
                    </td>
                    {t.cells[i].map((c, j) => (
                      <td key={j} className={`py-2 text-center ${i === j ? "bg-surface-sunk" : c.includes("1") && !c.includes("0") ? "text-good" : c === "0" || c === "00" ? "text-blunder" : ""}`}>
                        {i === j ? "" : c}
                      </td>
                    ))}
                    <td className="py-2 pl-3 pr-3.5 text-right font-semibold">{pts(s.points)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : (
        t.kind === "swiss" &&
        t.roundCount > 0 &&
        t.roundCount <= 30 && (
          <section aria-labelledby="rounds" className="mt-10">
            <h2 id="rounds" className="text-h3">
              Round by round
            </h2>
            <p className="mt-1 text-small text-ink-soft">Each cell: the opponent&apos;s place in the final standings, your color, and your result.</p>
            <div className="mt-3 overflow-x-auto rounded-panel border border-line bg-surface">
              <table className="tabular w-full text-small">
                <thead className="border-b border-line bg-surface-sunk/60 text-ink-soft">
                  <tr>
                    <th className="py-2.5 pl-3.5 pr-3 text-left font-semibold">Player</th>
                    {Array.from({ length: t.roundCount }, (_, r) => (
                      <th key={r} className="w-14 py-2.5 text-center font-semibold">
                        R{r + 1}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {t.standings.slice(0, 200).map((s, i) => (
                    <tr key={s.name} className="transition-colors hover:bg-surface-sunk">
                      <td className="whitespace-nowrap py-2 pl-3.5 pr-3">
                        <span className="mr-2 text-ink-faint">{s.rank}</span>
                        {s.name}
                      </td>
                      {Array.from({ length: t.roundCount }, (_, r) => {
                        const c = t.rounds[i].find((x) => x.round === r + 1);
                        return (
                          <td key={r} className={`py-2 text-center ${c ? (c.score === 1 ? "text-good" : c.score === 0 ? "text-blunder" : "") : "text-ink-faint"}`}>
                            {c ? `${c.opponent}${c.colour}${c.score === 0.5 ? "½" : c.score}` : "–"}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )
      )}

      {t.playoff.length > 0 && (
        <section aria-labelledby="playoff" className="mt-10">
          <h2 id="playoff" className="text-h3">
            Playoff
          </h2>
          <p className="mt-1 text-small text-ink-soft">Games after the last full round, with far fewer boards: a playoff or tiebreak. They aren&apos;t counted in the standings above.</p>
          <ul className="mt-3 divide-y divide-line overflow-hidden rounded-panel border border-line bg-surface">
            {t.playoff.map((g) => (
              <li key={g.id}>
                <Link href={`/analysis?ref=${g.db}-${g.id}`} className="flex flex-wrap items-baseline gap-x-3 px-3.5 py-2 text-small transition-colors hover:bg-surface-sunk">
                  <span className="tabular w-10 shrink-0 text-ink-faint">{g.round ?? ""}</span>
                  <span className="min-w-0 flex-1 truncate">
                    {g.white} <span className="text-ink-soft">–</span> {g.black}
                  </span>
                  <span className="tabular w-12 shrink-0 text-right font-semibold">{resultText(g.result)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="games" className="mt-10">
        <h2 id="games" className="text-h3">
          Games
        </h2>
        <ul className="mt-3 divide-y divide-line overflow-hidden rounded-panel border border-line bg-surface">
          {shownGames.map((g) => (
            <li key={g.id}>
              <Link href={`/analysis?ref=${g.db}-${g.id}`} className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 px-3.5 py-2 text-small transition-colors hover:bg-surface-sunk">
                <span className="tabular w-10 shrink-0 text-ink-faint">{g.round ?? ""}</span>
                <span className="min-w-0 flex-1 truncate">
                  {g.white} <span className="text-ink-soft">–</span> {g.black}
                </span>
                <span className="tabular w-12 shrink-0 text-right font-semibold">{resultText(g.result)}</span>
                <span className="tabular w-32 shrink-0 whitespace-nowrap text-right text-ink-soft">
                  {[g.eco, g.plies ? `${Math.ceil(g.plies / 2)} moves` : null].filter(Boolean).join(", ")}
                </span>
              </Link>
            </li>
          ))}
        </ul>
        {!allGames && mainGames.length > 300 && (
          <button type="button" onClick={() => setAllGames(true)} className="mt-2 text-small font-semibold text-brass-text hover:underline">
            Show all {mainGames.length.toLocaleString("en-US")} games
          </button>
        )}
      </section>
    </div>
  );
}

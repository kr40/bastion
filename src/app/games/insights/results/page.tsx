import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { AccountSwitch } from "@/components/insights/AccountSwitch";
import { PeriodSwitch } from "@/components/insights/PeriodSwitch";
import { CountList, ResultTable, WdlBar } from "@/components/insights/ResultTable";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";
import { Figure, Figures, Panel } from "@/components/ui/Panel";
import { SectionTabs } from "@/components/ui/SectionTabs";
import { resolveAccountFilter } from "@/server/accounts";
import { periodOf } from "@/server/insights";
import { resultStats } from "@/server/results";

export const metadata: Metadata = { title: "Your results" };

async function Body({ searchParams }: { searchParams: Promise<{ period?: string; account?: string }> }) {
  await connection();
  const sp = await searchParams;
  const period = periodOf(sp.period);
  const acct = await resolveAccountFilter(sp.account);
  const r = await resultStats(period, acct.account);
  if (r.all.games === 0) {
    return (
      <div className="mt-4">
        {acct.accounts.length > 1 && (
          <div className="mb-4">
            <AccountSwitch accounts={acct.accounts} value={acct.param} path="/games/insights/results" period={period} />
          </div>
        )}
        <EmptyState title="No games yet" body="Import your games from Chess.com or Lichess and your results are counted here: by color, time control, opponent, length, day and hour." />
      </div>
    );
  }
  const a = r.all;
  const pct = (n: number) => `${a.games ? Math.round((n / a.games) * 100) : 0}%`;
  const now = r.streaks.current;
  return (
    <>
      <div className="mt-4">
        <PeriodSwitch value={period} path="/games/insights/results" games={a.games} account={acct.param} accounts={acct.accounts} />
      </div>

      <section aria-labelledby="numbers-heading" className="mt-5 border-y border-line-strong py-4">
        <h2 id="numbers-heading" className="sr-only">
          The numbers
        </h2>
        <Figures fit>
          <Figure label="Games" value={a.games.toLocaleString("en-GB")} />
          <Figure label="Score" value={`${a.score}%`} picture={<WdlBar wins={a.wins} draws={a.draws} losses={a.losses} className="w-full max-w-32" />} />
          <Figure label="Won" value={a.wins.toLocaleString("en-GB")} title={pct(a.wins)} picture={<span className="text-caption text-ink-soft">{pct(a.wins)} of games</span>} />
          <Figure label="Drawn" value={a.draws.toLocaleString("en-GB")} picture={<span className="text-caption text-ink-soft">{pct(a.draws)} of games</span>} />
          <Figure label="Lost" value={a.losses.toLocaleString("en-GB")} picture={<span className="text-caption text-ink-soft">{pct(a.losses)} of games</span>} />
          <Figure label="Longest winning run" value={r.streaks.bestWin} />
          <Figure label="Longest losing run" value={r.streaks.worstLoss} />
          <Figure label="Now" value={now ? `${now.n} ${now.kind === "win" ? (now.n === 1 ? "win" : "wins") : now.kind === "loss" ? (now.n === 1 ? "loss" : "losses") : now.n === 1 ? "draw" : "draws"}` : "–"} title="Your current run" />
        </Figures>
      </section>

      <div className="mt-5 grid items-start gap-5 lg:grid-cols-2">
        <Panel id="colour" title="By color">
          <ResultTable rows={r.byColour} first="You played" />
        </Panel>
        <Panel id="speed" title="By time control" about="The rating is your latest in that time control.">
          <ResultTable rows={r.bySpeed} first="Time control" extra={{ head: "Rating", cell: (row) => r.bySpeed.find((s) => s.label === row.label)?.rating ?? "–" }} />
        </Panel>
        <Panel id="opponent" title="By the opponent's strength" about={r.averageOpponent ? `Your opponents were rated ${r.averageOpponent} on average. Games where either rating is missing are left out.` : "Games where either rating is missing are left out."}>
          <ResultTable rows={r.byOpponent} first="Opponent" />
        </Panel>
        <Panel id="length" title="By the length of the game">
          <ResultTable rows={r.byLength} first="Length" />
        </Panel>
        <Panel id="won" title="How your wins ended">
          <CountList items={r.wonBy} total={a.wins} tone="good" />
        </Panel>
        <Panel id="lost" title="How your losses ended">
          <CountList items={r.lostBy} total={a.losses} tone="bad" />
        </Panel>
        <Panel id="weekday" title="By day of the week" about="In your own time zone (Settings, Where you are).">
          <ResultTable rows={r.byWeekday} first="Day" />
        </Panel>
        <Panel id="hour" title="By time of day" about="In your own time zone.">
          <ResultTable rows={r.byHour} first="When" />
        </Panel>
      </div>

      {r.bestWins.length > 0 && (
        <Panel id="best" title="Your best wins" about="The highest-rated opponents you beat in these games." className="mt-5">
          <ul className="grid gap-x-10 sm:grid-cols-2">
            {r.bestWins.map((g) => (
              <li key={g.id} className="border-t border-line">
                <Link href={`/games/${g.id}`} className="flex items-baseline gap-3 py-2 text-small hover:bg-surface-sunk">
                  <span className="min-w-0 flex-1 truncate font-semibold">{g.opponent}</span>
                  <span className="tabular shrink-0">{g.rating}</span>
                  <span className="tabular w-20 shrink-0 text-right text-caption text-ink-soft">{g.yours ? `you ${g.yours}` : ""}</span>
                  <span className="hidden w-24 shrink-0 text-right text-caption text-ink-soft sm:inline">{g.at ? new Date(g.at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : ""}</span>
                </Link>
              </li>
            ))}
          </ul>
        </Panel>
      )}
    </>
  );
}

/** Insights, Results: every game against a person counted by color, time control, opponent, length, ending, day and hour. */
export default function Page({ searchParams }: { searchParams: Promise<{ period?: string; account?: string }> }) {
  return (
    <div className="page page-std">
      <PageHeader title="Insights" tabs={<SectionTabs of="/games/insights" />} />
      <Suspense fallback={<div className="skeleton mt-6 h-96 w-full" />}>
        <Body searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

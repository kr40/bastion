import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { LineChart } from "@/components/insights/LineChart";
import { PeriodSwitch } from "@/components/insights/PeriodSwitch";
import { RatingLine } from "@/components/insights/RatingLine";
import { Counted, Findings, NotEnough, insightsData } from "@/components/insights/shared";
import { PageHeader } from "@/components/ui/PageHeader";
import { Figure, Figures, Panel } from "@/components/ui/Panel";
import { ShareBar } from "@/components/ui/Progress";
import { SectionTabs } from "@/components/ui/SectionTabs";
import { buildProgress } from "@/server/insights";
import { latestRating } from "@/server/profile";

export const metadata: Metadata = { title: "Insights" };

const STYLE_WORD = { attacking: "Attacking", solid: "Solid", balanced: "Balanced" } as const;
const more = "font-semibold text-brass-text underline-offset-2 hover:underline";

/** Won, drawn and lost as one bar of three parts. */
function Record({ wins, draws, losses }: { wins: number; draws: number; losses: number }) {
  const total = wins + draws + losses;
  if (!total) return null;
  const part = (n: number, colour: string) => (n > 0 ? <span aria-hidden className={`block h-full rounded-full ${colour}`} style={{ flexGrow: n, flexBasis: 0, minWidth: 4 }} /> : null);
  return (
    <span role="img" aria-label={`Won ${wins}, drawn ${draws}, lost ${losses}`} title={`Won ${wins}, drawn ${draws}, lost ${losses}`} className="flex h-[0.4375rem] w-full max-w-40 gap-[2px]">
      {part(wins, "bg-good")}
      {part(draws, "bg-ink-faint")}
      {part(losses, "bg-blunder")}
    </span>
  );
}

async function Body({ searchParams }: { searchParams: Promise<{ period?: string; account?: string }> }) {
  await connection();
  const x = await insightsData(searchParams);
  const { d, period, account, accountParam, accounts } = x;
  if (d.analysed < 5) return <NotEnough d={d} accounts={accounts} accountParam={accountParam} path="/games/insights" period={period} />;
  const [progress, rating] = await Promise.all([buildProgress(x.facts, account), latestRating(account).catch(() => null)]);
  const chart = progress.ratings.find((r) => r.speed === rating?.speed && r.points.length >= 2) ?? progress.ratings.find((r) => r.points.length >= 2) ?? null;
  const s = d.style;
  const qs = new URLSearchParams();
  if (period !== "recent") qs.set("period", period);
  if (accounts.length > 1) qs.set("account", accountParam);
  const q = qs.toString() ? `?${qs.toString()}` : "";
  const aq = accounts.length > 1 ? `?account=${encodeURIComponent(accountParam)}` : "";
  const ratingTitleSuffix = accounts.length > 1 && !account && progress.ratingAccount ? ` · ${progress.ratingAccount}` : "";

  return (
    <>
      <div className="mt-4">
        <PeriodSwitch value={period} path="/games/insights" games={x.games} account={accountParam} accounts={accounts} />
      </div>

      <section aria-labelledby="numbers-heading" className="mt-5 border-y border-line-strong py-4">
        <h2 id="numbers-heading" className="sr-only">
          The numbers
        </h2>
        <Figures className="grid-cols-2 sm:grid-cols-3 lg:grid-cols-6">
          <Figure label="Games analyzed" value={x.games.toLocaleString("en-GB")} />
          <Figure label="Score" value={`${x.score}%`} picture={<Record wins={x.wins} draws={x.draws} losses={x.losses} />} />
          <Figure label="Accuracy" value={`${x.accuracy}%`} picture={<ShareBar part={x.accuracy} whole={100} label={`Accuracy ${x.accuracy}%`} className="w-full max-w-40" />} />
          <Figure label="Mistakes a game" value={x.games ? (x.mistakeTotal / x.games).toFixed(1) : "0"} title={`${x.mistakeTotal} mistakes and blunders in ${x.games} games`} />
          <Figure
            label="Won when winning"
            value={d.conversion.winning ? `${Math.round((d.conversion.converted / d.conversion.winning) * 100)}%` : "–"}
            picture={d.conversion.winning ? <ShareBar part={d.conversion.converted} whole={d.conversion.winning} count tone="good" label={`Won ${d.conversion.converted} of ${d.conversion.winning} games you were winning`} className="max-w-40" /> : undefined}
          />
          <Figure
            label="Saved when losing"
            value={d.conversion.losing ? `${Math.round((d.conversion.saved / d.conversion.losing) * 100)}%` : "–"}
            picture={d.conversion.losing ? <ShareBar part={d.conversion.saved} whole={d.conversion.losing} count label={`Saved ${d.conversion.saved} of ${d.conversion.losing} games you were losing`} className="max-w-40" /> : undefined}
          />
        </Figures>
      </section>

      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <Panel
          id="work"
          title="What to work on"
          aside={
            <Link href={`/games/insights/mistakes${q}`} className={more}>
              Every mistake
            </Link>
          }
        >
          <Findings d={d} limit={4} />
        </Panel>

        {chart ? (
          <Panel
            id="rating"
            title={`${chart.speed} rating, all time${ratingTitleSuffix}`}
            about={`${chart.games.toLocaleString("en-GB")} games, one point a week. The best and the chart are over all ${progress.ratingAccount ? `${progress.ratingAccount}'s` : "your"} games, whatever the period chosen above.`}
            aside={
              <Link href={`/progress${aq}`} className={more}>
                Progress
              </Link>
            }
          >
            <p className="text-small text-ink-soft">
              <RatingLine r={chart} />
            </p>
            <div className="mt-2">
              <LineChart label={`${chart.speed} rating`} points={chart.points.map((p) => ({ x: p.date, y: p.rating }))} height={170} />
            </div>
          </Panel>
        ) : (
          progress.accuracy.length >= 2 && (
            <Panel id="rating" title="Accuracy by week">
              <LineChart label="Accuracy" unit="%" points={progress.accuracy.map((w) => ({ x: w.week, y: w.accuracy }))} height={170} />
            </Panel>
          )
        )}

      </div>

      <nav aria-label="More of Insights" className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {(
          [
            ["Results", `/games/insights/results${q}`, "By color, time control, opponent, length, day and hour"],
            ["Mistakes", `/games/insights/mistakes${q}`, "By kind, phase, move number, standing and clock"],
            ["Style", `/games/insights/style${q}`, `${STYLE_WORD[s.effective]}: castling, trades, your openings`],
            ["Habits", `/games/habits${q}`, "The stop rule, the clock, your debriefs"],
            ["Progress", `/progress${aq}`, "Ratings, lessons, month by month"],
          ] as const
        ).map(([name, href, text]) => (
          <Link key={name} href={href} className="rounded-panel border border-line bg-surface p-4 hover:border-brass">
            <span className="block text-body font-semibold">{name}</span>
            <span className="mt-0.5 block text-small text-ink-soft">{text}</span>
          </Link>
        ))}
      </nav>

      <Counted x={x} period={period} />
    </>
  );
}

/** Insights, the first tab (PLAN-6, item 17): how your games go, in a few numbers and pictures; the other tabs go into the mistakes, the habits and the progress. */
export default function Page({ searchParams }: { searchParams: Promise<{ period?: string; account?: string }> }) {
  return (
    <div className="page page-std">
      <PageHeader title="Insights" tabs={<SectionTabs of="/games/insights" />} />
      <Suspense
        fallback={
          <div className="mt-8 flex flex-col gap-3" aria-busy aria-label="Reading your games">
            <div className="skeleton h-6 w-2/3" />
            <div className="skeleton h-24 w-full" />
            <div className="skeleton h-24 w-full" />
          </div>
        }
      >
        <Body searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

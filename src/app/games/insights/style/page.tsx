import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { OpeningsTable } from "@/components/insights/OpeningsTable";
import { PeriodSwitch } from "@/components/insights/PeriodSwitch";
import { NotEnough, insightsData } from "@/components/insights/shared";
import { StyleOverride } from "@/components/insights/StyleOverride";
import { ListRow, ListRows } from "@/components/ui/LessonList";
import { PageHeader } from "@/components/ui/PageHeader";
import { Figure, Figures, Panel } from "@/components/ui/Panel";
import { ShareBar } from "@/components/ui/Progress";
import { SectionTabs } from "@/components/ui/SectionTabs";
import { STYLE_MIN_GAMES } from "@/lib/insights/profile";
import { WithNumbers } from "@/components/ui/Text";

export const metadata: Metadata = { title: "How you play" };

const STYLE_WORD = { attacking: "Attacking", solid: "Solid", balanced: "Balanced" } as const;
const SLOT = { white: "As White", "vs-e4": "Against 1.e4", "vs-d4": "Against 1.d4" } as const;
const more = "font-semibold text-brass-text underline-offset-2 hover:underline";

async function Body({ searchParams }: { searchParams: Promise<{ period?: string; account?: string }> }) {
  await connection();
  const x = await insightsData(searchParams);
  const { d, period, accountParam, accounts } = x;
  if (d.analysed < 5) return <NotEnough d={d} accounts={accounts} accountParam={accountParam} path="/games/insights/style" period={period} />;
  const s = d.style;
  return (
    <>
      <div className="mt-4">
        <PeriodSwitch value={period} path="/games/insights/style" games={x.games} account={accountParam} accounts={accounts} />
      </div>

      <section aria-labelledby="numbers-heading" className="mt-5 border-y border-line-strong py-4">
        <h2 id="numbers-heading" className="sr-only">
          The numbers
        </h2>
        <Figures fit>
          <Figure label="Your style" value={STYLE_WORD[s.effective]} />
          <Figure label="Games castled in" value={`${s.castledPct}%`} picture={<ShareBar part={s.castledPct} whole={100} label={`You castled in ${s.castledPct}% of your games`} className="w-full max-w-32" />} />
          <Figure label="You castle on move" value={s.castleMove ?? "–"} title="The average move, in games where you castle" />
          <Figure label="Queens traded" value={`${s.queenTradePct}%`} picture={<ShareBar part={s.queenTradePct} whole={100} label={`The queens came off in ${s.queenTradePct}% of your games`} className="w-full max-w-32" />} />
          <Figure label="Sound sacrifices" value={`${s.sacrificesPer10} in 10`} title="Games in ten where you gave up material for at least two moves without losing winning chances" />
          <Figure label="Checks and captures" value={`${s.forcingPct}%`} title="The share of your moves that are forcing" />
          <Figure label="Average game" value={`${s.avgLength} moves`} />
          <Figure label="Open, closed" value={`${s.open.score}%, ${s.closed.score}%`} title={`Your score in open positions (${s.open.games} games) and closed ones (${s.closed.games} games), by the center pawns at move 15`} />
        </Figures>
      </section>

      <div className="mt-5 grid items-start gap-5 lg:grid-cols-2">
        <Panel id="style" title="How you play">
          <p className="font-display text-h2 leading-tight">{STYLE_WORD[s.effective]}</p>
          <p className="mt-1 text-small text-ink-soft">
            <WithNumbers text={s.override ? `Your choice. Your games read as ${STYLE_WORD[s.tag].toLowerCase()}.` : s.enough ? `From ${s.games} games. These are tendencies, not a verdict.` : `An early read from ${s.games} games; it settles after ${STYLE_MIN_GAMES}.`} />
          </p>
          {s.tendencies.length > 0 && (
            <ul className="mt-3 flex list-disc flex-col gap-1.5 pl-5 text-small marker:text-brass">
              {s.tendencies.map((t) => (
                <li key={t} className="text-ink-soft">
                  <WithNumbers text={t} />
                </li>
              ))}
            </ul>
          )}
          <div className="mt-4 border-t border-line pt-3">
            <StyleOverride override={s.override} />
          </div>
        </Panel>

        <div className="flex min-w-0 flex-col gap-5">
          <Panel id="kinds" title="Open and closed positions" about="By the center pawns at move 15: open when at least one pair has been traded.">
            <ul className="flex flex-col gap-2.5 text-small">
              {(
                [
                  ["Open", s.open],
                  ["Closed", s.closed],
                ] as const
              ).map(([name, v]) => (
                <li key={name} className="flex items-center gap-3">
                  <span className="w-16 shrink-0 font-semibold">{name}</span>
                  <ShareBar part={v.score} whole={100} label={`${name} positions: you score ${v.score}% in ${v.games} games`} className="min-w-0 flex-1" />
                  <span className="tabular w-10 shrink-0 text-right font-semibold">{v.score}%</span>
                  <span className="tabular w-20 shrink-0 text-right text-caption text-ink-soft">{v.games} games</span>
                </li>
              ))}
            </ul>
          </Panel>
          <Panel id="rec" title="Openings for you" about="Picked for your style, how much theory they need, and what you already play. Each row's reasons are its tooltip, and on the opening's page.">
            <ListRows className="!mt-0">
              {d.recommendations.map((r) => (
                <ListRow key={r.opening.slug} href={`/learn/${r.opening.slug}`} lead={<span className="w-24 shrink-0 text-small text-ink-soft">{SLOT[r.for]}</span>} title={r.opening.name} about={r.reasons.join(" ")} wrap />
              ))}
            </ListRows>
          </Panel>
        </div>
      </div>

      {d.openings.length > 0 && (
        <Panel
          id="open"
          title="Your openings"
          about={'Every opening you reached at least twice. "After move 12" is your average winning chance there.'}
          aside={
            <Link href="/games/openings" className={more}>
              My openings
            </Link>
          }
          className="mt-5"
        >
          <OpeningsTable rows={d.openings.map((o) => ({ key: `${o.as}${o.family}`, family: o.family, as: o.as, games: o.games, score: o.score, afterOpening: o.afterOpening, href: o.href }))} />
        </Panel>
      )}
    </>
  );
}

/** Insights, Style: how you play in numbers, the openings that fit it, and how each of your openings goes. */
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

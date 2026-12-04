import { SectionTabs } from "@/components/ui/SectionTabs";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { RowTag } from "@/components/ui/LessonList";
import { Why } from "@/components/ui/More";
import { PageHeader } from "@/components/ui/PageHeader";
import { Figure, Figures, Panel } from "@/components/ui/Panel";
import { ProgressBar, ShareBar } from "@/components/ui/Progress";
import { PeriodSwitch } from "@/components/insights/PeriodSwitch";
import { resolveAccountFilter } from "@/server/accounts";
import { type Bucket, ENOUGH, clockHabits, debriefStats, getDrills, getGate } from "@/server/habits";
import { periodOf } from "@/server/insights";
import { Num, WithNumbers, ROW_LINK, GROUP_HEAD } from "@/components/ui/Text";

export const metadata: Metadata = { title: "Your habits" };

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;

function Buckets({ rows, caption }: { rows: Bucket[]; caption: string }) {
  return (
    <table className="mt-2 w-full table-fixed text-small">
      <caption className="sr-only">{caption}</caption>
      <colgroup>
        <col />
        <col className="w-20" />
        <col className="w-40" />
      </colgroup>
      <thead>
        <tr className="text-caption text-ink-soft">
          <th scope="col" className="pb-1 text-left font-normal">
            Games
          </th>
          <th scope="col" className="pb-1 text-right font-normal">
            How many
          </th>
          <th scope="col" className="pb-1 text-right font-normal">
            Your score
          </th>
        </tr>
      </thead>
      <tbody>
        {rows.map((b) => (
          <tr key={b.label} className="border-t border-line">
            <th scope="row" className="py-1.5 text-left font-normal">
              {b.label}
            </th>
            <td className="tabular py-1.5 text-right">{b.games}</td>
            <td className="py-1.5 pl-4">
              {b.games === 0 ? (
                <span className="block text-right text-ink-faint">none</span>
              ) : (
                <span className={`flex items-center justify-end gap-2 ${b.enough ? "" : "opacity-60"}`} title={b.enough ? undefined : "Too few games to mean much"}>
                  <ShareBar part={b.score} whole={100} label={`You score ${b.score}%${b.enough ? "" : ", from too few games to mean much"}`} className="w-20" />
                  <span className={`tabular w-9 text-right ${b.enough ? "font-semibold" : ""}`}>{b.score}%</span>
                </span>
              )}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** One plain sentence about the stop rule, only when the numbers carry it. */
function stopAdvice(after: Bucket[], overall: number): string | null {
  const two = { games: after[2].games + after[3].games, score: after[2].games + after[3].games ? (after[2].score * after[2].games + after[3].score * after[3].games) / (after[2].games + after[3].games) : 0 };
  if (two.games >= ENOUGH && two.score < overall - 15) return `After two losses in a row you score ${Math.round(two.score)}% (${two.games} games); overall ${overall}%. A rule to try: two losses in a row, then stop for the day.`;
  if (after[1].enough && after[1].score < overall - 15) return `Right after a loss you score ${after[1].score}% (${after[1].games} games); overall ${overall}%. Take a short break after a loss.`;
  if (two.games > 0 && two.games < ENOUGH) return `Only ${two.games} ${two.games === 1 ? "game" : "games"} after two losses in a row: too few to say whether to stop.`;
  return null;
}

async function Body({ searchParams }: { searchParams: Promise<{ period?: string; account?: string }> }) {
  await connection();
  const sp = await searchParams;
  const period = periodOf(sp.period);
  const acct = await resolveAccountFilter(sp.account);
  const [h, debrief, gate, drills] = await Promise.all([clockHabits(period, acct.account), debriefStats(), getGate(), getDrills()]);
  const advice = h.games ? stopAdvice(h.sessions.afterLosses, h.overall) : null;
  const lastCheck = drills.blunderCheck.at(-1);
  const lastCalc = drills.calculation.at(-1);
  const lastSpot = drills.spotMistake.at(-1);
  const lastPair = drills.twoMoves.at(-1);
  const practice = gate.games.slice(-10);
  const tried = [lastCheck, lastCalc, lastSpot, lastPair].filter(Boolean).length + (Object.keys(drills.coords).length ? 1 : 0);
  const hung = practice.reduce((n, g) => n + g.hung, 0);
  const more = "font-semibold text-brass-text underline-offset-2 hover:underline";
  return (
    <>
      <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1">
        <PeriodSwitch value={period} path="/games/habits" games={h.games} account={acct.param} accounts={acct.accounts} />
        <Why label="Which games are used">The stop rule and the clock use these games. Every time control counts, bullet included.</Why>
      </div>

      <section aria-labelledby="numbers-heading" className="mt-5 border-y border-line-strong py-4">
        <h2 id="numbers-heading" className="sr-only">
          The numbers
        </h2>
        <Figures className="grid-cols-2 sm:grid-cols-3 lg:grid-cols-5">
          <Figure label="Your score" value={h.games ? `${h.overall}%` : "–"} picture={h.games ? <ShareBar part={h.overall} whole={100} label={`You score ${h.overall}% over ${h.games} games`} className="w-full max-w-40" /> : undefined} />
          <Figure label="Right after a loss" value={h.games && h.sessions.afterLosses[1]?.games ? `${h.sessions.afterLosses[1].score}%` : "–"} picture={h.games && h.sessions.afterLosses[1]?.games ? <ShareBar part={h.sessions.afterLosses[1].score} whole={100} tone={h.sessions.afterLosses[1].score < h.overall - 10 ? "bad" : "brass"} label={`${h.sessions.afterLosses[1].score}% in ${h.sessions.afterLosses[1].games} games played right after a loss`} className="w-full max-w-40" /> : undefined} />
          <Figure label="Lost on time" value={h.clock ? h.clock.lostOnTime : "–"} />
          <Figure label="Drills tried" value={`${tried} of 5`} picture={<ShareBar part={tried} whole={5} label={`${tried} of the five drills tried`} className="w-full max-w-40" />} />
          <Figure label="Practice games, nothing hung" value={practice.length ? `${gate.cleanStreak} in a row` : "–"} />
        </Figures>
      </section>

      <div className="mt-5 grid items-start gap-5 lg:grid-cols-2">
        <Panel
          id="stop"
          title="Your stop rule"
          about={
            h.games >= 20
              ? `In your ${h.games} games: ${h.sessions.count} sessions (games less than 30 minutes apart), ${h.sessions.averageLength} games each on average. Fewer than ${ENOUGH} games in a row is too few to mean much, and is shown faded.`
              : undefined
          }
        >
          {h.games < 20 ? (
            <p className="text-small text-ink-soft">
              This needs at least 20 of your games with dates; you have <Num>{h.games}</Num>.
            </p>
          ) : (
            <>
              {advice && (
                <p className="rounded-control border-l-[3px] border-brass bg-surface-sunk px-3 py-2.5 text-small text-ink-soft">
                  <WithNumbers text={advice} />
                </p>
              )}
              <h3 className={`mt-4 ${GROUP_HEAD}`}>After losses in a row, in one session</h3>
              <Buckets rows={h.sessions.afterLosses} caption="Your score after losses in a row" />
              <h3 className={`mt-5 ${GROUP_HEAD}`}>By game number in a session</h3>
              <Buckets rows={h.sessions.byNumber} caption="Your score by game number within a session" />
            </>
          )}
        </Panel>

        <div className="flex min-w-0 flex-col gap-5">
          <Panel id="clock" title="Your clock">
            {!h.clock && !h.speed ? (
              <p className="text-small text-ink-soft">Your games have no clock times. Chess.com and Lichess games include them when imported.</p>
            ) : (
              <>
                <Figures className="grid-cols-2 sm:grid-cols-4">
                  {h.speed?.enough && (
                    <>
                      <Figure label="A mistake takes you" value={`${h.speed.mistakeSeconds} s`} title={`${h.speed.mistakes} mistakes and blunders`} />
                      <Figure label="Other moves" value={`${h.speed.otherSeconds} s`} title={`${h.speed.others} other moves`} />
                    </>
                  )}
                  {h.clock?.at20 && <Figure label="Left after move 20" value={clock(h.clock.at20.median)} title={`The middle value of ${h.clock.at20.games} games`} />}
                  {h.clock?.at30 && <Figure label="Left after move 30" value={clock(h.clock.at30.median)} title={`The middle value of ${h.clock.at30.games} games`} />}
                </Figures>
                {h.speed && (
                  <p className="mt-3 text-small">
                    {h.speed.enough
                      ? h.speed.mistakeSeconds < h.speed.otherSeconds
                        ? "You make mistakes when you move fast: slow down on the moves that change the position."
                        : "Your mistakes aren't from moving fast: check what they can take before you move."
                      : `Only ${h.speed.mistakes} of your moves with clock times were mistakes: too few to compare their speed.`}
                  </p>
                )}
                {h.clock && <Buckets rows={[h.clock.low, h.clock.notLow]} caption="Your score when low on time" />}
              </>
            )}
          </Panel>

          <Panel
            id="drills"
            title="Habit drills"
            aside={
              <Link href="/train/drills" className={more}>
                All five
              </Link>
            }
          >
            <ul className="border-t border-line">
              <li className="flex items-center gap-4 border-b border-line py-2.5 text-small" title="Blunder check, calculation, spot the mistake, which move is better and board vision, each with your last result">
                <Link href="/train/drills" className={`inline-flex min-h-6 min-w-0 flex-1 items-center ${ROW_LINK}`}>
                  The five drills
                </Link>
                <ProgressBar done={tried} total={5} count label={`${tried} of 5 tried`} className="flex w-32 shrink-0" />
              </li>
              <li
                className="flex items-center gap-4 py-2.5 text-small"
                title={
                  practice.length
                    ? `${practice.length === 1 ? "Your last practice game" : `Your last ${practice.length} practice games`}: ${hung} ${hung === 1 ? "piece" : "pieces"} left hanging. It now stops ${Math.round(gate.frequency * 100)}% of hung pieces.`
                    : "It stops you in a practice game before you leave a piece to be taken."
                }
              >
                <Link href="/train/practice" className={`inline-flex min-h-6 min-w-0 flex-1 items-center ${ROW_LINK}`}>
                  The safety gate
                </Link>
                <RowTag tone={gate.enabled ? "good" : "plain"}>{gate.enabled ? "On" : "Off"}</RowTag>
                <span className="tabular shrink-0 text-ink-soft">{practice.length ? `${gate.cleanStreak} clean in a row` : "No practice games yet"}</span>
              </li>
            </ul>
          </Panel>

          <Panel
            id="debrief"
            title="Why you lose: your debriefs"
            about={
              debrief.answered > 0
                ? `After a loss, the game review asks one question about your worst mistake. From ${debrief.answered} ${debrief.answered === 1 ? "debrief" : "debriefs"}${debrief.skipped ? `, ${debrief.skipped} skipped` : ""}${debrief.waiting ? `; ${debrief.waiting} lost ${debrief.waiting === 1 ? "game" : "games"} not asked about yet` : ""}.`
                : undefined
            }
          >
            {debrief.answered === 0 ? (
              <p className="text-small text-ink-soft">
                After a loss, the review asks one question about your worst mistake. {debrief.waiting > 0 ? `${debrief.waiting} lost ${debrief.waiting === 1 ? "game is" : "games are"} waiting: open one from your games.` : ""}
              </p>
            ) : (
              <>
                <table className="w-full text-small">
                  <caption className="sr-only">Causes of your worst mistakes in lost games</caption>
                  <thead>
                    <tr className="text-caption text-ink-soft">
                      <th scope="col" className="pb-1 text-left font-normal">
                        Cause
                      </th>
                      <th scope="col" className="w-32 pb-1 pl-3 text-left font-normal">
                        All
                      </th>
                      <th scope="col" className="pb-1 text-right font-normal">
                        Last 30 days
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {debrief.causes.map((c) => (
                      <tr key={c.cause} className="border-t border-line">
                        <th scope="row" className="py-1.5 text-left font-normal">
                          {c.label}
                        </th>
                        <td className="py-1.5 pl-3">
                          <ShareBar part={c.count} whole={debrief.answered} count label={`${c.count} of ${debrief.answered} debriefs`} />
                        </td>
                        <td className="tabular py-1.5 text-right">{c.recent}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {debrief.notes.length > 0 && (
                  <ul className="mt-2 text-small text-ink-soft">
                    {debrief.notes.map((n) => (
                      <li key={n.gameId}>
                        <Link href={`/games/${n.gameId}`} className="hover:underline">
                          &ldquo;{n.note}&rdquo;
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </>
            )}
          </Panel>
        </div>
      </div>
    </>
  );
}

/** Your habits (PLAN-3 phase 30): drills, debriefs, and what your own games say about when to stop and how you use the clock. */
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

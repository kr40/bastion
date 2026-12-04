import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { Figurine } from "@/components/board/MoveText";
import { RecentGamesTable } from "@/components/games/RecentGamesTable";
import { ButtonLink } from "@/components/ui/Button";
import { tuesdayGame } from "@/data/sample/games";
import { calendarDaysAgo, formatDayLabel, outcomeOf } from "@/lib/games/outcome";
import { ROW_LINK } from "@/components/ui/Text";
import { courseToContinue } from "@/server/courses";
import { listGames } from "@/server/games";
import { buildInsights } from "@/server/insights";
import { needsOnboarding } from "@/server/onboarding";
import { latestRating } from "@/server/profile";
import { accuracyOf } from "@/server/review-data";
import { TrainingQueue } from "@/components/home/TrainingQueue";
import { Why } from "@/components/ui/More";
import { Pips, ProgressBar, ProgressRing, ShareBar } from "@/components/ui/Progress";
import { ChessNow } from "@/components/home/ChessNow";
import { GameInbox } from "@/components/home/GameInbox";
import { DailyToMove, SitePicture } from "@/components/home/SiteHello";
import { regionOrDefault } from "@/server/region";
import { followUpPending, gameInbox } from "@/server/follow-up";
import { syncStatus } from "@/server/sync";
import { type Today, buildToday } from "@/server/today";

const when = (d: Date | null) => formatDayLabel(d);

/** "just now", "12 minutes ago", "3 hours ago", "yesterday", "on 4 Nov". */
function ago(at: number): string {
  const min = Math.round((Date.now() - at) / 60_000);
  if (min < 1) return "just now";
  if (min < 60) return `${min} ${min === 1 ? "minute" : "minutes"} ago`;
  const h = Math.round(min / 60);
  if (h < 24) return `${h} ${h === 1 ? "hour" : "hours"} ago`;
  const d = new Date(at);
  return calendarDaysAgo(d) < 2 ? "yesterday" : `on ${d.toLocaleDateString("en-GB", { day: "numeric", month: "short" })}`;
}

const sectionTitle = "flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 border-b border-line-strong pb-2 [&>h2]:whitespace-nowrap";

/** The workbench: what to train, how your recent games went, and what they say to work on. */
async function Workbench() {
  await connection();
  // First launch: nothing set up and no games yet.
  if (await needsOnboarding()) redirect("/welcome");
  // Games analysed but not yet turned into training (say, before a restart) catch up first, so the queue counts their cards.
  await followUpPending();
  const [t, insights, rating, recent, inbox, sync, course, region] = await Promise.all([
    buildToday(),
    buildInsights(),
    latestRating(),
    // Five games against people are enough here (practice games are left out): the Games page has them all.
    listGames(40),
    // Three on Today: the Games page has them all.
    gameInbox(3),
    syncStatus(),
    courseToContinue().catch(() => null),
    regionOrDefault(),
  ]);
  const games = await Promise.all(
    recent
      .filter((g) => g.source !== "practice")
      .slice(0, 5)
      .map(async (g) => ({ ...g, accuracy: await accuracyOf(g) })),
  );
  const work = insights.insights.filter((i) => i.tone === "work").slice(0, 3);
  const openings = insights.openings.slice(0, 6);
  const w = t.weekly;

  return (
    <>
      <header className="flex flex-col gap-y-5">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
          <Suspense fallback={null}>
            <SitePicture />
          </Suspense>
          <div>
            <h1 className="text-[2.25rem] leading-[1.08] sm:text-h1">Today</h1>
            <p className="mt-1 text-small text-ink-soft">{new Date().toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" })}</p>
            <Suspense fallback={null}>
              <DailyToMove timeZone={region.timeZone} clock={region.clock} />
            </Suspense>
          </div>
          <WeekStrip t={t} />
        </div>
        {/* Mobile (< sm): horizontal scrollable M3 KPI metric pills; Desktop (sm+): classic 4-figure border-y strip. */}
        <dl className="no-scrollbar -mx-4 flex gap-2.5 overflow-x-auto px-4 pb-1 sm:mx-0 sm:grid sm:grid-cols-4 sm:gap-x-6 sm:gap-y-4 sm:border-y sm:border-line sm:px-0 sm:py-3 xl:grid-flow-col xl:auto-cols-fr">
          {rating && (
            <div className="min-w-[126px] shrink-0 rounded-2xl border border-line bg-surface px-3.5 py-2.5 sm:min-w-0 sm:shrink sm:rounded-none sm:border-0 sm:bg-transparent sm:p-0">
              <dt className="text-caption text-ink-soft" title="The time control you play most: the app goes by this rating everywhere">
                {rating.speed} rating
              </dt>
              <dd className="chess-mono text-h3 font-semibold leading-tight">{rating.rating}</dd>
              {rating.change7d !== null && rating.change7d !== 0 && (
                <dd className={`chess-mono whitespace-nowrap text-caption ${rating.change7d > 0 ? "font-semibold text-good" : "text-ink-soft"}`}>
                  {rating.change7d > 0 ? "+" : ""}
                  {rating.change7d} this week
                </dd>
              )}
            </div>
          )}
          {rating?.others.slice(0, 2).map((o) => (
            <div key={o.speed} className="advanced-only min-w-[116px] shrink-0 rounded-2xl border border-line bg-surface px-3.5 py-2.5 sm:min-w-0 sm:shrink sm:rounded-none sm:border-0 sm:bg-transparent sm:p-0">
              <dt className="text-caption text-ink-soft">{o.speed} rating</dt>
              <dd className="chess-mono font-display text-h3 leading-tight text-ink-soft">{o.rating}</dd>
            </div>
          ))}
          <div className="min-w-[112px] shrink-0 rounded-2xl border border-line bg-surface px-3.5 py-2.5 sm:min-w-0 sm:shrink sm:rounded-none sm:border-0 sm:bg-transparent sm:p-0">
            <dt className="text-caption text-ink-soft" title="In the last seven days">Games/week</dt>
            <dd className="tabular font-display text-h3 leading-tight">{w.games}</dd>
          </div>
          <div className="advanced-only min-w-[112px] shrink-0 rounded-2xl border border-line bg-surface px-3.5 py-2.5 sm:min-w-0 sm:shrink sm:rounded-none sm:border-0 sm:bg-transparent sm:p-0">
            <dt className="text-caption text-ink-soft" title="In the last seven days">Lessons/week</dt>
            <dd className="tabular font-display text-h3 leading-tight">{w.lessons}</dd>
          </div>
          <div className="advanced-only min-w-[112px] shrink-0 rounded-2xl border border-line bg-surface px-3.5 py-2.5 sm:min-w-0 sm:shrink sm:rounded-none sm:border-0 sm:bg-transparent sm:p-0">
            <dt className="text-caption text-ink-soft" title="In the last seven days">Reviews/week</dt>
            <dd className="tabular font-display text-h3 leading-tight">{w.reviews}</dd>
          </div>
          <div className="min-w-[112px] shrink-0 rounded-2xl border border-line bg-surface px-3.5 py-2.5 sm:min-w-0 sm:shrink sm:rounded-none sm:border-0 sm:bg-transparent sm:p-0">
            <dt className="text-caption text-ink-soft" title="Puzzles solved in the last seven days">Puzzles/week</dt>
            <dd className="tabular font-display text-h3 leading-tight" title={w.puzzlesTried ? `${w.puzzlesSolved} solved of ${w.puzzlesTried} tried` : undefined}>
              {w.puzzlesSolved}
            </dd>
          </div>
          <div className="min-w-[112px] shrink-0 rounded-2xl border border-line bg-surface px-3.5 py-2.5 sm:min-w-0 sm:shrink sm:rounded-none sm:border-0 sm:bg-transparent sm:p-0">
            <dt className="text-caption text-ink-soft">Streak</dt>
            <dd className="tabular font-display text-h3 leading-tight">
              {t.streak} {t.streak === 1 ? "day" : "days"}
            </dd>
          </div>
        </dl>
      </header>

      <div className="mt-8 grid gap-10 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)] lg:gap-12">
        <div className="flex min-w-0 flex-col gap-10">
          <section aria-labelledby="path-heading" className="flex items-center gap-4 rounded-2xl border border-line-strong bg-surface px-4 py-4 sm:rounded-panel sm:px-5">
            <ProgressRing percent={t.path.checklist} size={52} label={`${t.path.checklist}% of this milestone's checklist done`} />
            <div className="min-w-0 flex-1">
              <div className="flex items-baseline justify-between gap-x-3 gap-y-1">
                <h2 id="path-heading" className="min-w-0 text-body font-semibold leading-snug">
                  Road to 2000: {t.path.from} to {t.path.to}
                </h2>
                <Link href="/path" className="shrink-0 whitespace-nowrap text-small font-semibold text-brass-text underline-offset-4 hover:underline">
                  The road
                </Link>
              </div>
              <p className="mt-0.5 text-small text-ink-soft">{t.path.title}</p>
              <p className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-small">
                {t.path.testsTotal > 0 && (
                  <span className="inline-flex items-center gap-2 text-ink-soft">
                    Tests <Pips on={t.path.testsPassed} total={t.path.testsTotal} label={`${t.path.tests} skill tests passed`} />
                  </span>
                )}
                {t.path.next && (
                  <span>
                    <span className="text-ink-soft">Next: </span>
                    <Link href={t.path.next.href} className={ROW_LINK}>
                      {t.path.next.label}
                    </Link>
                  </span>
                )}
              </p>
              {w.testsPassed.length > 0 && <p className="mt-1 text-small text-good">Passed this week: {w.testsPassed.join("; ")}.</p>}
            </div>
          </section>

          <TrainingQueue initial={{ budget: t.budget, steps: t.steps, minutes: t.minutes, next: t.next }} />

          <GameInbox
            inbox={inbox}
            played={Object.fromEntries(inbox.games.map((g) => [g.id, g.playedAt ? when(new Date(g.playedAt)) : ""]))}
            sync={{
              enabled: sync.enabled,
              hasAccounts: sync.connectedAccounts.length > 0 || !!(sync.accounts.chesscom || sync.accounts.lichess),
              lastLabel: sync.lastSyncAt ? ago(sync.lastSyncAt) : null,
              lastErrors: sync.last?.errors ?? [],
              mismatches: sync.connectedAccounts.filter((a) => !!a.mismatch).map((a) => ({ username: a.username, message: a.mismatch!.message })),
            }}
          />

          {course && (
            <section aria-labelledby="course-heading" className="rounded-2xl border border-line bg-surface px-4 py-4 sm:rounded-panel sm:px-5">
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                <h2 id="course-heading" className="text-h3">
                  Your course
                </h2>
                <Link href="/learn/my-courses" className="text-small font-semibold text-brass-text underline-offset-2 hover:underline">
                  All my courses
                </Link>
              </div>
              <p className="mt-1 text-body font-semibold">{course.title}</p>
              {course.total > 0 && <ProgressBar done={course.solved} total={course.total} count label={`${course.solved.toLocaleString("en-GB")} of ${course.total.toLocaleString("en-GB")} exercises solved`} className="mt-2 flex w-full max-w-sm" />}
              <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
                {course.exercise !== null && (
                  <ButtonLink href={`/learn/my-courses/${course.id}/solve?n=${course.exercise}`} variant="secondary" className="h-11 w-full justify-center rounded-full sm:h-10 sm:w-auto sm:rounded-control">
                    Continue at exercise {course.exercise}
                  </ButtonLink>
                )}
                {course.section && (
                  <ButtonLink href={course.section.href} variant="quiet" className="h-10 w-full justify-center rounded-full sm:w-auto sm:rounded-control">
                    Read: {course.section.title}
                  </ButtonLink>
                )}
              </div>
            </section>
          )}

          <section aria-labelledby="recent-heading">
            <div className={sectionTitle}>
              <h2 id="recent-heading" className="text-h3">
                Recent games
              </h2>
              <Link href="/games" className="text-small font-semibold text-brass-text underline-offset-4 hover:underline">
                All games
              </Link>
            </div>
            {games.length === 0 ? (
              <p className="mt-3 text-small text-ink-soft">
                No games yet.{" "}
                <Link href="/games" className="font-semibold text-brass-text underline-offset-2 hover:underline">
                  Connect your Chess.com or Lichess account
                </Link>{" "}
                and every game is analyzed for you, or{" "}
                <Link href={`/games/${tuesdayGame.id}`} className="font-semibold text-brass-text underline-offset-2 hover:underline">
                  look at an example review
                </Link>
                .
              </p>
            ) : (
              <RecentGamesTable
                rows={games.map((g) => {
                  const mine = g.accuracy && g.playerColor ? g.accuracy[g.playerColor] : null;
                  const opp = g.playerColor === "white" ? { name: g.black, rating: g.blackRating } : g.playerColor === "black" ? { name: g.white, rating: g.whiteRating } : { name: `${g.white} vs ${g.black}`, rating: null };
                  return {
                    id: g.id,
                    outcome: outcomeOf(g.result, g.playerColor),
                    opponent: opp.name,
                    rating: opp.rating ?? null,
                    colour: g.playerColor,
                    time: g.timeControl ?? "",
                    about: `${g.openingName ?? "No opening name"}, ${Math.ceil(g.plies / 2)} moves`,
                    accuracy: mine,
                    pending: g.analysisStatus !== "done",
                    played: when(g.playedAt),
                    playedAt: g.playedAt ? g.playedAt.getTime() : null,
                  };
                })}
              />
            )}
          </section>
        </div>

        <aside className="flex min-w-0 flex-col gap-10">
          <section aria-labelledby="work-heading">
            <div className={sectionTitle}>
              <h2 id="work-heading" className="text-h3">
                What costs you points
              </h2>
              <Link href="/games/insights" className="text-small font-semibold text-brass-text underline-offset-4 hover:underline">
                Insights
              </Link>
            </div>
            {work.length === 0 ? (
              <p className="mt-3 text-small text-ink-soft">Once a few of your games are analyzed, the patterns behind your lost points show here.</p>
            ) : (
              <ul className="mt-3 divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface sm:rounded-panel">
                {work.map((i) => (
                  <li key={i.id} className="px-4 py-3">
                    <div className="flex flex-wrap items-start gap-x-2 gap-y-1">
                      <p className="min-w-0 flex-1 text-body font-semibold">{i.title}</p>
                      <Why label={`How this is read: ${i.title}`}>{i.reading}</Why>
                    </div>
                    {i.share && <ShareBar count part={i.share.part} whole={i.share.whole} tone="bad" label={`${i.share.part.toLocaleString("en-US")} of your ${i.share.whole.toLocaleString("en-US")} mistakes`} className="mt-2" />}
                    <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1">
                      <Link href={i.action.href} className="inline-flex min-h-6 items-center text-small font-semibold text-brass-text underline-offset-4 hover:underline">
                        {i.action.label}
                      </Link>
                      {i.example && (
                        <Link href={i.example.href} className="inline-flex min-h-6 items-center text-caption text-ink-soft underline-offset-4 hover:text-ink hover:underline">
                          Example: {i.example.label}
                        </Link>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {openings.length > 0 && (
            <section aria-labelledby="openings-heading">
              <div className={sectionTitle}>
                <h2 id="openings-heading" className="text-h3">
                  Your openings
                </h2>
                <Link href="/games/openings" className="text-small font-semibold text-brass-text underline-offset-4 hover:underline">
                  My openings
                </Link>
              </div>
              {/* Mobile (< sm): Material Design 3 Opening Stat Cards */}
              <ul className="mt-3 flex flex-col gap-2 sm:hidden">
                {openings.map((o) => (
                  <li key={`${o.as}-${o.family}`}>
                    <Link href={o.href} className="m3-press flex items-center gap-3 rounded-2xl border border-line bg-surface px-3.5 py-3">
                      <span
                        aria-hidden
                        className="grid size-8 shrink-0 place-items-center rounded-full text-[18px] leading-none"
                        style={{ background: o.as === "white" ? "var(--square-dark)" : "var(--square-light)" }}
                      >
                        <Figurine role="pawn" color={o.as} />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-body font-semibold text-ink">{o.family}</p>
                        <p className="text-caption text-ink-soft">
                          {o.as === "white" ? "White" : "Black"} · {o.games} {o.games === 1 ? "game" : "games"}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <ShareBar part={o.score} whole={100} tone={o.score >= 50 ? "good" : "bad"} label={`You score ${o.score}%`} className="w-12" />
                        <span aria-hidden className="tabular w-9 text-right text-small font-semibold text-ink">
                          {o.score}%
                        </span>
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
              {/* Desktop (sm+): classic compact table */}
              <div className="mt-3 hidden overflow-hidden rounded-panel border border-line bg-surface sm:block">
                <table className="w-full text-small">
                  <thead>
                    <tr className="border-b border-line text-left text-caption text-ink-soft">
                      <th scope="col" className="px-3 py-2 font-normal">
                        Opening
                      </th>
                      <th scope="col" className="px-2 py-2 font-normal">
                        As
                      </th>
                      <th scope="col" className="px-2 py-2 text-right font-normal">
                        Games
                      </th>
                      <th scope="col" className="px-3 py-2 text-right font-normal">
                        Score
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {openings.map((o) => (
                      <tr key={`${o.as}-${o.family}`} className="border-t border-line transition-colors hover:bg-surface-sunk">
                        <td className="max-w-[12rem] truncate px-3 py-2">
                          <Link href={o.href} className="font-semibold underline-offset-2 hover:underline">
                            {o.family}
                          </Link>
                        </td>
                        <td className="px-2 py-2 text-ink-soft">{o.as === "white" ? "White" : "Black"}</td>
                        <td className="tabular px-2 py-2 text-right">{o.games}</td>
                        <td className="px-3 py-2">
                          <span className="flex items-center justify-end gap-2">
                            <ShareBar part={o.score} whole={100} tone={o.score >= 50 ? "good" : "bad"} label={`You score ${o.score}%`} className="hidden w-12 sm:block" />
                            <span aria-hidden className="tabular w-9 text-right font-semibold">
                              {o.score}%
                            </span>
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          <Suspense fallback={null}>
            <ChessNow />
          </Suspense>

        </aside>
      </div>
    </>
  );
}

/**
 * The days you trained this week, beside the page's title: a strip of board squares, Monday to Sunday,
 * in the colours of the board chosen in Settings and with a knight of the chosen piece set on each day trained.
 */
function WeekStrip({ t }: { t: Today }) {
  const done = t.week.filter((d) => d.done).length;
  return (
    <section aria-labelledby="week-heading" className="w-full rounded-2xl border border-line bg-surface px-3.5 py-2.5 sm:ml-4 sm:w-auto sm:rounded-none sm:border-0 sm:border-l sm:border-line sm:bg-transparent sm:p-0 sm:pl-6">
      <h2 id="week-heading" className="sr-only">
        This week: {done} of 7 days trained
      </h2>
      <ul className="flex justify-between gap-1 sm:justify-start" aria-label="Days trained this week">
        {t.week.map((d, i) => {
          const tip = `${d.day} · ${d.done ? "Trained" : d.today ? "Today — not trained yet" : "No training"}`;
          return (
            <li key={d.day} className="flex flex-col items-center gap-1" title={tip}>
              <span
                className={`grid size-7 place-items-center rounded-[2px] text-[20px] leading-none sm:size-8 sm:text-[22px] ${
                  d.done ? "" : "border border-line bg-surface-sunk opacity-75"
                } ${d.today ? "ring-2 ring-brass ring-offset-2 ring-offset-paper" : ""}`}
                style={d.done ? { background: i % 2 === 0 ? "var(--square-light)" : "var(--square-dark)" } : undefined}
                role="img"
                aria-label={tip}
              >
                {d.done && <Figurine role="knight" color={i % 2 === 0 ? "black" : "white"} />}
              </span>
              <span className={`text-caption leading-none ${d.today ? "font-semibold text-ink" : "text-ink-faint"}`}>{d.day}</span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export default function TodayPage() {
  return (
    <div className="page">
      <Suspense
        fallback={
          <div aria-busy aria-label="Loading today">
            <div className="flex flex-wrap items-center gap-4">
              <div className="skeleton size-14 rounded-full" />
              <div className="flex flex-col gap-2">
                <div className="skeleton h-10 w-36" />
                <div className="skeleton h-4 w-48" />
              </div>
              <div className="skeleton h-10 w-64 sm:ml-4" />
            </div>
            <div className="mt-5 grid grid-cols-2 gap-6 border-y border-line py-3 sm:grid-cols-4">
              {Array.from({ length: 4 }, (_, i) => (
                <div key={i} className="flex flex-col gap-1.5">
                  <div className="skeleton h-3.5 w-20" />
                  <div className="skeleton h-6 w-16" />
                </div>
              ))}
            </div>
            <div className="mt-8 grid gap-10 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)] lg:gap-12">
              <div className="flex flex-col gap-4">
                <div className="skeleton h-28 w-full rounded-panel" />
                {Array.from({ length: 4 }, (_, i) => (
                  <div key={i} className="skeleton h-12 w-full" />
                ))}
              </div>
              <div className="flex flex-col gap-4">
                {Array.from({ length: 3 }, (_, i) => (
                  <div key={i} className="skeleton h-20 w-full rounded-panel" />
                ))}
              </div>
            </div>
          </div>
        }
      >
        <Workbench />
      </Suspense>
    </div>
  );
}

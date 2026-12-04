import { SectionTabs } from "@/components/ui/SectionTabs";
import { PuzzleThemes } from "@/components/train/PuzzleThemes";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { Check } from "lucide-react";
import { AccountSwitch } from "@/components/insights/AccountSwitch";
import { LineChart } from "@/components/insights/LineChart";
import { RatingLine } from "@/components/insights/RatingLine";
import { PageHeader } from "@/components/ui/PageHeader";
import { Figure, Figures, Panel } from "@/components/ui/Panel";
import { Pips, ProgressBar, ProgressRing, ShareBar } from "@/components/ui/Progress";
import { BASICS_ITEMS } from "@/data/basics";
import { MILESTONES } from "@/data/path";
import { courseItems } from "@/data/endgames";
import { OPENINGS } from "@/data/openings";
import { STRATEGY_LESSONS } from "@/data/strategy";
import { resolveAccountFilter } from "@/server/accounts";
import { buildProgress, loadFacts } from "@/server/insights";
import { buildPath } from "@/server/path";
import { chesscomRatings } from "@/server/chesscom";
import { resultStats } from "@/server/results";
import { latestRating } from "@/server/profile";
import { puzzleStats } from "@/server/puzzles";
import { GROUP_HEAD } from "@/components/ui/Text";

export const metadata: Metadata = { title: "Progress" };

const more = "font-semibold text-brass-text underline-offset-2 hover:underline";

/** A figure whose name is a link to where the number comes from. */
function Stat({ label, value, href, picture }: { label: string; value: React.ReactNode; href: string; picture?: React.ReactNode }) {
  return (
    <Figure
      label={
        <Link href={href} className="underline-offset-2 hover:underline">
          {label}
        </Link>
      }
      value={value}
      picture={picture}
    />
  );
}

async function Body({ searchParams }: { searchParams: Promise<{ account?: string }> }) {
  await connection();
  const sp = await searchParams;
  const acct = await resolveAccountFilter(sp.account);
  const ccUsername = acct.account ? (acct.account.site === "chesscom" ? acct.account.username : null) : undefined;
  // Run independent DB queries in parallel with loadFacts(), and cap external Chess.com fetch so stale cache never stalls render.
  const siteWithTimeout =
    ccUsername === null
      ? Promise.resolve(null)
      : Promise.race([
          chesscomRatings(ccUsername).catch(() => null),
          new Promise<null>((r) => setTimeout(() => r(null), 1500)),
        ]);
  const [{ facts }, path, rating, puzzles, site, results] = await Promise.all([
    loadFacts(300, acct.account),
    buildPath(),
    latestRating(acct.account).catch(() => null),
    puzzleStats(),
    siteWithTimeout,
    resultStats("all", acct.account).catch(() => null),
  ]);
  const progress = await buildProgress(facts, acct.account);
  const f = path.facts;
  const cur = path.levels[path.current];
  const passed = path.levels.flatMap((l, i) => l.tests.filter((t) => t.passed).map((t) => ({ level: i + 1, title: t.test.title })));
  const openingTotal = OPENINGS.reduce((n, o) => n + o.chapters.length, 0);
  const courses = [
    { label: "Opening chapters", done: f.openingChapters, total: openingTotal, href: "/learn" },
    { label: "Checkmates, endgames and safety", done: f.lessons["basics"]?.size ?? 0, total: BASICS_ITEMS.length, href: "/train/basics" },
    { label: "Middlegame and strategy", done: f.lessons["strategy"]?.size ?? 0, total: STRATEGY_LESSONS.length, href: "/learn/strategy" },
    { label: "Endgames", done: f.lessons["endgames"]?.size ?? 0, total: courseItems().length, href: "/learn/endgames" },
  ];

  const testsPassed = cur.tests.filter((t) => t.passed).length;
  const lessonsDone = courses.reduce((n, c) => n + c.done, 0);
  const lessonsTotal = courses.reduce((n, c) => n + c.total, 0);
  const ratingSuffix = acct.accounts.length > 1 && !acct.account && progress.ratingAccount ? ` · ${progress.ratingAccount}` : "";
  const charts = [
    ...progress.ratings
      .filter((r) => r.points.length >= 2)
      .map((r) => ({
        id: `rating-${r.speed.toLowerCase()}`,
        title: `${r.speed} rating, all time${ratingSuffix}`,
        about: `${r.games.toLocaleString("en-GB")} games, one point a week.`,
        line: (
          <>
            <RatingLine r={r} />
          </>
        ),
        chart: <LineChart label={`${r.speed} rating`} points={r.points.map((p) => ({ x: p.date, y: p.rating }))} height={170} />,
      })),
    ...(progress.puzzles.length >= 2
      ? [
          {
            id: "rating-puzzles",
            title: "Puzzle rating",
            about: "After each puzzle you tried.",
            line: (
              <>
                <span className="tabular font-display text-h3 leading-tight text-ink">{Math.round(puzzles.rating)}</span> now
              </>
            ),
            chart: <LineChart label="Puzzle rating" points={progress.puzzles.map((p) => ({ x: p.date, y: p.rating }))} height={170} />,
          },
        ]
      : []),
    ...(progress.accuracy.length >= 2
      ? [
          {
            id: "accuracy",
            title: "Accuracy by week",
            about: "The average accuracy of your analyzed games each week.",
            line: (
              <>
                <span className="tabular font-display text-h3 leading-tight text-ink">{progress.accuracy.at(-1)!.accuracy}%</span> in the latest week
              </>
            ),
            chart: <LineChart label="Accuracy" unit="%" points={progress.accuracy.map((w) => ({ x: w.week, y: w.accuracy }))} height={170} />,
          },
        ]
      : []),
  ];

  return (
    <>
      {acct.accounts.length > 1 && (
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <AccountSwitch accounts={acct.accounts} value={acct.param} path="/progress" />
        </div>
      )}
      <section aria-labelledby="numbers-heading" className="mt-5 border-y border-line-strong py-4">
        <h2 id="numbers-heading" className="sr-only">
          In numbers
        </h2>
        <Figures className="grid-cols-2 sm:grid-cols-3 xl:grid-cols-6">
          <Stat
            label="Milestone"
            // Counted as the Road to 2000 counts them: the stretch beyond the road's end is not a milestone.
            value={path.current >= MILESTONES ? `All ${MILESTONES} passed` : `${path.current + 1} of ${MILESTONES}`}
            href="/path"
            picture={<ShareBar part={Math.min(path.current, MILESTONES)} whole={MILESTONES} label={`${Math.min(path.current, MILESTONES)} of ${MILESTONES} milestones passed`} className="w-full max-w-40" />}
          />
          <Stat label={rating ? `${rating.speed} rating` : "Rating"} value={rating?.rating ?? "–"} href="/games/insights" />
          <Stat label="Puzzle rating" value={puzzles.played ? Math.round(puzzles.rating) : "–"} href="/train/puzzles" />
          <Stat
            label="Chapters & lessons"
            value={<span className="whitespace-nowrap">{lessonsDone.toLocaleString("en-GB")} of {lessonsTotal.toLocaleString("en-GB")}</span>}
            href="/learn"
            picture={<ShareBar part={lessonsDone} whole={lessonsTotal} label={`${lessonsDone.toLocaleString("en-GB")} of ${lessonsTotal.toLocaleString("en-GB")} chapters and lessons done (openings count each chapter)`} className="w-full max-w-40" />}
          />
          <Stat label="Repertoire moves you know" value={f.cardsKnown} href="/train/openings" />
          <Stat label="Puzzles solved" value={f.puzzlesSolved.toLocaleString("en-GB")} href="/train/puzzles" />
        </Figures>
      </section>

      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <Panel
          id="level"
          title={cur.level.beyond ? `After the road: ${cur.level.from} and up` : `Milestone ${path.current + 1} of ${MILESTONES}: ${cur.level.from} to ${cur.level.to}`}
          aside={
            <Link href="/path" className={more}>
              Road to 2000
            </Link>
          }
        >
          <p className="text-small text-ink-soft">{cur.level.title}</p>
          <div className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-3 text-small">
            <span className="flex items-center gap-2.5">
              <ProgressRing percent={cur.checklist} label={`${cur.checklist}% of the milestone's checklist done`} />
              <span>
                <span className="tabular font-semibold">{cur.checklist}%</span> <span className="text-ink-soft">of the checklist</span>
              </span>
            </span>
            <span className="flex items-center gap-2.5">
              <Pips on={testsPassed} total={cur.tests.length} label={`${testsPassed} of ${cur.tests.length} skill tests passed`} />
              <span>
                <span className="tabular font-semibold">
                  {testsPassed} of {cur.tests.length}
                </span>{" "}
                <span className="text-ink-soft">skill tests</span>
              </span>
            </span>
          </div>
          <h3 className={`mt-4 border-t border-line pt-3 ${GROUP_HEAD}`}>Skills passed</h3>
          {passed.length === 0 ? (
            <p className="mt-1 text-small text-ink-soft">None yet. The first is mating with king and queen inside a minute.</p>
          ) : (
            <ul className="mt-2 flex flex-col gap-1 text-small">
              {passed.map((p) => (
                <li key={p.title} className="flex items-center gap-2">
                  <Check aria-hidden className="size-4 shrink-0 text-good" />
                  <span className="min-w-0">
                    {p.title} <span className="text-ink-soft">(milestone {p.level})</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel id="lessons" title="Chapters & lessons done" about="Counts individual opening chapters alongside checkmates, tactics, strategy and endgame lessons.">
            <ul className="border-t border-line">
              {courses.map((c) => (
                <li key={c.label} className="flex items-center gap-4 border-b border-line py-2.5 text-small last:border-b-0">
                  <Link href={c.href} className="inline-flex min-h-6 min-w-0 flex-1 items-center underline-offset-2 hover:underline">
                    {c.label}
                  </Link>
                  <ProgressBar done={c.done} total={c.total} count tone={c.done === c.total ? "good" : "brass"} label={`${c.done} of ${c.total} done`} className="flex w-40 shrink-0 sm:w-48" />
                </li>
              ))}
            </ul>
        </Panel>

        <Panel id="practice" title="Practice done" className="lg:col-span-2">
          <Figures className="grid-cols-2 sm:grid-cols-4">
            <Stat label="Master games played through" value={f.masterGames} href="/games/masters" />
            <Stat label="Sparring positions won or held" value={f.sparring} href="/train/sparring" />
            <Stat label="Lost games debriefed" value={f.debriefs} href="/games/habits" />
            <Stat label="Practice games in a row, nothing hung" value={f.cleanStreak} href="/games/habits" />
          </Figures>
        </Panel>
      </div>

      {site && site.ratings.length > 0 && (
        <Panel
          id="site"
          title="On Chess.com"
          about={`The official ratings and records of ${site.username}, from the site's public data, read at most once an hour. The app's own numbers come from the games it has imported. The site's best counts the first games of a new account, which start at a set rating, so it can be higher than any rating you have really held.`}
          aside={
            <a href={`https://www.chess.com/member/${encodeURIComponent(site.username)}`} target="_blank" rel="noreferrer" className={more}>
              Profile
              <span className="sr-only"> (opens Chess.com in a new tab)</span>
            </a>
          }
          className="mt-5"
        >
          <table className="w-full text-small">
            <thead>
              <tr className="text-caption text-ink-soft">
                <th scope="col" className="py-1.5 text-left font-normal">
                  Time control
                </th>
                <th scope="col" className="py-1.5 pl-3 text-right sm:whitespace-nowrap sm:pl-4 font-normal">
                  Now
                </th>
                <th scope="col" className="py-1.5 pl-3 text-right sm:whitespace-nowrap sm:pl-4 font-normal">
                  Site&apos;s record
                </th>
                <th scope="col" className="hidden py-1.5 pl-6 text-left font-normal sm:table-cell">
                  Won, drawn, lost
                </th>
                <th scope="col" className="py-1.5 pl-3 text-right sm:whitespace-nowrap sm:pl-4 font-normal">
                  Games
                </th>
              </tr>
            </thead>
            <tbody>
              {site.ratings.map((r) => {
                const games = r.win + r.draw + r.loss;
                const part = (n: number, colour: string) => (n > 0 ? <span aria-hidden className={`block h-full rounded-full ${colour}`} style={{ flexGrow: n, flexBasis: 0, minWidth: 4 }} /> : null);
                return (
                  <tr key={r.speed} className="border-t border-line">
                    <th scope="row" className="py-1.5 text-left font-semibold">
                      {r.speed}
                    </th>
                    <td className="tabular py-1.5 pl-3 text-right sm:whitespace-nowrap sm:pl-4 font-semibold">{r.now}</td>
                    <td className="tabular py-1.5 pl-3 text-right sm:whitespace-nowrap sm:pl-4" title={r.bestAt ? new Date(r.bestAt).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }) : undefined}>
                      {r.best ?? "–"}
                    </td>
                    <td className="hidden py-1.5 pl-6 sm:table-cell">
                      {games > 0 && (
                        <span role="img" aria-label={`Won ${r.win}, drawn ${r.draw}, lost ${r.loss}`} title={`Won ${r.win}, drawn ${r.draw}, lost ${r.loss}`} className="flex h-[0.4375rem] w-full max-w-64 gap-[2px]">
                          {part(r.win, "bg-good")}
                          {part(r.draw, "bg-ink-faint")}
                          {part(r.loss, "bg-blunder")}
                        </span>
                      )}
                    </td>
                    <td className="tabular py-1.5 pl-3 text-right sm:whitespace-nowrap sm:pl-4 text-ink-soft">{games.toLocaleString("en-GB")}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {/* Said in the open, not only behind the question mark: this column and the charts' "best" are different numbers on purpose. */}
          <p className="mt-2 text-caption text-ink-soft">
            The site&apos;s record includes the first games of a new account, which start from a set rating (1200 for most), so it can be higher than any rating you have held since. The charts below give your best after those games.
          </p>
        </Panel>
      )}

      {charts.length > 0 && (
        <div className="mt-5 grid items-start gap-5 lg:grid-cols-2">
          {charts.map((c, i) => (
            // An odd one out at the end takes the whole row, so no half of the page is left empty.
            <Panel key={c.id} id={c.id} title={c.title} about={c.about} className={charts.length % 2 === 1 && i === charts.length - 1 ? "lg:col-span-2" : ""}>
              <p className="text-small text-ink-soft">{c.line}</p>
              <div className="mt-2">{c.chart}</div>
            </Panel>
          ))}
        </div>
      )}

      {results && results.months.length > 0 && (
        <Panel id="months" title="Month by month" about={`Every game against a person. The rating is your last of the month${rating ? ` in ${rating.speed}` : ""}, and the change is from the month before.`} className="mt-5">
          <div className="max-h-80 overflow-y-auto">
            <table className="w-full text-small">
              <thead>
                <tr className="text-caption text-ink-soft">
                  <th scope="col" className="py-1.5 text-left font-normal">
                    Month
                  </th>
                  <th scope="col" className="py-1.5 pl-3 text-right sm:whitespace-nowrap sm:pl-4 font-normal">
                    Games
                  </th>
                  <th scope="col" className="w-[30%] py-1.5 pl-6 text-left font-normal">
                    Score
                  </th>
                  <th scope="col" className="py-1.5 pl-3 text-right sm:whitespace-nowrap sm:pl-4 font-normal">
                    Rating
                  </th>
                  <th scope="col" className="py-1.5 pl-3 text-right sm:whitespace-nowrap sm:pl-4 font-normal">
                    Change
                  </th>
                </tr>
              </thead>
              <tbody>
                {results.months.map((m) => (
                  <tr key={m.month} className="border-t border-line">
                    <th scope="row" className="py-1.5 text-left font-semibold">
                      {new Date(`${m.month}-15`).toLocaleDateString("en-GB", { month: "long", year: "numeric" })}
                    </th>
                    <td className="tabular py-1.5 pl-3 text-right sm:whitespace-nowrap sm:pl-4">{m.games}</td>
                    <td className="py-1.5 pl-6">
                      <span className="flex items-center gap-2">
                        <ShareBar part={m.score} whole={100} label={`You scored ${m.score}%`} className="min-w-0 flex-1" />
                        <span className="tabular w-9 shrink-0 text-right">{m.score}%</span>
                      </span>
                    </td>
                    <td className="tabular py-1.5 pl-3 text-right sm:whitespace-nowrap sm:pl-4 font-semibold">{m.rating ?? "–"}</td>
                    <td className={`tabular py-1.5 text-right ${(m.change ?? 0) > 0 ? "text-good" : (m.change ?? 0) < 0 ? "text-blunder" : "text-ink-soft"}`}>{m.change === null ? "" : `${m.change > 0 ? "+" : m.change < 0 ? "\u2212" : ""}${Math.abs(m.change)}`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      )}

      {puzzles.themes.length > 0 && (
        <Panel id="themes" title="Puzzle rating by theme" className="mt-5">
          <PuzzleThemes stats={puzzles} />
        </Panel>
      )}
    </>
  );
}

/** Progress in one place (PLAN-3 phase 31): level, skills passed, ratings, cards known, lessons done. */
export default function Page({ searchParams }: { searchParams: Promise<{ account?: string }> }) {
  return (
    <div className="page page-std">
      <PageHeader title="Insights" tabs={<SectionTabs of="/games/insights" />} />
      <Suspense
        fallback={
          <div className="mt-5 flex flex-col gap-5" aria-busy aria-label="Loading progress">
            <div className="grid grid-cols-2 gap-4 border-y border-line py-4 sm:grid-cols-3 xl:grid-cols-6">
              {Array.from({ length: 6 }, (_, i) => (
                <div key={i} className="skeleton h-14 w-full" />
              ))}
            </div>
            <div className="grid gap-5 lg:grid-cols-2">
              <div className="skeleton h-52 w-full rounded-panel" />
              <div className="skeleton h-52 w-full rounded-panel" />
            </div>
          </div>
        }
      >
        <Body searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

import { SectionTabs } from "@/components/ui/SectionTabs";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { PeriodSwitch } from "@/components/insights/PeriodSwitch";
import { BuildRepertoire } from "@/components/openings/BuildRepertoire";
import { More, Why } from "@/components/ui/More";
import { PageHeader } from "@/components/ui/PageHeader";
import { ShareBar } from "@/components/ui/Progress";
import { resolveAccountFilter } from "@/server/accounts";
import { periodOf } from "@/server/insights";
import { repertoirePlan } from "@/server/lesson-fit";
import { getProgress } from "@/server/lessons";
import { type OpeningLine, openingHistory } from "@/server/opening-history";
import { ROW_LINK } from "@/components/ui/Text";

export const metadata: Metadata = { title: "My openings" };

function Table({ rows, caption }: { rows: OpeningLine[]; caption: string }) {
  if (rows.length === 0) return <p className="mt-2 text-small text-ink-soft">No games yet.</p>;
  return (
    <div className="mt-3 overflow-x-auto rounded-panel border border-line bg-surface">
      <table className="w-full min-w-[44rem] text-small">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="border-b border-line text-caption text-ink-soft">
            <th scope="col" className="px-3 py-2 text-left font-normal">
              Opening
            </th>
            <th scope="col" className="px-2 py-2 text-left font-normal">
              Whose choice
            </th>
            <th scope="col" className="px-2 py-2 text-right font-normal">
              Games
            </th>
            <th scope="col" className="px-3 py-2 text-right font-normal">
              Your score
            </th>
            <th scope="col" className="py-2 pl-4 pr-3 text-left font-normal">
              Lesson for your side
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((o) => (
            <tr key={`${o.as}${o.family}`} className="border-t border-line align-top transition-colors hover:bg-surface-sunk">
              <th
                scope="row"
                className="whitespace-nowrap py-2.5 pl-3 pr-3 text-left font-semibold"
                title={
                  o.variations.length > 1
                    ? o.variations
                        .slice(0, 3)
                        .map((v) => `${v.name.includes(":") ? v.name.split(":").slice(1).join(":").trim() : "main line"} (${v.games})`)
                        .join(", ")
                    : undefined
                }
              >
                {o.family}
              </th>
              <td className="whitespace-nowrap px-2 py-2.5 text-ink-soft">{o.choice === "yours" ? "You play it" : "You face it"}</td>
              <td className="tabular px-2 py-2.5 text-right">{o.games.toLocaleString("en-GB")}</td>
              <td className="px-3 py-2.5">
                <span className="flex items-center justify-end gap-2">
                  <ShareBar part={o.score} whole={100} tone={o.games >= 10 && o.score < 45 ? "bad" : o.games >= 10 && o.score > 55 ? "good" : "brass"} label={`You score ${o.score}%`} className="w-16" />
                  <span className="tabular w-9 text-right font-semibold">{o.score}%</span>
                </span>
              </td>
              {/* The one column that gives: it takes the width that is left and cuts a long lesson name short, so every row of
                  both tables is one line (a long name used to wrap, and the rows under "As Black" were a line taller). */}
              <td className="w-[38%] max-w-0 truncate py-2.5 pl-4 pr-3">
                {o.lesson ? (
                  <span title={`${o.lesson.name}. Fits ${o.covered} of ${o.games} of these games.`}>
                    <Link href={`/learn/${o.lesson.slug}`} className={ROW_LINK}>
                      {o.lesson.name}
                    </Link>
                  </span>
                ) : o.other ? (
                  <span title={`${o.other.name}: the library's lesson for this opening. The games counted here leave its lines early, by your move or your opponent's, so it is the one to study.`}>
                    <Link href={`/learn/${o.other.slug}`} className={ROW_LINK}>
                      {o.other.name}
                    </Link>
                  </span>
                ) : (
                  <span className="text-ink-soft">None yet</span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

async function Body({ searchParams }: { searchParams: Promise<{ period?: string; account?: string }> }) {
  await connection();
  const sp = await searchParams;
  const period = periodOf(sp.period);
  const acct = await resolveAccountFilter(sp.account);
  const [h, plan, progress] = await Promise.all([openingHistory(period, acct.account), repertoirePlan().catch(() => Object.assign([], { covered: 0, of: 0 })), getProgress().catch(() => ({}) as Record<string, string[]>)]);
  const white = h.lines.filter((l) => l.as === "white" && l.games >= (period === "recent" ? 1 : 3));
  const black = h.lines.filter((l) => l.as === "black" && l.games >= (period === "recent" ? 1 : 3));
  const uncovered = h.lines.filter((l) => !l.lesson && !l.other).reduce((n, l) => n + l.games, 0);
  return (
    <div className="mt-4 flex flex-col gap-10">
      <div>
        <PeriodSwitch value={period} path="/games/openings" games={h.games} account={acct.param} accounts={acct.accounts} />
        <More label="How to read this" className="mt-2">
          Every opening in these games, by the color you had. &ldquo;You play it&rdquo; means the opening is your choice; &ldquo;you face it&rdquo; means your opponent chose it and you need an answer. An opening&apos;s variations are its tooltip.{" "}
          {h.named > 0 && `${Math.round((uncovered / h.named) * 100)}% of these games are in openings with no lesson for your side yet.`}{" "}
          The last column is the lesson to study for that opening; &ldquo;None yet&rdquo; means there is no lesson for it.
        </More>
      </div>
      {plan.length > 0 && (
        <section aria-labelledby="plan-heading">
          <div className="mb-3 flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <h2 id="plan-heading" className="text-h3">
              Your repertoire, from your games
            </h2>
            <Why label="How this is chosen">
              The lessons for the openings you met at least 8 times in the last 12 months, most played first. Learn these and you have an answer ready in {Math.round((plan.covered / Math.max(1, plan.of)) * 100)}% of those games.
            </Why>
          </div>
          <BuildRepertoire rows={plan.map((p) => ({ ...p, done: progress[p.slug]?.length ?? 0 }))} />
        </section>
      )}
      <section aria-labelledby="white-heading">
        <h2 id="white-heading" className="text-h3">
          As White
        </h2>
        <Table rows={white} caption="Your openings as White" />
      </section>
      <section aria-labelledby="black-heading">
        <h2 id="black-heading" className="text-h3">
          As Black
        </h2>
        <Table rows={black} caption="Your openings as Black" />
      </section>
    </div>
  );
}

/** My openings (PLAN-4 phase 32): what you play and face across your whole history, and what the library covers. */
export default function Page({ searchParams }: { searchParams: Promise<{ period?: string; account?: string }> }) {
  return (
    <div className="page page-std">
      <PageHeader title="My openings" tabs={<SectionTabs of="/games/openings" />} />
      <Suspense fallback={<div className="skeleton mt-6 h-96 w-full" />}>
        <Body searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

import { Sparkles, Target } from "lucide-react";
import Link from "next/link";
import { ButtonLink } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { More, Why } from "@/components/ui/More";
import { gameAccuracy } from "@/lib/chess/analysis";
import { accountGamesWhere, resolveAccountFilter } from "@/server/accounts";
import { gameCounts } from "@/server/games";
import { type Insights, type Period, buildInsights, loadFacts, periodOf } from "@/server/insights";
import { punishByPhase } from "@/server/training";
import { Num } from "@/components/ui/Text";
import { AccountSwitch, type AccountOption } from "./AccountSwitch";

/** What the Overall and Mistakes tabs of Insights both read (PLAN-6, item 17): the same games, counted once. */
export async function insightsData(searchParams: Promise<{ period?: string; account?: string }>) {
  const sp = await searchParams;
  const period = periodOf(sp.period);
  const acct = await resolveAccountFilter(sp.account);
  const { facts } = await loadFacts(period, acct.account);
  const [d, punish, counts] = await Promise.all([
    buildInsights(period, acct.account),
    punishByPhase(),
    gameCounts(accountGamesWhere(acct.account)),
  ]);
  // The record, the accuracy and the mistakes by colour, straight from the analysed games.
  const sides = (["white", "black"] as const).map((side) => {
    const list = facts.filter((g) => g.you === side);
    const wins = list.filter((g) => g.outcome === "win").length;
    const draws = list.filter((g) => g.outcome === "draw").length;
    const acc = list.map((g) => gameAccuracy(g.plies.map((x) => ({ loss: x.loss, mover: x.mover })), side));
    const mistakes = list.reduce((n, g) => n + g.plies.filter((x) => x.mover === side && (x.cls === "mistake" || x.cls === "blunder")).length, 0);
    return {
      side,
      games: list.length,
      wins,
      draws,
      losses: list.length - wins - draws,
      score: list.length ? Math.round(((wins + draws / 2) / list.length) * 100) : 0,
      accuracy: acc.length ? Math.round(acc.reduce((a, b) => a + b, 0) / acc.length) : 0,
      mistakes,
      perGame: list.length ? mistakes / list.length : 0,
    };
  });
  const games = facts.length;
  const wins = sides[0].wins + sides[1].wins;
  const draws = sides[0].draws + sides[1].draws;
  return {
    period,
    account: acct.account,
    accountParam: acct.param,
    accounts: acct.accounts,
    d,
    facts,
    punish,
    counts,
    sides,
    games,
    wins,
    draws,
    losses: games - wins - draws,
    score: games ? Math.round(((wins + draws / 2) / games) * 100) : 0,
    accuracy: games ? Math.round((sides[0].accuracy * sides[0].games + sides[1].accuracy * sides[1].games) / games) : 0,
    mistakeTotal: d.mistakes.reduce((n, m) => n + m.count, 0),
    yourMoves: d.phases.reduce((n, x) => n + x.moves, 0),
  };
}

export type InsightsData = Awaited<ReturnType<typeof insightsData>>;

/** Shown in place of either tab until five games are analysed. */
export function NotEnough({
  d,
  accounts,
  accountParam,
  path,
  period,
}: {
  d: Insights;
  accounts?: AccountOption[];
  accountParam?: string;
  path?: string;
  period?: Period;
}) {
  return (
    <div className="mt-4">
      {accounts && accounts.length > 1 && accountParam && path && (
        <div className="mb-4">
          <AccountSwitch accounts={accounts} value={accountParam} path={path} period={period} />
        </div>
      )}
      <div className="mt-4">
        <EmptyState
          title={d.imported === 0 ? "No games yet" : "Your games are still being reviewed"}
          body={
            d.imported === 0
              ? "Import your games from Lichess or Chess.com. Once a few are reviewed, this page shows what costs you points and what to practice."
              : `${d.analysed} of ${d.imported} games are reviewed so far. Insights appear once at least five are done.`
          }
          action={
            <ButtonLink href="/games" variant="primary">
              Go to My Games
            </ButtonLink>
          }
        />
      </div>
    </div>
  );
}

/** What to work on and what goes well: a name, one thing to do, and the reading behind a "?". */
export function Findings({ d, limit }: { d: Insights; limit?: number }) {
  const all = [...d.insights.filter((i) => i.tone === "work"), ...d.insights.filter((i) => i.tone === "good")];
  const items = limit ? all.slice(0, limit) : all;
  if (items.length === 0) return <p className="text-small text-ink-soft">Nothing stands out yet. More analyzed games will sharpen this.</p>;
  return (
    <ol className="border-t border-line">
      {items.map((i) => (
        <li key={i.id} className="flex flex-wrap items-start gap-x-3 gap-y-1 border-b border-line py-2.5 last:border-b-0">
          {i.tone === "good" ? <Sparkles aria-label="Going well" className="mt-0.5 size-4 shrink-0 text-good" /> : <Target aria-label="To work on" className="mt-0.5 size-4 shrink-0 text-brass-text" />}
          {/* The finding, and under it the one thing to do about it: every row the same shape, whatever the lengths. */}
          <span className="min-w-0 flex-1">
            <span className="block text-small font-semibold">{i.title}</span>
            <Link href={i.action.href} className="mt-0.5 inline-flex min-h-6 items-center text-small font-semibold text-brass-text underline-offset-2 hover:underline">
              {i.action.label}
            </Link>
          </span>
          <Why label={`About: ${i.title}`}>
            {i.reading}
            {i.example && (
              <>
                {" "}
                Latest example:{" "}
                <Link href={i.example.href} className="underline underline-offset-2 hover:text-ink">
                  {i.example.label}
                </Link>
                .
              </>
            )}
          </Why>
        </li>
      ))}
    </ol>
  );
}

export const MISTAKE_KIND: Record<string, string> = {
  hangs: "Left a piece or pawn to be taken",
  missedMaterial: "Missed a chance to win material",
  missedMate: "Missed a checkmate",
  allowsMate: "Allowed a mating attack",
  backRank: "Allowed a back-rank mate",
  fork: "Walked into a fork",
  material: "Lost material in an exchange",
  lineTactic: "Pins, skewers and discovered attacks",
  promotion: "Promotions missed or allowed",
  trade: "Traded when behind, or kept pieces on when ahead",
  kingSafety: "Weakened the castled king",
  habit: "Opening habits (early queen, same piece twice, knight on the rim)",
  other: "No single cause: the position got worse",
};

/** Which games and moves the numbers on the page count. */
export function Counted({ x, period }: { x: InsightsData; period: Period }) {
  const { d, counts } = x;
  return (
    <More label="What is counted" className="mt-4">
      <p>
        Over <Num>{x.yourMoves.toLocaleString("en-US")}</Num> of your moves in positions that were still in the balance.
        {d.time.gamesWithClock > 0 ? ` ${d.time.blundersShortOfTime} of ${d.time.blunders} blunders came with under a tenth of your clock left; ${d.time.lostOnTime} ${d.time.lostOnTime === 1 ? "game was" : "games were"} lost on time.` : ""}
      </p>
      {period === "all" && counts.total > d.analysed && (
        <p className="mt-1">
          You have <Num>{counts.total.toLocaleString("en-US")}</Num> games in all. This page counts the <Num>{d.analysed.toLocaleString("en-US")}</Num> that have been analyzed.
          {counts.skipped > 0 && ` ${counts.skipped.toLocaleString("en-US")} bullet ${counts.skipped === 1 ? "game is" : "games are"} kept for ratings, openings and habits but not analyzed.`}
          {counts.pending > 0 && ` ${counts.pending.toLocaleString("en-US")} ${counts.pending === 1 ? "is" : "are"} still being analyzed.`}
          {counts.error > 0 && (
            <>
              {" "}
              {counts.error.toLocaleString("en-US")} couldn&rsquo;t be analyzed; open {counts.error === 1 ? "it" : "them"} in{" "}
              <Link href="/games" className="font-semibold text-brass-text underline-offset-2 hover:underline">
                Games
              </Link>{" "}
              to try again.
              </>
          )}
        </p>
      )}
    </More>
  );
}

const cellHead = "py-1.5 text-right font-normal";

/** Your record and accuracy with each colour. */
export function ByColour({ x, mistakes = false }: { x: InsightsData; mistakes?: boolean }) {
  return (
    <table className="w-full text-small">
      <thead>
        <tr className="text-caption text-ink-soft">
          <th scope="col" className="py-1.5 text-left font-normal">
            You played
          </th>
          <th scope="col" className={cellHead}>
            Games
          </th>
          {mistakes ? (
            <>
              <th scope="col" className={cellHead}>
                Mistakes
              </th>
              <th scope="col" className={cellHead}>
                Per game
              </th>
            </>
          ) : (
            <>
              <th scope="col" className={cellHead}>
                Won
              </th>
              <th scope="col" className={cellHead}>
                Drawn
              </th>
              <th scope="col" className={cellHead}>
                Lost
              </th>
              <th scope="col" className={cellHead}>
                Score
              </th>
            </>
          )}
          <th scope="col" className={cellHead}>
            Accuracy
          </th>
        </tr>
      </thead>
      <tbody>
        {x.sides.map((s) => (
          <tr key={s.side} className="border-t border-line">
            <th scope="row" className="py-1.5 text-left font-semibold">
              <span aria-hidden className={`mr-2 inline-block size-3 translate-y-[1px] rounded-[3px] border border-line-strong ${s.side === "white" ? "bg-[#f4f1e8]" : "bg-[#1d211f]"}`} />
              {s.side === "white" ? "White" : "Black"}
            </th>
            <td className="tabular py-1.5 pl-3 text-right sm:whitespace-nowrap sm:pl-4">{s.games}</td>
            {mistakes ? (
              <>
                <td className="tabular py-1.5 pl-3 text-right sm:whitespace-nowrap sm:pl-4">{s.mistakes}</td>
                <td className="tabular py-1.5 pl-3 text-right sm:whitespace-nowrap sm:pl-4 font-semibold">{s.perGame.toFixed(1)}</td>
              </>
            ) : (
              <>
                <td className="tabular py-1.5 pl-3 text-right sm:whitespace-nowrap sm:pl-4">{s.wins}</td>
                <td className="tabular py-1.5 pl-3 text-right sm:whitespace-nowrap sm:pl-4">{s.draws}</td>
                <td className="tabular py-1.5 pl-3 text-right sm:whitespace-nowrap sm:pl-4">{s.losses}</td>
                <td className="tabular py-1.5 pl-3 text-right sm:whitespace-nowrap sm:pl-4 font-semibold">{s.score}%</td>
              </>
            )}
            <td className="tabular py-1.5 pl-3 text-right sm:whitespace-nowrap sm:pl-4 font-semibold">{s.accuracy}%</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

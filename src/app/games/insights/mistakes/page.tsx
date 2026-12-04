import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { PeriodSwitch } from "@/components/insights/PeriodSwitch";
import { ByColour, Counted, MISTAKE_KIND, NotEnough, insightsData } from "@/components/insights/shared";
import { PageHeader } from "@/components/ui/PageHeader";
import { Figure, Figures, Panel } from "@/components/ui/Panel";
import { ShareBar } from "@/components/ui/Progress";
import { SectionTabs } from "@/components/ui/SectionTabs";
import { Num } from "@/components/ui/Text";

export const metadata: Metadata = { title: "Your mistakes, counted" };

const PHASE = { opening: "Opening", middlegame: "Middlegame", endgame: "Endgame" } as const;
const more = "font-semibold text-brass-text underline-offset-2 hover:underline";

async function Body({ searchParams }: { searchParams: Promise<{ period?: string; account?: string }> }) {
  await connection();
  const x = await insightsData(searchParams);
  const { d, period, punish, accountParam, accounts } = x;
  if (d.analysed < 5) return <NotEnough d={d} accounts={accounts} accountParam={accountParam} path="/games/insights/mistakes" period={period} />;
  const chances = punish.reduce((n, p) => n + p.chances, 0);
  const found = punish.reduce((n, p) => n + p.found, 0);
  const worst = [...d.phases].filter((p) => p.moves > 0).sort((a, b) => b.mistakesPer100 - a.mistakesPer100)[0];

  // Every move of yours after the opening book, with what it cost, counted several ways.
  const bad = (cls: string | null) => cls === "mistake" || cls === "blunder";
  const severity = { inaccuracy: 0, mistake: 0, blunder: 0 };
  const bands = [
    { label: "Moves 1 to 10", upTo: 10 },
    { label: "Moves 11 to 20", upTo: 20 },
    { label: "Moves 21 to 30", upTo: 30 },
    { label: "Moves 31 to 40", upTo: 40 },
    { label: "Move 41 and after", upTo: Infinity },
  ].map((b) => ({ ...b, moves: 0, bad: 0 }));
  const standing = [
    { label: "When winning", from: 80, to: 101 },
    { label: "When better", from: 60, to: 80 },
    { label: "When level", from: 40, to: 60 },
    { label: "When worse", from: 20, to: 40 },
    { label: "When losing", from: -1, to: 20 },
  ].map((b) => ({ ...b, moves: 0, bad: 0 }));
  const clockBands = [
    { label: "Over half your time left", from: 0.5, to: 2 },
    { label: "A fifth to a half", from: 0.2, to: 0.5 },
    { label: "A tenth to a fifth", from: 0.1, to: 0.2 },
    { label: "Under a tenth", from: -1, to: 0.1 },
  ].map((b) => ({ ...b, moves: 0, bad: 0 }));
  const firstBad: number[] = [];
  let clean = 0;
  let costliest = 0;
  for (const g of x.facts) {
    let first: number | null = null;
    g.plies.forEach((p, i) => {
      if (p.mover !== g.you || p.book) return;
      const move = Math.floor(i / 2) + 1;
      if (p.cls === "inaccuracy" || p.cls === "mistake" || p.cls === "blunder") severity[p.cls]++;
      const isBad = bad(p.cls);
      if (isBad && first === null) first = move;
      if (isBad) costliest = Math.max(costliest, p.loss);
      const band = bands.find((b) => move <= b.upTo)!;
      band.moves++;
      if (isBad) band.bad++;
      // How you stood before the move: your winning chances after it, plus what it cost.
      const after = g.you === "white" ? p.whiteWin : 100 - p.whiteWin;
      const before = Math.min(100, after + p.loss);
      const st = standing.find((b) => before >= b.from && before < b.to);
      if (st) {
        st.moves++;
        if (isBad) st.bad++;
      }
      if (p.clock !== undefined && g.baseSeconds) {
        const share = p.clock / g.baseSeconds;
        const cb = clockBands.find((b) => share >= b.from && share < b.to);
        if (cb) {
          cb.moves++;
          if (isBad) cb.bad++;
        }
      }
    });
    if (first === null) clean++;
    else firstBad.push(first);
  }
  firstBad.sort((a, b) => a - b);
  const typicalFirst = firstBad.length ? firstBad[Math.floor(firstBad.length / 2)] : null;
  const per100 = (b: { moves: number; bad: number }) => (b.moves ? Math.round((b.bad / b.moves) * 1000) / 10 : 0);
  const rateTable = (rows: { label: string; moves: number; bad: number }[], first: string) => {
    const top = Math.max(1, ...rows.map(per100));
    return (
      <table className="w-full table-fixed text-small">
        <colgroup>
          <col />
          <col className="w-16" />
          <col className="w-16" />
          <col className="w-[30%]" />
        </colgroup>
        <thead>
          <tr className="text-caption text-ink-soft">
            <th scope="col" className="py-1.5 text-left font-normal">
              {first}
            </th>
            <th scope="col" className="py-1.5 pl-3 text-right sm:whitespace-nowrap sm:pl-4 font-normal">
              Moves
            </th>
            <th scope="col" className="py-1.5 pl-3 text-right sm:whitespace-nowrap sm:pl-4 font-normal">
              Mistakes
            </th>
            <th scope="col" className="py-1.5 pl-4 text-left font-normal">
              Per 100 moves
            </th>
          </tr>
        </thead>
        <tbody>
          {rows
            .filter((r) => r.moves > 0)
            .map((r) => (
              <tr key={r.label} className="border-t border-line">
                <th scope="row" className="truncate py-1.5 text-left font-semibold" title={r.label}>
                  {r.label}
                </th>
                <td className="tabular py-1.5 pl-3 text-right sm:whitespace-nowrap sm:pl-4">{r.moves.toLocaleString("en-GB")}</td>
                <td className="tabular py-1.5 pl-3 text-right sm:whitespace-nowrap sm:pl-4">{r.bad}</td>
                <td className="py-1.5 pl-4">
                  <span className="flex items-center gap-2">
                    <ShareBar part={per100(r)} whole={top} tone="bad" label={`${per100(r)} mistakes per 100 moves`} className="min-w-0 flex-1" />
                    <span className="tabular w-9 shrink-0 text-right font-semibold">{per100(r)}</span>
                  </span>
                </td>
              </tr>
            ))}
        </tbody>
      </table>
    );
  };

  return (
    <>
      <div className="mt-4">
        <PeriodSwitch value={period} path="/games/insights/mistakes" games={x.games} account={accountParam} accounts={accounts} />
      </div>

      <section aria-labelledby="numbers-heading" className="mt-5 border-y border-line-strong py-4">
        <h2 id="numbers-heading" className="sr-only">
          The numbers
        </h2>
        <Figures fit>
          <Figure label="Mistakes and blunders" value={x.mistakeTotal.toLocaleString("en-GB")} />
          <Figure label="A game" value={x.games ? (x.mistakeTotal / x.games).toFixed(1) : "0"} />
          <Figure label="Blunders" value={severity.blunder} title="Moves that cost 20 points of winning chance or more" />
          <Figure label="Inaccuracies" value={severity.inaccuracy} title="Small slips: 5 to 10 points" />
          <Figure label="First one, typically" value={typicalFirst ? `move ${typicalFirst}` : "–"} title="The middle value of the move number of your first mistake in a game" />
          <Figure label="Games with none" value={clean} picture={<ShareBar part={clean} whole={x.games} count tone="good" label={`${clean} of ${x.games} games without a mistake or blunder`} className="max-w-32" />} />
          <Figure label="Most often in" value={worst ? PHASE[worst.phase] : "–"} title={worst ? `${worst.mistakesPer100} mistakes per 100 moves there` : undefined} />
          {d.time.gamesWithClock > 0 && (
            <Figure
              label="Blunders short of time"
              value={d.time.blunders ? `${Math.round((d.time.blundersShortOfTime / d.time.blunders) * 100)}%` : "–"}
              picture={d.time.blunders ? <ShareBar part={d.time.blundersShortOfTime} whole={d.time.blunders} count tone="bad" label={`${d.time.blundersShortOfTime} of ${d.time.blunders} blunders came with under a tenth of your clock left`} className="max-w-40" /> : undefined}
            />
          )}
          {chances > 0 && <Figure label="Their mistakes you punished" value={`${Math.round((found / chances) * 100)}%`} picture={<ShareBar part={found} whole={chances} count tone="good" label={`You took ${found} of ${chances} chances`} className="max-w-40" />} />}
        </Figures>
      </section>

      <div className="mt-5 grid items-start gap-5 lg:grid-cols-2">
        <Panel
          id="kind"
          title="By kind"
          about={'What went wrong, from the facts of the position. "Practice five like this" gives you puzzles with the same pattern as your latest one.'}
          aside={
            <Link href="/train/mistakes" className={more}>
              Fix them
            </Link>
          }
        >
          <table className="w-full text-small">
            <thead>
              <tr className="text-caption text-ink-soft">
                <th scope="col" className="py-1.5 text-left font-normal">
                  Kind
                </th>
                <th scope="col" className="w-36 py-1.5 pl-3 text-left font-normal sm:w-44">
                  Share of all
                </th>
              </tr>
            </thead>
            <tbody>
              {d.mistakes.map((m) => (
                <tr key={m.kind} className="border-t border-line">
                  <th scope="row" className="py-1.5 text-left font-normal">
                    {MISTAKE_KIND[m.kind] ?? m.kind}
                    {/* On a line of its own: after the words it read as the end of the sentence. */}
                    {m.like && (
                      <Link href={`/train/puzzles?like=${encodeURIComponent(m.like)}`} className={`mt-0.5 block w-fit text-caption ${more}`}>
                        Practice five like this
                      </Link>
                    )}
                  </th>
                  <td className="py-1.5 pl-3">
                    <ShareBar part={m.count} whole={x.mistakeTotal} count tone="ink" label={`${m.count} of ${x.mistakeTotal}`} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>

        <div className="flex min-w-0 flex-col gap-5">
          <Panel id="phase" title="Where they happen" about="Counting only your moves in positions that were still in the balance.">
            <table className="w-full text-small">
              <thead>
                <tr className="text-caption text-ink-soft">
                  <th scope="col" className="py-1.5 text-left font-normal">
                    Phase
                  </th>
                  <th scope="col" className="py-1.5 pl-3 text-right sm:whitespace-nowrap sm:pl-4 font-normal">
                    Your moves
                  </th>
                  <th scope="col" className="py-1.5 pl-3 text-right sm:whitespace-nowrap sm:pl-4 font-normal">
                    Accuracy
                  </th>
                  <th scope="col" className="py-1.5 pl-3 text-right sm:whitespace-nowrap sm:pl-4 font-normal">
                    Per 100 moves
                  </th>
                  <th scope="col" className="py-1.5 pl-3 text-right sm:whitespace-nowrap sm:pl-4 font-normal">
                    One every
                  </th>
                </tr>
              </thead>
              <tbody>
                {d.phases.map((ph) => (
                  <tr key={ph.phase} className="border-t border-line">
                    <th scope="row" className="py-1.5 text-left font-semibold">
                      {PHASE[ph.phase]}
                    </th>
                    <td className="tabular py-1.5 pl-3 text-right sm:whitespace-nowrap sm:pl-4">{ph.moves.toLocaleString("en-GB")}</td>
                    <td className="tabular py-1.5 pl-3 text-right sm:whitespace-nowrap sm:pl-4 font-semibold">{ph.accuracy}%</td>
                    <td className="tabular py-1.5 pl-3 text-right sm:whitespace-nowrap sm:pl-4">{ph.mistakesPer100}</td>
                    <td className="tabular py-1.5 pl-3 text-right sm:whitespace-nowrap sm:pl-4 text-ink-soft">{ph.mistakesPer100 > 0 ? `${Math.round(100 / ph.mistakesPer100)} moves` : "–"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Panel>

          <Panel id="colour" title="By color">
            <ByColour x={x} mistakes />
          </Panel>

          <Panel id="severity" title="By how much they cost" about="An inaccuracy costs 5 to 10 points of winning chance, a mistake 10 to 20, a blunder 20 or more.">
            <ul className="flex flex-col gap-2.5 text-small">
              {(
                [
                  ["Inaccuracies", severity.inaccuracy, "inaccuracy"],
                  ["Mistakes", severity.mistake, "mistake"],
                  ["Blunders", severity.blunder, "bad"],
                ] as const
              ).map(([name, n, tone]) => (
                <li key={name} className="flex items-center gap-3">
                  <span className="w-24 shrink-0 font-semibold">{name}</span>
                  <ShareBar part={n} whole={severity.inaccuracy + severity.mistake + severity.blunder} tone={tone} label={`${n} ${name.toLowerCase()}`} className="min-w-0 flex-1" />
                  <span className="tabular w-10 shrink-0 text-right font-semibold">{n}</span>
                  <span className="tabular w-20 shrink-0 text-right text-caption text-ink-soft">{x.games ? (n / x.games).toFixed(1) : 0} a game</span>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-caption text-ink-soft">Your costliest single move lost <Num>{Math.round(costliest)}</Num> points of winning chance.</p>
          </Panel>

          {chances > 0 && (
            <Panel
              id="punish"
              title="Their mistakes you punished"
              about="Moments when your opponent left something to win, and whether you took it."
              aside={
                <Link href="/train/punish" className={more}>
                  Practice them
                </Link>
              }
            >
              <ul className="flex flex-col gap-2.5">
                {punish
                  .filter((p) => p.chances > 0)
                  .map((p) => (
                    <li key={p.phase} className="flex items-center gap-3 text-small">
                      <span className="w-24 shrink-0 font-semibold">{PHASE[p.phase]}</span>
                      <ShareBar part={p.found} whole={p.chances} count tone="good" label={`${PHASE[p.phase]}: ${p.found} of ${p.chances} taken`} className="min-w-0 flex-1" />
                    </li>
                  ))}
              </ul>
            </Panel>
          )}
        </div>
      </div>

      <div className="mt-5 grid items-start gap-5 lg:grid-cols-2">
        <Panel id="move-number" title="By move number" about="Your moves after the opening book, and how many of them were mistakes or blunders.">
          {rateTable(bands, "Part of the game")}
        </Panel>
        <Panel id="standing" title="By how you stood" about="Your winning chances before the move: winning is 80% or more, better 60 to 80, level 40 to 60, worse 20 to 40, losing under 20.">
          {rateTable(standing, "Before the move")}
        </Panel>
        {clockBands.some((b) => b.moves > 0) && (
          <Panel id="clock" title="By the time you had left" about="The time on your clock after the move, as a share of the time you started with. Games without clock times are left out.">
            {rateTable(clockBands, "Clock")}
          </Panel>
        )}
      </div>

      <Counted x={x} period={period} />
    </>
  );
}

/** Insights, Mistakes (PLAN-6, item 17): every mistake and blunder counted by kind, by phase and by colour. */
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

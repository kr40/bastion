import { SectionTabs } from "@/components/ui/SectionTabs";
import { PageHeader } from "@/components/ui/PageHeader";
import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { Board } from "@/components/board/Board";
import { MoveText } from "@/components/board/MoveText";
import { AccountSwitch } from "@/components/insights/AccountSwitch";
import { ButtonLink } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { sideToMove, uciSquares } from "@/lib/chess/position";
import { resolveAccountFilter } from "@/server/accounts";
import { openingLeaks } from "@/server/prep";

export const metadata: Metadata = { title: "Fix my leaks" };

async function List({ searchParams }: { searchParams: Promise<{ account?: string }> }) {
  await connection();
  const acct = await resolveAccountFilter((await searchParams).account);
  const leaks = await openingLeaks(12, acct.account);
  if (leaks.length === 0) {
    return (
      <div className="mt-4">
        {acct.accounts.length > 1 && (
          <div className="mb-4">
            <AccountSwitch accounts={acct.accounts} value={acct.param} path="/learn/prep/leaks" />
          </div>
        )}
        <EmptyState
          title="No leaks found yet"
          body="Once some of your games are imported and analyzed, the opening positions where you lose the most ground show up here, worst first."
          action={
            <ButtonLink href="/games" variant="primary">
              Import my games
            </ButtonLink>
          }
        />
      </div>
    );
  }
  return (
    <>
      {acct.accounts.length > 1 && (
        <div className="mt-4">
          <AccountSwitch accounts={acct.accounts} value={acct.param} path="/learn/prep/leaks" />
        </div>
      )}
      <ol className="mt-6 flex flex-col gap-4">
      {leaks.map((l, i) => {
        const side = sideToMove(l.fen);
        const [from, to] = uciSquares(l.bestUci);
        return (
          <li key={l.key} className="grid gap-4 rounded-panel border border-line bg-surface p-4 sm:grid-cols-[220px_1fr] sm:p-5">
            <div className="w-[220px]">
              <Board
                fen={l.fen}
                orientation={side}
                arrows={[{ from, to, tone: "good" }]}
                marks={[
                  { square: from, tone: "focus" },
                  { square: to, tone: "good" },
                ]}
                sound={false}
                label={`Leak ${i + 1}`}
              />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
                <p className="font-display text-h3 leading-snug">
                  {l.openingName ? `${l.openingName} · ` : ""}Move {l.moveLabel.replace(/[.…]$/, "")}
                </p>
                <span className="rounded-full border border-line bg-surface px-2 py-0.5 text-caption font-semibold text-ink-soft">
                  As {side === "white" ? "White" : "Black"}
                </span>
              </div>
              <dl className="mt-2.5 grid max-w-lg grid-cols-2 items-end gap-x-6 gap-y-3 sm:grid-cols-4" title={`You played ${l.played} here in ${l.times} ${l.times === 1 ? "game" : "games"}, losing about ${Math.round(l.avgLoss)} points of winning chances each time. Better was ${l.best}.`}>
                <div>
                  <dt className="whitespace-nowrap text-caption text-ink-soft">You played</dt>
                  <dd className="text-body font-semibold text-blunder">
                    <MoveText san={l.played} />
                  </dd>
                </div>
                <div>
                  <dt className="whitespace-nowrap text-caption text-ink-soft">Better</dt>
                  <dd className="text-body font-semibold text-good">
                    <MoveText san={l.best} />
                  </dd>
                </div>
                <div>
                  <dt className="whitespace-nowrap text-caption text-ink-soft">Games</dt>
                  <dd className="tabular text-body font-semibold">{l.times}</dd>
                </div>
                <div>
                  <dt className="whitespace-nowrap text-caption text-ink-soft">Cost / game</dt>
                  <dd className="tabular text-body font-semibold">{Math.round(l.avgLoss)}%</dd>
                </div>
              </dl>
              <div className="mt-3 flex flex-wrap gap-2">
                <ButtonLink href={`/games/${l.gameIds[0]}?ply=${l.ply}`} variant="secondary">
                  See the game
                </ButtonLink>
                <ButtonLink href={`/train/practice?side=${side}&fen=${encodeURIComponent(l.fen)}`} variant="quiet">
                  Play from here vs Maia
                </ButtonLink>
                <ButtonLink href={`/learn/prep/board?side=${side}&fen=${encodeURIComponent(l.fen)}`} variant="quiet">
                  Prep board
                </ButtonLink>
              </div>
            </div>
          </li>
        );
      })}
      </ol>
    </>
  );
}

export default function Page({ searchParams }: { searchParams: Promise<{ account?: string }> }) {
  return (
    <div className="page page-std">
      <PageHeader
        title="My openings"
        tabs={<SectionTabs of="/games/openings" />}
        meta="The opening moves that cost you most in your analyzed games."
      />
      <Suspense fallback={<div className="skeleton mt-6 h-64 w-full" />}>
        <List searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

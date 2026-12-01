import { Thumb } from "@/components/watch/Thumb";
import { Radio } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { EmptyState } from "@/components/ui/EmptyState";
import { ChessTv, Headlines } from "@/components/watch/ChessTv";
import { PageHeader } from "@/components/ui/PageHeader";
import { SectionTabs } from "@/components/ui/SectionTabs";
import { chessNow, newsEnabled } from "@/server/news";
import { timeOfDay } from "@/lib/region";
import { regionOrDefault } from "@/server/region";
import { type Tour, broadcasts } from "@/server/watch";
import { englishName } from "@/lib/watch/about";

export const metadata: Metadata = { title: "Watch" };

/** One tournament as a card: its picture, its name, where and when, and whether a round is being played. */
function TourCard({ t, when }: { t: Tour; when: (at: number) => string }) {
  const days = t.dates.length ? [...new Set(t.dates.map((d) => when(d)))].join(" to ") : null;
  return (
    <li>
      <Link href={`/watch/${t.id}`} className="group block">
        {/* The event's own picture, from the broadcast, in the app's frame: a hairline border, and turned down a little in the dark theme. */}
        <span className="relative block aspect-[2/1] overflow-hidden rounded-panel border border-line-strong bg-surface">
          <Thumb src={t.image} className="size-full border-0 ring-1 ring-inset ring-line" imgClassName="group-hover:opacity-90" />
          {t.round?.ongoing && (
            <span className="absolute left-2 top-2 inline-flex items-center gap-1 rounded-full bg-paper/90 px-2 py-0.5 text-caption font-semibold text-blunder">
              <Radio aria-hidden className="size-3.5" />
              Live
            </span>
          )}
        </span>
        <span className="mt-2 block text-body font-semibold leading-snug group-hover:underline group-hover:underline-offset-4">{t.name}</span>
        <span className="mt-0.5 block text-caption text-ink-soft">{[t.round?.ongoing ? `${t.round.name} now` : t.round?.startsAt && !t.round.finished ? `${t.round.name}: ${when(t.round.startsAt)}` : days, t.place].filter(Boolean).join(", ")}</span>
        {t.players && <span className="mt-0.5 block truncate text-caption text-ink-soft">{t.players}</span>}
      </Link>
    </li>
  );
}

async function Body() {
  await connection();
  if (!(await newsEnabled())) {
    return (
      <div className="mt-8">
        <EmptyState title="Events from the internet are switched off" body="Turn on Chess now in Settings, Your games, and the tournaments being played appear here." />
      </div>
    );
  }
  const [all, now, region] = await Promise.all([broadcasts(), chessNow().catch(() => null), regionOrDefault()]);
  const when = (at: number) => new Date(at).toLocaleString("en-GB", { timeZone: region.timeZone, day: "numeric", month: "short", ...timeOfDay(region) });
  const date = (at: number) => new Date(at).toLocaleDateString("en-GB", { timeZone: region.timeZone, day: "numeric", month: "short" });
  if (!all) {
    return (
      <div className="mt-8">
        <EmptyState title="Couldn't reach the broadcasts" body="The list of tournaments comes from Lichess over the internet. Check the connection and open this page again." />
      </div>
    );
  }
  // A round being played comes first. (Events named in another script are not in the list at all.)
  const order = (t: Tour) => (t.round?.ongoing ? 0 : 2) - t.tier / 10;
  const byInterest = (list: Tour[]) => [...list].sort((a, b) => order(a) - order(b));
  // The big events: the broadcast's own two highest ranks, those under way and then those still to begin. Its
  // highest rank is always one; the second is too, except for the site's own shows ("Ladder Legends by Lichess"),
  // which it ranks with the tournaments.
  const big = (t: Tour) => t.tier >= 5 || (t.tier === 4 && !/lichess/i.test(t.name));
  const top = [...byInterest(all.live.filter(big)), ...all.upcoming.filter(big)];
  // The smaller events: only those whose name is written in English (the big ones are shown whatever their name).
  const readable = (t: Tour) => big(t) || englishName(t.name);
  const smaller = all.live.filter((t) => !big(t) && englishName(t.name));
  // Live now: a round is being played. Upcoming: everything else that is not over, whether the event has begun
  // (its next round is to come) or not (its first is), soonest first.
  // The big events that are being played are listed here as well, first: "Live now" without the biggest game of
  // the day read as if the app had missed it.
  const rest = [...byInterest(all.live.filter((t) => big(t) && t.round?.ongoing)), ...byInterest(smaller.filter((t) => t.round?.ongoing))];
  const waiting = [...smaller.filter((t) => !t.round?.ongoing), ...all.upcoming.filter((t) => !big(t) && englishName(t.name))].sort((a, b) => (a.round?.startsAt ?? Infinity) - (b.round?.startsAt ?? Infinity) || b.tier - a.tier);
  const SHOWN = 8;
  // Two lines a row: the event's name on the first, with room to be read; the round, and when it starts, on the second.
  const row = (t: Tour) => (
    <li key={t.id} className="min-w-0 border-b border-line">
      <Link href={`/watch/${t.id}`} className="group flex items-start gap-2 py-2 text-small">
        <Radio aria-label="Being played now" className="mt-1 size-3.5 shrink-0 text-blunder" />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-semibold group-hover:underline group-hover:underline-offset-4" title={t.name}>
            {t.name}
          </span>
          <span className="block text-caption text-ink-soft">{t.round?.name ?? ""}</span>
        </span>
      </Link>
    </li>
  );
  const next = (t: Tour) => (
    <li key={t.id} className="min-w-0 border-b border-line">
      <Link href={`/watch/${t.id}`} className="group block py-2 text-small">
        <span className="block truncate font-semibold group-hover:underline group-hover:underline-offset-4" title={t.name}>
          {t.name}
        </span>
        <span className="block text-caption text-ink-soft">
          {t.round?.name ?? ""}
          {t.round?.startsAt && !t.round.finished ? <span className="tabular ml-1.5 font-semibold text-ink">{when(t.round.startsAt)}</span> : t.round?.finished ? " finished" : ""}
        </span>
      </Link>
    </li>
  );
  const list = (items: Tour[], draw: (t: Tour) => React.ReactNode, label: string) => (
    <>
      <ul className="mt-3 grid grid-cols-1 gap-x-8 border-t border-line sm:grid-cols-2">{items.slice(0, SHOWN).map(draw)}</ul>
      {items.length > SHOWN && (
        <details className="group/more flex flex-col">
          {/* Under the list when it is open, so it can be closed again from where you finished reading. */}
          <summary className="order-last mt-2 inline-flex min-h-8 cursor-pointer list-none items-center self-start text-small font-semibold text-brass-text underline-offset-4 hover:underline [&::-webkit-details-marker]:hidden" aria-label={`More of ${label}`}>
            <span className="group-open/more:hidden">See {items.length - SHOWN} more</span>
            <span className="hidden group-open/more:inline">Show fewer</span>
          </summary>
          <ul className="grid grid-cols-1 gap-x-8 sm:grid-cols-2">{items.slice(SHOWN, 80).map(draw)}</ul>
        </details>
      )}
    </>
  );
  const grid = "mt-4 grid gap-x-5 gap-y-7 sm:grid-cols-2 lg:grid-cols-3";
  return (
    <div className="mt-6 grid gap-x-10 gap-y-10 xl:grid-cols-[minmax(0,1fr)_minmax(0,20rem)]">
      <div className="flex min-w-0 flex-col gap-10">
        <section aria-labelledby="top-heading">
          <h2 id="top-heading" className="text-h3">
            The big events
          </h2>
          {top.length === 0 ? (
            <p className="mt-2 text-small text-ink-soft">None is being played or about to begin.</p>
          ) : (
            <ul className={grid}>
              {top.map((t) => (
                <TourCard key={t.id} t={t} when={when} />
              ))}
            </ul>
          )}
        </section>
        {rest.length > 0 && (
          <section aria-labelledby="more-heading">
            <h2 id="more-heading" className="text-h3">
              Live now
            </h2>
            {list(rest, row, "the events being played")}
          </section>
        )}
        {waiting.length > 0 && (
          <section aria-labelledby="waiting-heading">
            <h2 id="waiting-heading" className="text-h3">
              Upcoming
            </h2>
            {list(waiting, next, "the events between rounds")}
          </section>
        )}
        {all.past.length > 0 && (
          <section aria-labelledby="past-heading">
            <h2 id="past-heading" className="text-h3">
              Just finished
            </h2>
            <ul className={grid}>
              {all.past.filter(readable).slice(0, 6).map((t) => (
                <TourCard key={t.id} t={t} when={date} />
              ))}
            </ul>
          </section>
        )}
      </div>

      <aside aria-labelledby="news-heading" className="flex min-w-0 flex-col gap-6">
        <section className="rounded-panel border border-line bg-surface p-5">
          <h2 id="news-heading" className="text-h3">
            News
          </h2>
          {!now || now.news.length === 0 ? (
            <p className="mt-2 text-small text-ink-soft">No headlines could be read just now.</p>
          ) : (
            <>
              <Headlines news={now.news.slice(0, 8)} date={date} />
              {now.news.length > 0 && (
                <Link href="/watch/news" className="mt-2 inline-flex min-h-8 items-center text-small font-semibold text-brass-text underline-offset-4 hover:underline">
                  All the news, with pictures
                </Link>
              )}
            </>
          )}
          <p className="mt-3 text-caption text-ink-soft">
            Headlines from Chess.com, ChessBase, FIDE, The Week in Chess, Lichess and Chessdom. More chess news:{" "}
            <a href="https://www.chessbase.in/" target="_blank" rel="noreferrer" className="font-semibold text-brass-text underline-offset-2 hover:underline">
              ChessBase India
            </a>
            .
          </p>
        </section>
        <div className="rounded-panel border border-line bg-surface p-5">
          <Suspense fallback={<div className="skeleton h-40 w-full" />}>
            <ChessTv />
          </Suspense>
        </div>
      </aside>
    </div>
  );
}

/** Watch (PLAN-6): tournaments being broadcast, opened on the app's own board, and the chess news. */
export default function Page() {
  return (
    <div className="page">
      <PageHeader title="Watch" tabs={<SectionTabs of="/watch" />} />
      <Suspense fallback={<div className="skeleton mt-6 h-96 w-full" />}>
        <Body />
      </Suspense>
    </div>
  );
}

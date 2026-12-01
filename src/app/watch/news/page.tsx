import { ExternalLink } from "lucide-react";
import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";
import { SectionTabs } from "@/components/ui/SectionTabs";
import { Thumb } from "@/components/watch/Thumb";
import { type Headline, chessNow, newsEnabled } from "@/server/news";
import { regionOrDefault } from "@/server/region";

export const metadata: Metadata = { title: "News" };

const sourceTag = "rounded-full bg-surface-sunk px-2 py-0.5 text-caption font-semibold text-ink";

async function Body() {
  await connection();
  if (!(await newsEnabled())) {
    return (
      <div className="mt-8">
        <EmptyState title="News from the internet is switched off" body="Turn on Chess now in Settings, Your games, and the headlines appear here." />
      </div>
    );
  }
  const [now, region] = await Promise.all([chessNow().catch(() => null), regionOrDefault()]);
  const date = (at: number) => new Date(at).toLocaleDateString("en-GB", { timeZone: region.timeZone, day: "numeric", month: "short" });
  const news = now?.news ?? [];
  if (news.length === 0) return <p className="mt-6 text-body text-ink-soft">No headlines could be read just now.</p>;
  // The three newest that come with a picture lead the page; the rest follow as a list.
  const lead = news.filter((n) => n.image).slice(0, 3);
  const rest = news.filter((n) => !lead.includes(n));
  const meta = (n: Headline) => (
    <span className="flex flex-wrap items-center gap-2 text-caption text-ink-soft">
      <span className={sourceTag}>{n.source}</span>
      {n.at ? date(n.at) : null}
    </span>
  );
  return (
    <div className="mt-6 flex max-w-[64rem] flex-col gap-10">
      {lead.length > 0 && (
        <ul className="flex flex-col gap-7">
          {lead.map((n) => (
            <li key={n.url}>
              {/* When the picture can't be had the frame goes too, and the words take the full width. */}
              <a href={n.url} target="_blank" rel="noreferrer" className="group flex flex-col items-start gap-x-6 gap-y-3 sm:flex-row">
                <Thumb src={n.image} className="aspect-video w-full rounded-panel sm:w-[22rem]" imgClassName="transition-opacity group-hover:opacity-90" />
                <span className="min-w-0 flex-1">
                  {meta(n)}
                  <span className="mt-2 block font-display text-h3 leading-snug group-hover:underline group-hover:underline-offset-4">{n.title}</span>
                  {n.summary && <span className="mt-2 block max-w-[60ch] text-body text-ink-soft">{n.summary}</span>}
                  <span className="mt-3 inline-flex h-9 items-center gap-1.5 rounded-control border border-line-strong px-3 text-small font-semibold group-hover:border-ink-soft">
                    Read on {n.source}
                    <ExternalLink aria-hidden className="size-3.5" />
                    <span className="sr-only"> (opens in a new tab)</span>
                  </span>
                </span>
              </a>
            </li>
          ))}
        </ul>
      )}
      {rest.length > 0 && (
        <section aria-labelledby="more-news-heading">
          <h2 id="more-news-heading" className="text-h3">
            More headlines
          </h2>
          <ul className="mt-3 grid gap-x-10 border-t border-line sm:grid-cols-2">
            {rest.map((n) => (
              <li key={n.url} className="border-b border-line">
                <a href={n.url} target="_blank" rel="noreferrer" className="group flex items-start gap-3 py-3">
                  <Thumb src={n.image} standIn className="aspect-video w-28 rounded-[4px]" />
                  <span className="min-w-0 flex-1">
                    <span className="line-clamp-2 block text-small font-semibold leading-snug group-hover:underline group-hover:underline-offset-4">{n.title}</span>
                    <span className="mt-1.5 block">{meta(n)}</span>
                    <span className="sr-only"> (opens in a new tab)</span>
                  </span>
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}
      <p className="text-caption text-ink-soft">
        Headlines from Chess.com, ChessBase, FIDE, The Week in Chess, Lichess and Chessdom: the first lines are the site&apos;s own, and each article opens on its site. More chess news:{" "}
        <a href="https://www.chessbase.in/" target="_blank" rel="noreferrer" className="font-semibold text-brass-text underline-offset-2 hover:underline">
          ChessBase India
        </a>
        .
      </p>
    </div>
  );
}

/** Watch, News: the newest articles with their pictures, then every other headline the app reads. */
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

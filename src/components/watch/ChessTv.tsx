import { ExternalLink } from "lucide-react";
import Link from "next/link";
import type { Headline } from "@/server/news";
import { liveStreams } from "@/server/streams";

/** The headlines as a list: the title, where it is from and when. Each opens on its own site. */
export function Headlines({ news, date }: { news: Headline[]; date: (at: number) => string }) {
  return (
    <ul className="mt-3 border-t border-line">
      {news.map((n) => (
        <li key={n.url} className="border-b border-line">
          <a href={n.url} target="_blank" rel="noreferrer" className="group block py-2.5">
            <span className="block text-small font-semibold leading-snug group-hover:underline group-hover:underline-offset-4">{n.title}</span>
            <span className="mt-0.5 flex items-center gap-1.5 text-caption text-ink-soft">
              {n.source}
              {n.at ? `, ${date(n.at)}` : ""}
              <ExternalLink aria-hidden className="size-3" />
              <span className="sr-only"> (opens in a new tab)</span>
            </span>
          </a>
        </li>
      ))}
    </ul>
  );
}

/** How many are watching: the number you scan a list of streams for. */
export function Watching({ n }: { n: number }) {
  return (
    <span className="tabular inline-flex shrink-0 items-center gap-1 rounded-full bg-blunder-wash px-2 py-0.5 text-caption font-bold text-blunder" title={`${n.toLocaleString("en-GB")} watching now`}>
      <span aria-hidden className="size-1.5 rounded-full bg-blunder" />
      {n.toLocaleString("en-GB")}
      <span className="sr-only"> watching</span>
    </span>
  );
}

/**
 * Chess TV, in short: the most watched chess streams now (Twitch and YouTube), beside the live
 * games. A stream opens in the app's own player on the Videos and chess TV page.
 */
export async function ChessTv() {
  const { streams, ready } = await liveStreams().catch(() => ({ streams: [], ready: { twitch: false, youtube: false } }));
  return (
    <section aria-labelledby="tv-heading">
      <h2 id="tv-heading" className="flex items-baseline justify-between gap-3 text-h3">
        Chess TV
        <Link href="/watch/videos" className="font-sans text-small font-semibold text-brass-text underline-offset-4 hover:underline">
          All streams and videos
        </Link>
      </h2>
      {!ready.twitch && !ready.youtube ? (
        <p className="mt-2 text-small text-ink-soft">
          Live chess streams appear here once the keys for Twitch or YouTube are saved.{" "}
          <Link href="/settings#twitch" className="font-semibold text-brass-text underline-offset-2 hover:underline">
            Add them in Settings
          </Link>
          .
        </p>
      ) : streams.length === 0 ? (
        <p className="mt-2 text-small text-ink-soft">No chess stream with more than five viewers could be read just now.</p>
      ) : (
        <ul className="mt-3 flex flex-col gap-3">
          {streams.slice(0, 6).map((s) => (
            <li key={`${s.platform}${s.id}`} className="min-w-0">
              <Link href={`/watch/videos?play=${s.platform}:${s.id}`} className="group flex min-w-0 items-start gap-3">
                {/* eslint-disable-next-line @next/next/no-img-element -- a small picture of the stream, by its site's address */}
                {s.thumbnail && <img src={s.thumbnail} alt="" loading="lazy" referrerPolicy="no-referrer" className="aspect-video w-28 shrink-0 rounded-[4px] bg-surface-sunk object-cover" />}
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2">
                    <span className="min-w-0 truncate text-small font-semibold group-hover:underline group-hover:underline-offset-4">{s.name}</span>
                    <Watching n={s.viewers} />
                  </span>
                  <span className="mt-0.5 line-clamp-2 block text-caption text-ink-soft">{s.title}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

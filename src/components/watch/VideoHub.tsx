"use client";

import Link from "next/link";
import { useState } from "react";
import { Disclosure } from "@/components/ui/Disclosure";
import { Why } from "@/components/ui/More";
import { VideoManage, VideoRemove } from "@/components/watch/VideoManage";
import { type Playing, VideoPlayer } from "@/components/watch/VideoPlayer";
import type { LiveStream } from "@/server/streams";
import type { Channel, Series, Video } from "@/server/youtube";
import { GROUP_HEAD } from "@/components/ui/Text";

const grid = "mt-4 grid gap-x-5 gap-y-7 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4";

/** How many are watching: the number you scan a list of streams for. */
function Watching({ n }: { n: number }) {
  return (
    <span className="tabular inline-flex shrink-0 items-center gap-1 rounded-full bg-blunder-wash px-2 py-0.5 text-caption font-bold text-blunder" title={`${n.toLocaleString("en-GB")} watching now`}>
      <span aria-hidden className="size-1.5 rounded-full bg-blunder" />
      {n.toLocaleString("en-GB")}
      <span className="sr-only"> watching</span>
    </span>
  );
}

const SITE = { twitch: "Twitch", youtube: "YouTube" } as const;

/**
 * Videos and chess TV: one place for everything there is to watch. The eight most watched live
 * streams as pictures, every live stream (Twitch and YouTube) as a plain list at the side, the newest
 * videos of the channels you follow, and the series you keep. Whatever is chosen plays in the player
 * at the top of the page, inside the app.
 */
export function VideoHub({
  streams,
  ready,
  latest,
  series,
  channels,
  suggestChannels,
  suggestSeries,
  dates,
  start,
}: {
  streams: LiveStream[];
  ready: { twitch: boolean; youtube: boolean };
  latest: Video[];
  series: Series[];
  channels: Channel[];
  suggestChannels: { label: string; value: string }[];
  suggestSeries: { label: string; value: string }[];
  /** Each video's date, written on the server in your time zone. */
  dates: Record<string, string>;
  /** Something to play at once (a stream chosen on the Live games page). */
  start: Playing | null;
}) {
  const [playing, setPlaying] = useState<Playing | null>(() => {
    if (!start) return null;
    const s = streams.find((x) => x.platform === start.platform && x.id.toLowerCase() === start.id.toLowerCase());
    return s ? { platform: s.platform, id: s.id, title: s.title, by: s.name } : start;
  });
  const play = (p: Playing) => {
    setPlaying(p);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  const playStream = (s: LiveStream) => play({ platform: s.platform, id: s.id, title: s.title, by: `${s.name}, live on ${SITE[s.platform]}`, live: true });
  const isOn = (s: LiveStream) => playing?.platform === s.platform && playing.id === s.id;

  return (
    <div className="mt-6 grid items-start gap-x-8 gap-y-10 lg:grid-cols-[minmax(0,1fr)_16.5rem] xl:gap-x-10 xl:grid-cols-[minmax(0,1fr)_17.5rem]">
      <div className="flex min-w-0 flex-col gap-12">
        {playing && <VideoPlayer playing={playing} onClose={() => setPlaying(null)} />}

        <section aria-labelledby="tv-heading">
          <h2 id="tv-heading" className="text-h3">
            Chess TV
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
            <ul className={grid}>
              {streams.slice(0, 8).map((s) => (
                <li key={`${s.platform}${s.id}`} className="min-w-0">
                  <button type="button" onClick={() => playStream(s)} aria-pressed={isOn(s)} className="group block w-full text-left" title="Play here">
                    <span className={`relative block aspect-video overflow-hidden rounded-panel bg-surface-sunk ${isOn(s) ? "ring-2 ring-brass" : ""}`}>
                      {/* eslint-disable-next-line @next/next/no-img-element -- a small picture of the stream, by its site's address */}
                      {s.thumbnail && <img src={s.thumbnail} alt="" loading="lazy" referrerPolicy="no-referrer" className="size-full object-cover transition-opacity group-hover:opacity-90" />}
                      <span className="absolute left-2 top-2 rounded-[4px] bg-paper/90 px-1.5 py-0.5 text-caption font-bold text-ink">{SITE[s.platform]}</span>
                    </span>
                    <span className="mt-2 flex items-center gap-2">
                      <span className="min-w-0 truncate text-small font-semibold group-hover:underline group-hover:underline-offset-4">{s.name}</span>
                      <Watching n={s.viewers} />
                    </span>
                    <span className="mt-0.5 line-clamp-2 block text-caption text-ink-soft">{s.title}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section aria-labelledby="new-heading">
          <h2 id="new-heading" className="text-h3">
            New from the channels you follow
          </h2>
          {!ready.youtube ? (
            <p className="mt-2 text-small text-ink-soft">
              With a YouTube key of your own, the chess channels you choose are followed here.{" "}
              <Link href="/settings#youtube" className="font-semibold text-brass-text underline-offset-2 hover:underline">
                Add the key in Settings
              </Link>
              .
            </p>
          ) : channels.length === 0 ? (
            <p className="mt-2 text-small text-ink-soft">Follow a channel below and its newest videos appear here.</p>
          ) : latest.length === 0 ? (
            <p className="mt-2 text-small text-ink-soft">No videos could be read just now.</p>
          ) : (
            <ul className={grid}>
              {latest.map((v) => (
                <li key={v.id} className="min-w-0">
                  <button type="button" onClick={() => play({ platform: "youtube", id: v.id, title: v.title, by: v.channel })} aria-pressed={playing?.id === v.id} className="group block w-full text-left" title="Play here">
                    <span className={`block aspect-video overflow-hidden rounded-panel bg-surface-sunk ${playing?.id === v.id ? "ring-2 ring-brass" : ""}`}>
                      {/* eslint-disable-next-line @next/next/no-img-element -- the video's own small picture, by YouTube's address */}
                      {v.thumb && <img src={v.thumb} alt="" loading="lazy" referrerPolicy="no-referrer" className="size-full object-cover transition-opacity group-hover:opacity-90" />}
                    </span>
                    <span className="mt-2 line-clamp-2 block text-small font-semibold leading-snug group-hover:underline group-hover:underline-offset-4">{v.title}</span>
                    <span className="mt-0.5 block text-caption text-ink-soft">{[v.channel, dates[v.id]].filter(Boolean).join(", ")}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        {ready.youtube && (
          <section aria-labelledby="series-heading">
            <h2 id="series-heading" className="flex flex-wrap items-center gap-2 text-h3">
              Series
              <Why label="What a series is">A course in video, watched in order from its first video. A suggestion is found by searching YouTube, and the playlist found is the one added: check it is the one you meant, and remove it if not.</Why>
            </h2>

            {series.length > 0 && (
              <ul className={grid}>
                {series.map((s) => (
                  <li key={s.id} className="min-w-0">
                    <Link href={`/watch/videos/${s.id}`} className="group block">
                      <span className="relative block aspect-video overflow-hidden rounded-panel bg-surface-sunk">
                        {/* eslint-disable-next-line @next/next/no-img-element -- the playlist's own small picture, by YouTube's address */}
                        {s.thumb && <img src={s.thumb} alt="" loading="lazy" referrerPolicy="no-referrer" className="size-full object-cover transition-opacity group-hover:opacity-90" />}
                        {s.count !== null && <span className="tabular absolute bottom-2 right-2 rounded-[4px] bg-paper/90 px-1.5 py-0.5 text-caption font-bold text-ink">{s.count} videos</span>}
                      </span>
                      <span className="mt-2 line-clamp-2 block text-small font-semibold leading-snug group-hover:underline group-hover:underline-offset-4">{s.title}</span>
                    </Link>
                    <span className="mt-0.5 flex items-center justify-between gap-2 text-caption text-ink-soft">
                      <span className="min-w-0 truncate">{s.channel}</span>
                      <VideoRemove kind="removeSeries" id={s.id} label={`Remove ${s.title}`} />
                    </span>
                  </li>
                ))}
              </ul>
            )}
            <Disclosure title="Add a series" variant="quiet" className="mt-4">
              <VideoManage kind="series" suggestions={suggestSeries} />
            </Disclosure>
          </section>
        )}
      </div>

      {/* The side list: every live stream by name, without pictures, and the channels you follow. */}
      <aside className="flex min-w-0 flex-col gap-6 lg:sticky lg:top-6">
        <section aria-labelledby="live-list-heading" className="rounded-panel border border-line bg-surface p-4">
          <h2 id="live-list-heading" className={`flex items-baseline justify-between gap-2 ${GROUP_HEAD}`}>
            Live now
            <span className="tabular font-normal text-ink-soft">{streams.length}</span>
          </h2>
          {streams.length === 0 ? (
            <p className="mt-2 text-caption text-ink-soft">
              {ready.twitch || ready.youtube ? "Nobody the app can see is live." : "Connect Twitch or YouTube in Settings to list live streams."}
            </p>
          ) : (
            <ul className="mt-2 divide-y divide-line border-t border-line">
              {streams.map((s) => (
                <li key={`${s.platform}${s.id}`}>
                  <button type="button" onClick={() => playStream(s)} aria-pressed={isOn(s)} title={s.title} className={`flex w-full items-center gap-2 px-1.5 py-1.5 text-left text-small transition-colors hover:bg-surface-sunk ${isOn(s) ? "bg-surface-sunk font-semibold" : ""}`}>
                    <span className="min-w-0 flex-1 truncate">{s.name}</span>
                    <span className="shrink-0 text-caption text-ink-faint">{SITE[s.platform]}</span>
                    <Watching n={s.viewers} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
        {ready.youtube && (
          <section aria-labelledby="channels-heading" className="rounded-panel border border-line bg-surface p-4">
            <h2 id="channels-heading" className={GROUP_HEAD}>
              Channels you follow
            </h2>
            {channels.length > 0 && (
              <ul className="mt-2 divide-y divide-line border-t border-line">
                {channels.map((c) => (
                  <li key={c.id} className="flex min-w-0 items-center gap-2 py-1.5">
                    {/* eslint-disable-next-line @next/next/no-img-element -- the channel's own small picture, by YouTube's address */}
                    {c.thumb ? <img src={c.thumb} alt="" loading="lazy" referrerPolicy="no-referrer" className="size-6 shrink-0 rounded-full bg-surface-sunk object-cover" /> : <span className="size-6 shrink-0 rounded-full bg-surface-sunk" />}
                    <a href={`https://www.youtube.com/channel/${c.id}`} target="_blank" rel="noreferrer" className="min-w-0 flex-1 truncate text-small underline-offset-4 hover:underline">
                      {c.title}
                    </a>
                    <VideoRemove kind="unfollow" id={c.id} label={`Stop following ${c.title}`} />
                  </li>
                ))}
              </ul>
            )}
            <Disclosure title="Follow a channel" variant="quiet" defaultOpen={channels.length === 0} className="mt-2">
              <VideoManage kind="follow" suggestions={suggestChannels} />
            </Disclosure>
          </section>
        )}
      </aside>
    </div>
  );
}

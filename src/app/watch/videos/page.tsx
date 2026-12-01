import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { PageHeader } from "@/components/ui/PageHeader";
import { SectionTabs } from "@/components/ui/SectionTabs";
import { VideoHub } from "@/components/watch/VideoHub";
import { playingFrom } from "@/components/watch/play";
import { regionOrDefault } from "@/server/region";
import { liveStreams } from "@/server/streams";
import { SUGGESTED_CHANNELS, SUGGESTED_SERIES, followed, latestVideos, savedSeries } from "@/server/youtube";

export const metadata: Metadata = { title: "Videos and chess TV" };

type Search = Promise<Record<string, string | string[] | undefined>>;

async function Body({ searchParams }: { searchParams: Search }) {
  const q = await searchParams;
  await connection();
  const [live, channels, series, latest, region] = await Promise.all([liveStreams(), followed(), savedSeries(), latestVideos(), regionOrDefault()]);
  const more = SUGGESTED_CHANNELS.filter((s) => !channels.some((c) => c.title.toLowerCase() === s.name.toLowerCase() || c.handle?.toLowerCase() === s.handle.toLowerCase()));
  const dates = Object.fromEntries(latest.filter((v) => v.at).map((v) => [v.id, new Date(v.at!).toLocaleDateString("en-GB", { timeZone: region.timeZone, day: "numeric", month: "short" })]));
  return (
    <VideoHub
      streams={live.streams}
      ready={live.ready}
      latest={latest}
      series={series}
      channels={channels}
      suggestChannels={more.map((s) => ({ label: s.name, value: s.handle }))}
      suggestSeries={SUGGESTED_SERIES.map((s) => ({ label: s.label, value: s.query }))}
      dates={dates}
      start={playingFrom(typeof q.play === "string" ? q.play : null)}
    />
  );
}

/** Watch, Videos and chess TV: live streams, the channels you follow and the series you keep, all played in the app. */
export default function Page({ searchParams }: { searchParams: Search }) {
  return (
    <div className="page">
      <PageHeader title="Watch" tabs={<SectionTabs of="/watch" />} />
      <Suspense fallback={<div className="skeleton mt-6 h-96 w-full" />}>
        <Body searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

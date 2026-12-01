import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { BackLink } from "@/components/ui/BackLink";
import { PageHeader } from "@/components/ui/PageHeader";
import { SeriesPlayer } from "@/components/watch/SeriesPlayer";
import { savedSeries, seriesVideos } from "@/server/youtube";

export const metadata: Metadata = { title: "Series" };

// A series is read from YouTube at request time.
export function generateStaticParams() {
  return [{ id: "none-0000000000" }];
}

async function Body({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await connection();
  if (!/^[A-Za-z0-9_-]{13,60}$/.test(id)) notFound();
  const [all, videos] = await Promise.all([savedSeries(), seriesVideos(id)]);
  const series = all.find((s) => s.id === id);
  return (
    <>
      <PageHeader
        back={<BackLink href="/watch/videos" label="Videos" />}
        title={series?.title ?? "Series"}
        meta={[series?.channel, videos ? `${videos.length} videos, in order` : null].filter(Boolean).join(" · ") || undefined}
      />
      {!videos ? (
        <p className="mt-6 text-body text-ink-soft">This series couldn&apos;t be read from YouTube just now.</p>
      ) : (
        <SeriesPlayer videos={videos} by={series?.channel ?? null} />
      )}
    </>
  );
}

/** One series: its videos from the first to the last, numbered. */
export default function Page({ params }: { params: Promise<{ id: string }> }) {
  return (
    <div className="page">
      <Suspense fallback={<div className="skeleton h-96 w-full" />}>
        <Body params={params} />
      </Suspense>
    </div>
  );
}

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { BackLink } from "@/components/ui/BackLink";
import { PageHeader } from "@/components/ui/PageHeader";
import { WatchRound } from "@/components/watch/WatchRound";
import { regionOrDefault } from "@/server/region";
import { tournament } from "@/server/watch";
import { EventFacts } from "@/components/watch/EventFacts";

export const metadata: Metadata = { title: "Watch" };

// Tournaments are read from the broadcast at request time.
export function generateStaticParams() {
  return [{ tour: "none" }];
}

type Search = Promise<Record<string, string | string[] | undefined>>;

async function Body({ params, searchParams }: { params: Promise<{ tour: string }>; searchParams: Search }) {
  const { tour: id } = await params;
  const q = await searchParams;
  await connection();
  const [t, region] = await Promise.all([tournament(id), regionOrDefault()]);
  if (!t) notFound();
  const date = (at: number) => new Date(at).toLocaleDateString("en-GB", { timeZone: region.timeZone, day: "numeric", month: "long" });
  // "20 to 26 November": the month is said once when both days are in it.
  const ds = [...new Set(t.tour.dates.map(date))];
  const days = ds.length === 2 && ds[0].split(" ")[1] === ds[1].split(" ")[1] ? `${ds[0].split(" ")[0]} to ${ds[1]}` : ds.length ? ds.join(" to ") : null;
  // The kind of time control, unless the event's own name says another (an event called "Rapid" is not labelled Blitz).
  const named = t.tour.name.match(/(classical|rapid|blitz)/i)?.[1].toLowerCase();
  const speed = t.tour.speed && (!named || named === t.tour.speed.toLowerCase()) ? t.tour.speed : null;
  const done = t.rounds.filter((r) => r.finished).length;
  const playing = t.rounds.find((r) => r.ongoing);
  const rounds = t.rounds.length === 0 ? null : playing ? `${playing.name} of ${t.rounds.length} being played` : done === t.rounds.length ? `All ${t.rounds.length} played` : done > 0 ? `${done} of ${t.rounds.length} played` : `${t.rounds.length}, none played yet`;
  // The round being played, or the next one to start, or the broadcast's own choice.
  const wanted = typeof q.round === "string" ? q.round : null;
  const start = (wanted && t.rounds.some((r) => r.id === wanted) ? wanted : null) ?? t.rounds.find((r) => r.ongoing)?.id ?? t.defaultRound;
  return (
    <WatchRound
      tour={{ id: t.tour.id, name: t.tour.name, format: t.tour.format, teams: t.tour.teams }}
      rounds={t.rounds}
      startRound={start}
      startGame={typeof q.game === "string" ? q.game : null}
      startRoundAsked={!!wanted}
      startView={typeof q.tab === "string" ? q.tab : null}
      timeZone={region.timeZone}
      clock={region.clock}
      // The tournament's heading, shown above its boards; a game that is open has its own title.
      header={
        <>
          <PageHeader back={<BackLink href="/watch" label="Watch" />} title={t.tour.name} />
          <EventFacts
            facts={[
              { label: "Dates", value: days },
              { label: "Place", value: t.tour.place },
              { label: "Format", value: t.tour.format ?? (t.tour.teams ? "Team event" : null) },
              { label: "Time control", value: [speed, t.tour.timeControl].filter(Boolean).join(": ") || null, title: "The time each player has for the game" },
              { label: "Rounds", value: rounds },
              { label: "Top players", value: t.tour.players, title: "The best-known players in the field, as the broadcast names them" },
            ]}
          />
        </>
      }
    />
  );
}

/** One broadcast tournament: its rounds and its boards, live (PLAN-6, Watch). */
export default function Page({ params, searchParams }: { params: Promise<{ tour: string }>; searchParams: Search }) {
  return (
    <Suspense fallback={<div className="page"><div className="skeleton mt-4 h-96 w-full" /></div>}>
      <Body params={params} searchParams={searchParams} />
    </Suspense>
  );
}

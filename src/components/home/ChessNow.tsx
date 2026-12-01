import { Radio } from "lucide-react";
import Link from "next/link";
import { connection } from "next/server";
import { chessNow } from "@/server/news";
import { timeOfDay } from "@/lib/region";
import { regionOrDefault } from "@/server/region";

/**
 * Chess now, on Today (PLAN-6): the strongest tournaments being played and the latest headlines, small
 * enough to sit beside the day's work. A tournament opens in the app (Watch); a headline opens on the
 * site it belongs to. Streamed in after the page, so Today never waits for the internet.
 */
export async function ChessNow() {
  await connection();
  const [now, region] = await Promise.all([chessNow().catch(() => null), regionOrDefault()]);
  if (!now || (now.events.length === 0 && now.news.length === 0)) return null;
  // Times are said in the time zone chosen in Settings.
  const when = (at: number) => new Date(at).toLocaleString("en-GB", { timeZone: region.timeZone, day: "numeric", month: "short", ...timeOfDay(region) });
  const day = (at: number) => new Date(at).toLocaleDateString("en-GB", { timeZone: region.timeZone, day: "numeric", month: "short" });
  // Five things at most: the two events most people follow (one being played first), then the latest headlines. The Watch page has every one.
  const strong = [...now.events.filter((e) => e.tier >= 4)].sort((a, b) => Number(b.live) - Number(a.live) || b.tier - a.tier).slice(0, 2);
  const news = now.news.slice(0, 5 - strong.length);
  return (
    <section aria-labelledby="now-heading">
      <div className="flex items-baseline justify-between gap-3 border-b border-line-strong pb-2">
        <h2 id="now-heading" className="text-h3">
          Chess now
        </h2>
        <Link href="/watch" className="text-small font-semibold text-brass-text underline-offset-4 hover:underline">
          All events and news
        </Link>
      </div>
      {strong.length > 0 && (
        <ul aria-labelledby="now-events">
          <li id="now-events" className="border-b border-line pb-1 pt-3 text-caption font-semibold text-ink-soft">
            Events
          </li>
          {strong.map((e) => (
            <li key={e.id} className="border-b border-line">
              <Link href={`/watch/${e.id}`} className="group block py-2" title={[e.players, e.place].filter(Boolean).join(", ") || undefined}>
                <span className="block text-small font-semibold leading-snug group-hover:underline group-hover:underline-offset-4">{e.name}</span>
                <span className="mt-0.5 flex items-center gap-1.5 text-caption text-ink-soft">
                  {e.live && <Radio aria-hidden className="size-3.5 shrink-0 text-blunder" />}
                  {e.live ? `${e.round ?? "A round"} is being played` : e.startsAt ? `${e.round ? `${e.round}: ` : ""}${when(e.startsAt)}` : (e.round ?? "")}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {news.length > 0 && (
        <ul aria-labelledby="now-news">
          <li id="now-news" className="border-b border-line pb-1 pt-4 text-caption font-semibold text-ink-soft">
            News
          </li>
          {news.map((n) => (
            <li key={n.url} className="border-b border-line">
              <a href={n.url} target="_blank" rel="noreferrer" className="group block py-2">
                <span className="line-clamp-2 block text-small leading-snug group-hover:underline group-hover:underline-offset-4">{n.title}</span>
                <span className="mt-0.5 block text-caption text-ink-soft">
                  {n.source}
                  {n.at ? `, ${day(n.at)}` : ""}
                  <span className="sr-only"> (opens in a new tab)</span>
                </span>
              </a>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

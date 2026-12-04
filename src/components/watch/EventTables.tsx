"use client";

import { Thumb } from "./Thumb";
import { Radio } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Why } from "@/components/ui/More";
import { VideoPlayer } from "@/components/watch/VideoPlayer";
import { type Playing, playingFrom, playingFromLink } from "@/components/watch/play";
import type { Headline } from "@/server/news";
import type { LiveStream } from "@/server/streams";
import type { Round, RoundGame, Standing } from "@/server/watch";
import { POINTS, resultPill } from "./points";
import { Flag } from "./PlayerName";


/** A federation as its flag, with the code as the tooltip. */

/**
 * An event's schedule and results: every round with when it is played and how it stands, and under
 * a round that has been opened, each pairing with its result. A pairing opens that game.
 */
export function EventSchedule({ rounds, when, onOpen }: { rounds: Round[]; when: (at: number) => string; onOpen: (roundId: string, gameId: string) => void }) {
  // The newest round that has anything to show is open to begin with.
  const [open, setOpen] = useState<string | null>(() => [...rounds].reverse().find((r) => r.ongoing || r.finished)?.id ?? null);
  const [games, setGames] = useState<Record<string, RoundGame[] | "failed">>({});
  useEffect(() => {
    if (!open || games[open]) return;
    let live = true;
    fetch(`/api/watch?round=${encodeURIComponent(open)}`)
      .then((r) => (r.ok ? r.json() : {}))
      .then((j: { games?: RoundGame[] }) => live && setGames((g) => ({ ...g, [open]: Array.isArray(j.games) ? j.games : "failed" })))
      .catch(() => live && setGames((g) => ({ ...g, [open]: "failed" })));
    return () => {
      live = false;
    };
  }, [open, games]);
  return (
    <ol className="mt-5 max-w-[56rem] border-t border-line">
      {rounds.map((r) => {
        const list = games[r.id];
        const shown = open === r.id;
        return (
          <li key={r.id} className="border-b border-line">
            <button type="button" aria-expanded={shown} onClick={() => setOpen(shown ? null : r.id)} className="flex w-full items-center gap-3 py-2.5 text-left hover:bg-surface-sunk">
              <span className="min-w-0 flex-1 truncate text-body font-semibold">{r.name}</span>
              {r.ongoing ? (
                <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-blunder-wash px-2 py-0.5 text-caption font-bold text-blunder">
                  <Radio aria-hidden className="size-3.5" />
                  Live now
                </span>
              ) : r.finished ? (
                <span className="shrink-0 rounded-full bg-surface-sunk px-2 py-0.5 text-caption font-semibold text-ink">Finished</span>
              ) : null}
              <span className="tabular max-w-[8.5rem] shrink-0 truncate text-right text-small text-ink-soft sm:w-36 sm:max-w-none">{r.startsAt ? when(r.startsAt) : "To be announced"}</span>
            </button>
            {shown && (
              <div className="pb-3">
                {!list ? (
                  <div className="skeleton h-16 w-full" />
                ) : list === "failed" ? (
                  <p className="text-small text-ink-soft">This round couldn&apos;t be read from the broadcast.</p>
                ) : list.length === 0 ? (
                  <p className="text-small text-ink-soft">No pairings yet.</p>
                ) : (
                  // One pairing a line: White on the left, the points in the middle, Black on the right, every column in line.
                  <ol className="overflow-hidden rounded-panel border border-line">
                    {/* White is always on the left. (Headings saying so were tried and taken out again: the owner reads it that way anyway.) */}
                    {list.map((g, i) => {
                      const [w, b] = g.players;
                      const pts = POINTS[g.status];
                      // Mirrored about the points: the flags sit next to them, then the name with its rating in brackets.
                      const who = (p: typeof w, won: boolean) => (
                        <span className={`min-w-0 truncate ${won ? "font-bold text-ink" : pts ? "text-ink-soft" : ""}`}>
                          {p.title && <span className="mr-1 font-semibold text-brass-text">{p.title}</span>}
                          {p.name}
                          {p.rating ? <span className="tabular ml-1.5 font-normal text-ink-faint">({p.rating})</span> : null}
                        </span>
                      );
                      return (
                        <li key={g.id} className={i % 2 ? "bg-surface" : ""}>
                          <button type="button" onClick={() => onOpen(r.id, g.id)} title="Open this game" className="grid w-full grid-cols-[1.1rem_minmax(0,1fr)_3.75rem_minmax(0,1fr)] items-center gap-x-1.5 px-2 py-2 text-left text-small hover:bg-surface-sunk sm:grid-cols-[1.25rem_minmax(0,1fr)_4.5rem_minmax(0,1fr)] sm:gap-x-3 sm:px-3">
                            <span className="tabular text-caption text-ink-faint">{i + 1}</span>
                            <span className="flex min-w-0 items-center justify-end gap-2 text-right">
                              {who(w, pts?.[0] === "1")}
                              <Flag fed={w.fed} size="medium" />
                            </span>
                            {pts ? (
                              <span className="flex items-center justify-center gap-1">
                                <span className={resultPill(pts[0])}>{pts[0]}</span>
                                <span className={resultPill(pts[1])}>{pts[1]}</span>
                              </span>
                            ) : (
                              <span className="text-center text-caption font-semibold text-ink-soft">{r.ongoing ? "playing" : "vs"}</span>
                            )}
                            <span className="flex min-w-0 items-center gap-2">
                              <Flag fed={b.fed} size="medium" />
                              {who(b, pts?.[1] === "1")}
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ol>
                )}
              </div>
            )}
          </li>
        );
      })}
    </ol>
  );
}

/** An event's table: every player by rank with their points, games, performance and rating change. */
export function EventStandings({ tourId, limit }: { tourId: string; limit?: number }) {
  const [rows, setRows] = useState<Standing[] | "failed" | null>(null);
  useEffect(() => {
    let live = true;
    fetch(`/api/watch?standings=${tourId}`)
      .then((r) => r.json())
      .then((j: { standings?: Standing[] | null }) => live && setRows(j.standings ?? "failed"))
      .catch(() => live && setRows("failed"));
    return () => {
      live = false;
    };
  }, [tourId]);
  if (rows === null) return <div className={`skeleton mt-5 w-full max-w-[56rem] ${limit ? "h-40" : "h-72"}`} />;
  if (rows === "failed" || rows.length === 0) return <p className="mt-5 text-body text-ink-soft">This event has no table yet.</p>;
  const cell = "py-2";
  return (
    <div className={`w-full max-w-[56rem] overflow-x-auto rounded-panel border border-line bg-surface ${limit ? "mt-2" : "mt-5"}`}>
      <table className="w-full text-small">
        <thead>
          <tr className="border-b border-line bg-surface-sunk/60 text-left text-caption text-ink-soft">
            <th scope="col" className="w-10 py-2 pl-3.5 font-semibold">
              #
            </th>
            <th scope="col" className="py-2 font-semibold">
              Player
            </th>
            {!limit && (
              <th scope="col" className="w-16 py-2 text-right font-semibold">
                Rating
              </th>
            )}
            {!limit && (
              <th scope="col" className="w-16 py-2 text-right font-semibold">
                Games
              </th>
            )}
            <th scope="col" className={`w-16 py-2 text-right font-semibold ${limit ? "pr-3.5" : "pr-3.5 sm:pr-0"}`}>
              Points
            </th>
            <th scope="col" className={`w-24 py-2 text-right font-semibold ${limit ? "hidden" : "hidden sm:table-cell"}`} title="The rating this result is worth">
              Performance
            </th>
            <th scope="col" className={`w-16 py-2 pr-3.5 text-right font-semibold ${limit ? "hidden" : "hidden sm:table-cell"}`} title="Rating gained or lost in this event">
              Change
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {(limit ? rows.slice(0, limit) : rows).map((p, i) => (
            <tr key={`${p.name}${i}`} className="transition-colors hover:bg-surface-sunk">
              <td className={`${cell} tabular pl-3.5 text-ink-soft`}>{p.rank ?? i + 1}</td>
              <td className={cell}>
                <span className="flex min-w-0 items-center gap-2">
                  <Flag fed={p.fed} size="medium" />
                  <Link href={`/games/players/${encodeURIComponent(p.name)}`} className="min-w-0 truncate font-semibold underline-offset-4 hover:underline">
                    {p.title && <span className="mr-1 text-brass-text">{p.title}</span>}
                    {p.name}
                  </Link>
                </span>
              </td>
              {!limit && <td className={`${cell} tabular text-right text-ink-soft`}>{p.rating ?? ""}</td>}
              {!limit && <td className={`${cell} tabular text-right text-ink-soft`}>{p.played}</td>}
              <td className={`${cell} text-right ${limit ? "pr-3.5" : "pr-3.5 sm:pr-0"}`}>
                <span className="tabular inline-block min-w-9 rounded-[4px] bg-surface-sunk px-1.5 py-0.5 text-center font-bold">{p.score}</span>
              </td>
              <td className={`${cell} tabular text-right text-ink-soft ${limit ? "hidden" : "hidden sm:table-cell"}`}>{p.performance ?? ""}</td>
              <td className={`${cell} tabular pr-3.5 text-right ${limit ? "hidden" : "hidden sm:table-cell"} ${p.change && p.change > 0 ? "font-semibold text-good" : p.change && p.change < 0 ? "text-blunder" : "text-ink-soft"}`}>
                {p.change ? `${p.change > 0 ? "+" : "−"}${Math.abs(p.change)}` : ""}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

type Found = LiveStream & { from?: "organiser" | "channel" | "broadcaster" | "search" };
const WHERE: Record<string, string> = { organiser: ", from the organizer's page", channel: ", live on the organizer's channel", broadcaster: ", a broadcaster's feed", search: ", found by the event's name" };
const FEED: Record<string, string> = { organiser: "Official", channel: "Official", broadcaster: "Broadcaster", search: "Found by name" };

/**
 * An event's stream: what is live on YouTube under the event's name, played in the app. The first
 * one found plays; the others are listed to switch to. It is a search, so the stream found may be a
 * commentary channel and not the organiser's own.
 */
/** The stream chosen for each event, while the app is open: going to another tab of the event and back plays the same one. */
const chosenStream = new Map<string, string>();

export function EventStream({ name, tourId }: { name: string; tourId: string }) {
  const [streams, setStreams] = useState<Found[] | null | "loading">("loading");
  // Which stream plays: the one you chose for this event (kept for this visit to the app), else the first found.
  const [pick, setPick] = useState<string | null>(() => {
    if (chosenStream.has(tourId)) return chosenStream.get(tourId)!;
    try {
      return typeof window === "undefined" ? null : sessionStorage.getItem(`stream-pick:${tourId}`);
    } catch {
      return null;
    }
  });
  const choose = (x: Found) => {
    const k = `${x.platform}:${x.id}`;
    setPick(k);
    chosenStream.set(tourId, k);
    try {
      sessionStorage.setItem(`stream-pick:${tourId}`, k);
    } catch {}
  };
  const [link, setLink] = useState("");
  const [bad, setBad] = useState(false);
  /** The box for pasting another stream's address: put away until "Not the right stream?" is pressed. */
  const [asking, setAsking] = useState(false);
  const [own, setOwn] = useState<Playing | null>(() => {
    try {
      const p = playingFrom(typeof window === "undefined" ? null : localStorage.getItem(`stream:${name}`));
      return p ? { ...p, title: "The stream you added" } : null;
    } catch {
      return null;
    }
  });
  useEffect(() => {
    let live = true;
    fetch(`/api/watch?stream=${encodeURIComponent(name)}&tour=${encodeURIComponent(tourId)}`)
      .then((r) => r.json())
      .then((j: { streams?: Found[]; checked?: boolean }) => {
        if (!live) return;
        // Nothing found and no key to look with: say how to add one.
        setStreams((j.streams ?? []).length === 0 && j.checked === false ? null : (j.streams ?? []));
      })
      .catch(() => live && setStreams([]));
    return () => {
      live = false;
    };
  }, [name, tourId]);
  // A stream you found yourself, pasted as its address: it is kept for this event on this device.
  const add = (
    <form
      className="mt-4 flex max-w-xl flex-wrap items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        const p = playingFromLink(link);
        if (!p) return setBad(true);
        setBad(false);
        setOwn(p);
        setLink("");
        setAsking(false);
        try {
          localStorage.setItem(`stream:${name}`, `${p.platform}:${p.id}`);
        } catch {}
      }}
    >
      <input autoFocus={asking} value={link} onChange={(e) => setLink(e.target.value)} aria-label="The address of a stream on YouTube or Twitch" placeholder="Paste a YouTube or Twitch address" className="h-10 min-w-0 flex-1 rounded-control border border-line-strong bg-paper px-3 text-small outline-none focus:border-brass" />
      <button type="submit" disabled={!link.trim()} className="h-10 rounded-control border border-line-strong px-3 text-small font-semibold hover:border-ink-soft disabled:opacity-50">
        Play it here
      </button>
      {bad && (
        <span role="alert" className="w-full text-small text-blunder">
          That isn&apos;t the address of a YouTube video or a Twitch channel.
        </span>
      )}
    </form>
  );
  if (own)
    return (
      <div className="mt-3 max-w-[64rem]">
        <VideoPlayer
          playing={own}
          onClose={() => {
            setOwn(null);
            try {
              localStorage.removeItem(`stream:${name}`);
            } catch {}
          }}
        />
        {/* Your own stream is playing: the box for another address is one press away, not always under the picture. */}
        <button type="button" onClick={() => setAsking((v) => !v)} aria-expanded={asking} className="mt-3 text-small text-ink-soft underline decoration-line-strong underline-offset-4 hover:text-ink">
          A different stream?
        </button>
        {asking && add}
      </div>
    );
  if (streams === "loading") return <div className="skeleton mt-3 aspect-video w-full max-w-[56rem]" />;
  if (streams === null || streams.length === 0)
    return (
      <div className="mt-3">
        <p className="max-w-[60ch] text-body text-ink-soft">
          {streams === null ? (
            <>
              With a YouTube key of your own, a live stream of this event is looked for and played here.{" "}
              <Link href="/settings#youtube" className="font-semibold text-brass-text underline-offset-2 hover:underline">
                Add the key in Settings
              </Link>
              . Or paste the address of a stream you have found:
            </>
          ) : (
            "No live stream was found on YouTube under this event's name just now. If you have found one, paste its address:"
          )}
        </p>
        {add}
      </div>
    );
  const at = Math.max(
    0,
    streams.findIndex((x) => `${x.platform}:${x.id}` === pick),
  );
  const s = streams[at];
  return (
    <div className="mt-3 max-w-[64rem]">
      <VideoPlayer playing={{ platform: s.platform, id: s.id, title: s.title, by: `${s.name}${s.from ? WHERE[s.from] : ""}`, live: true }} />
      {streams.length > 1 && (
        <ul className="mt-4 border-t border-line">
          {streams.map((x, i) => (
            <li key={x.id} className="border-b border-line">
              {/* Who is showing it comes first, in a column of its own, since that is what you choose by; then the stream's
                  title with all the room that is left. "Broadcaster" on every row said nothing and took a fifth of the
                  line: a tag is kept only where it says something (the organiser's own feed, or one found by a search). */}
              <button type="button" onClick={() => choose(x)} aria-pressed={i === at} title={x.title} className={`flex w-full items-center gap-3 px-1 py-2 text-left text-small hover:bg-surface-sunk ${i === at ? "bg-surface-sunk" : ""}`}>
                <span className="w-[8.5rem] shrink-0 truncate font-semibold">{x.name}</span>
                <span className={`min-w-0 flex-1 truncate ${i === at ? "font-semibold" : "text-ink-soft"}`}>{x.title}</span>
                {x.from && x.from !== "broadcaster" && <span className={`shrink-0 rounded-full px-2 py-0.5 text-caption font-semibold ${x.from === "search" ? "bg-surface-sunk text-ink" : "bg-brass-wash text-brass-text"}`}>{FEED[x.from]}</span>}
                {x.platform === "twitch" && <span className="shrink-0 text-caption text-ink-soft">Twitch</span>}
                {x.viewers > 0 && (
                  <span className="tabular w-[3.75rem] shrink-0 rounded-full bg-blunder-wash px-2 py-0.5 text-center text-caption font-bold text-blunder" title="Watching now">
                    {x.viewers.toLocaleString("en-GB")}
                  </span>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-2 text-small text-ink-soft">
        {/* The box for an address of your own opens on a press: always open, it took a row under every stream for something rarely needed. */}
        <button type="button" onClick={() => setAsking((v) => !v)} aria-expanded={asking} className="underline decoration-line-strong underline-offset-4 hover:text-ink">
          Not the right stream?
        </button>
        <Why label="How the stream is found">First on the organizer&apos;s own website (what it shows that is live now) and channel, then among the big broadcasters (FIDE, Chess.com, ChessBase India, Saint Louis and others) for a stream that names the event or its players, and only then by searching YouTube for the event&apos;s name. When several feeds carry it they are listed to choose from. Paste the address of one you want and it is kept for this event.</Why>
      </div>
      {asking && add}
    </div>
  );
}

/** The headlines that name this event. */
export function EventNews({ name, date, limit }: { name: string; date: (at: number) => string; limit?: number }) {
  const [news, setNews] = useState<Headline[] | null>(null);
  useEffect(() => {
    let live = true;
    fetch(`/api/watch?news=${encodeURIComponent(name)}`)
      .then((r) => r.json())
      .then((j: { news?: Headline[] }) => live && setNews(j.news ?? []))
      .catch(() => live && setNews([]));
    return () => {
      live = false;
    };
  }, [name]);
  if (news === null) return <div className={`skeleton w-full max-w-[56rem] ${limit ? "mt-2 h-24" : "mt-5 h-40"}`} />;
  if (news.length === 0) return <p className={`max-w-[60ch] text-ink-soft ${limit ? "mt-2 text-small" : "mt-5 text-body"}`}>None of the headlines the app reads is about this event just now.</p>;
  return (
    <ul className={`flex max-w-[56rem] flex-col ${limit ? "mt-3 gap-4" : "mt-5 gap-5"}`}>
      {(limit ? news.slice(0, limit) : news).map((n) => (
        <li key={n.url}>
          <a href={n.url} target="_blank" rel="noreferrer" className="group flex items-start gap-4">
            <Thumb src={n.image} standIn className={`aspect-video rounded-panel ${limit ? "w-28" : "w-44"}`} />
            <span className="min-w-0 flex-1">
              <span className="flex flex-wrap items-center gap-2 text-caption text-ink-soft">
                <span className="rounded-full bg-surface-sunk px-2 py-0.5 font-semibold text-ink">{n.source}</span>
                {n.at ? date(n.at) : null}
              </span>
              <span className="mt-1.5 block text-body font-semibold leading-snug group-hover:underline group-hover:underline-offset-4">{n.title}</span>
              {n.summary && !limit && <span className="mt-1 line-clamp-2 block text-small text-ink-soft">{n.summary}</span>}
              <span className="sr-only"> (opens in a new tab)</span>
            </span>
          </a>
        </li>
      ))}
    </ul>
  );
}

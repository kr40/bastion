import "server-only";
import type { LiveStream } from "./streams";
import { tournament } from "./watch";
import { aboutEvent } from "@/lib/watch/about";
import { liveByLogin } from "./twitch";
import { liveAmong, liveOnChannel, liveOnChannels, youtubeLive, youtubeSaved } from "./youtube";

/**
 * The stream of one event (Watch, an event's Home and Dashboard).
 *
 * A broadcast doesn't say where its stream is, but it names the organiser's website, and organisers
 * put their own stream there. So the stream is looked for in this order:
 *
 *   1. videos embedded or linked on the organiser's page that are live now: the official stream;
 *   2. what is live on the YouTube channel that page links to;
 *   3. the big broadcasters (FIDE, Chess.com, ChessBase India, Saint Louis and others, on YouTube and on
 *      Twitch): whatever they have live that names the event or its players;
 *   4. a search of YouTube for the event's name (it has to name the event), when nothing else was found;
 *   5. an address you paste, kept for the event on this device (that part is in the page).
 *
 * When more than one feed carries the event, all are offered and the page lets you choose.
 *
 * Steps 1 to 3 need the YouTube key in Settings (one or two units of its daily allowance each, a
 * search a hundred). Without it, a video the organiser's page embeds is still offered, unchecked.
 * A Twitch channel the page links to is offered as it is.
 */

export interface EventStreams {
  streams: (LiveStream & { from: "organiser" | "channel" | "broadcaster" | "search" })[];
  /** False when no YouTube key is saved: only what the organiser's page embeds can be offered. */
  checked: boolean;
}

const UA = "Bastion chess trainer (event stream finder)";

/** Channels that broadcast the big events. Each handle was checked to exist on 23 November 2026; one that is renamed is simply skipped. */
const BROADCASTERS_YOUTUBE = ["@FIDE_chess", "@chess", "@ChessBaseIndiachannel", "@ChessBaseIndia", "@STLChessClub", "@NorwayChess", "@tatasteelchess", "@LichessDotOrg", "@ChesscomIndia", "@TakeTakeTakeApp", "@FreestyleChess"];
const BROADCASTERS_TWITCH = ["chess", "chess24", "saintlouischessclub", "fide_chess", "chessbaseindia"];

const live = globalThis as unknown as { __outpostBroadcasters?: { at: number; list: LiveStream[] } };

/** Everything the big broadcasters have live now, whatever it is about. Asked at most once in ten minutes, for all events together. */
async function broadcastersLive(): Promise<LiveStream[]> {
  const have = live.__outpostBroadcasters;
  if (have && Date.now() - have.at < 10 * 60_000) return have.list;
  const [yt, tw] = await Promise.all([liveOnChannels(BROADCASTERS_YOUTUBE).catch(() => []), liveByLogin(BROADCASTERS_TWITCH).catch(() => [])]);
  const list: LiveStream[] = [...(yt ?? []), ...(tw ?? []).map((s) => ({ platform: "twitch" as const, id: s.login, name: s.name, title: s.title, viewers: s.viewers, thumbnail: s.thumbnail }))];
  live.__outpostBroadcasters = { at: Date.now(), list };
  return list;
}

const cache = globalThis as unknown as { __outpostEventStream?: Map<string, { at: number; value: EventStreams }> };

/** An address on the public internet, by its name: never this computer or a home network. */
function publicSite(url: string): boolean {
  try {
    const u = new URL(url);
    if (u.protocol !== "https:") return false;
    const h = u.hostname.toLowerCase();
    return !(h === "localhost" || h.endsWith(".local") || h.endsWith(".internal") || /^(\d+\.){3}\d+$/.test(h) || h.includes(":") || !h.includes("."));
  } catch {
    return false;
  }
}

/** What an organiser's page links to: YouTube videos, a YouTube channel, a Twitch channel. */
async function linksOn(site: string): Promise<{ videos: string[]; handles: string[]; twitch: string[] }> {
  const none = { videos: [], handles: [], twitch: [] };
  if (!publicSite(site)) return none;
  try {
    const res = await fetch(site, { headers: { accept: "text/html", "accept-language": "en", "user-agent": UA }, signal: AbortSignal.timeout(10_000), cache: "no-store", redirect: "follow" });
    if (!res.ok) return none;
    const html = (await res.text()).slice(0, 600_000);
    const uniq = (xs: string[]) => [...new Set(xs)];
    const videos = uniq([...html.matchAll(/(?:youtube(?:-nocookie)?\.com\/(?:embed\/|watch\?v=|live\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/g)].map((m) => m[1])).slice(0, 25);
    const handles = uniq([...html.matchAll(/youtube\.com\/(@[A-Za-z0-9._-]{3,40}|channel\/UC[A-Za-z0-9_-]{22})/g)].map((m) => m[1])).slice(0, 3);
    const twitch = uniq([...html.matchAll(/twitch\.tv\/(?:embed\/)?\??(?:channel=)?([A-Za-z0-9_]{3,25})/g)].map((m) => m[1].toLowerCase())).filter((x) => !["videos", "directory", "embed", "settings", "p", "store", "jobs", "team"].includes(x)).slice(0, 2);
    return { videos, handles, twitch };
  } catch {
    return none;
  }
}

/** The streams for an event, the official one first. Kept for ten minutes. */
export async function eventStreams(tourId: string, name: string): Promise<EventStreams> {
  const store = (cache.__outpostEventStream ??= new Map());
  const have = store.get(tourId);
  if (have && Date.now() - have.at < 10 * 60_000) return have.value;

  const t = await tournament(tourId).catch(() => null);
  const site = t?.tour.website ?? null;
  const links = site ? await linksOn(site) : { videos: [], handles: [], twitch: [] };
  const checked = await youtubeSaved();
  const out: EventStreams["streams"] = [];
  const add = (list: LiveStream[] | null, from: EventStreams["streams"][number]["from"]) => {
    for (const s of list ?? []) if (!out.some((x) => x.platform === s.platform && x.id === s.id)) out.push({ ...s, from });
  };

  if (checked) {
    // 1. What the organiser's page shows that is live now.
    add(await liveAmong(links.videos).catch(() => []), "organiser");
    // 2. What is live on the organiser's channel.
    if (out.length === 0) for (const h of links.handles) add(await liveOnChannel(h).catch(() => []), "channel");
  } else if (links.videos.length > 0) {
    // No key to ask whether it is live: the first video the organiser's page embeds is offered as it is.
    out.push({ platform: "youtube", id: links.videos[0], name: "The organizer's page", title: name, viewers: 0, thumbnail: null, from: "organiser" });
  }
  for (const login of links.twitch) out.push({ platform: "twitch", id: login, name: login, title: `${login} on Twitch`, viewers: 0, thumbnail: null, from: "organiser" });
  // 3. The big broadcasters: whatever they have live that is about this event. Offered beside the organiser's own feed.
  const big = await broadcastersLive().catch(() => []);
  add(
    big.filter((s) => aboutEvent(s.title, name, t?.tour.players ?? null)),
    "broadcaster",
  );
  // 4. A search by the event's name, only when nothing else was found.
  if (checked && out.length === 0) add(await youtubeLive(name.split("|")[0].trim().slice(0, 100), 3, true).catch(() => []), "search");

  // Eight at most: with the World Championship on, six left a broadcaster out.
  const value = { streams: out.slice(0, 8), checked };
  store.set(tourId, { at: Date.now(), value });
  return value;
}

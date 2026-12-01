import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db/client";
import { settings } from "@/db/schema";

/**
 * Chess videos (Watch): the channels you follow, their newest videos, and the series worth watching
 * from start to finish (a speedrun, a "building habits" course).
 *
 * Read with the YouTube Data API and a key of your own, pasted into Settings by you and kept on this
 * computer (never in a backup, never sent back to the browser). The key goes in a header, not in the
 * address. Only public lists are asked for: a channel by its handle or name, its uploads, a playlist's
 * videos. Nothing about you is sent, and a video opens on YouTube itself.
 */

export interface Channel {
  id: string;
  title: string;
  handle: string | null;
  thumb: string | null;
  /** The playlist that holds everything the channel has uploaded. */
  uploads: string;
}
export interface Series {
  id: string;
  title: string;
  channel: string;
  thumb: string | null;
  count: number | null;
}
export interface Video {
  id: string;
  title: string;
  channel: string;
  thumb: string | null;
  at: number | null;
}

/** Well-known chess channels, offered to follow. Each is looked up by its handle, and by its name if the handle has changed. */
export const SUGGESTED_CHANNELS: { name: string; handle: string }[] = [
  { name: "GothamChess", handle: "@GothamChess" },
  { name: "Daniel Naroditsky", handle: "@DanielNaroditskyGM" },
  { name: "chessbrah", handle: "@chessbrah" },
  { name: "agadmator's Chess Channel", handle: "@agadmator" },
  { name: "GMHikaru", handle: "@GMHikaru" },
  { name: "Anna Cramling", handle: "@AnnaCramling" },
  { name: "ChessBase India", handle: "@ChessBaseIndia" },
  { name: "Eric Rosen", handle: "@eric-rosen" },
  { name: "John Bartholomew", handle: "@JohnBartholomewChess" },
  { name: "Saint Louis Chess Club", handle: "@STLChessClub" },
  { name: "Chess Vibes", handle: "@ChessVibesOfficial" },
  { name: "Remote Chess Academy", handle: "@GMIgorSmirnov" },
  { name: "ChessDojo", handle: "@ChessDojo" },
  { name: "Hanging Pawns", handle: "@HangingPawns" },
];

/** Series people recommend to improving players. Each is found by a search the first time it is added, and what was found is shown. */
export const SUGGESTED_SERIES: { label: string; query: string }[] = [
  { label: "Naroditsky's speedruns", query: "Daniel Naroditsky speedrun playlist" },
  { label: "Building Habits (chessbrah)", query: "chessbrah Building Habits playlist" },
  { label: "How to Win at Chess (GothamChess)", query: "GothamChess How to Win at Chess playlist" },
  { label: "Chess Fundamentals (John Bartholomew)", query: "John Bartholomew Chess Fundamentals playlist" },
  { label: "Climbing the Rating Ladder (John Bartholomew)", query: "John Bartholomew Climbing the Rating Ladder playlist" },
];

const UA = "Bastion chess trainer (chess videos)";
const cache = globalThis as unknown as { __outpostYoutube?: Map<string, { at: number; value: unknown }> };
const mem = () => (cache.__outpostYoutube ??= new Map());

async function setting<T>(key: string): Promise<T | null> {
  const row = await db.query.settings.findFirst({ where: eq(settings.key, key) });
  return (row?.value as T | undefined) ?? null;
}
async function store(key: string, value: unknown) {
  const row = { key, value, updatedAt: new Date() };
  await db.insert(settings).values(row).onConflictDoUpdate({ target: settings.key, set: row });
}

const apiKey = async () => {
  const k = await setting<string>("youtubeKey").catch(() => null);
  return typeof k === "string" && k.length > 20 ? k : null;
};
export const youtubeSaved = async () => (await apiKey()) !== null;

/* eslint-disable @typescript-eslint/no-explicit-any -- the API's JSON is read field by field below */
async function api(path: string, key: string): Promise<{ ok: true; data: any } | { ok: false; status: number; message: string }> {
  try {
    const res = await fetch(`https://www.googleapis.com/youtube/v3/${path}`, { headers: { "x-goog-api-key": key, "user-agent": UA }, signal: AbortSignal.timeout(10_000), cache: "no-store" });
    const j = (await res.json().catch(() => null)) as any;
    if (!res.ok) return { ok: false, status: res.status, message: String(j?.error?.message ?? `YouTube answered ${res.status}`).slice(0, 200) };
    return { ok: true, data: j };
  } catch {
    return { ok: false, status: 0, message: "YouTube couldn't be reached." };
  }
}

/** Stores the key after one small request with it; empty removes it. Answers with what went wrong, if anything. */
export async function saveYoutubeKey(key: string): Promise<string | null> {
  mem().clear();
  if (!key) {
    await db.delete(settings).where(eq(settings.key, "youtubeKey"));
    return null;
  }
  if (!/^[A-Za-z0-9._~-]{20,300}$/.test(key)) return "That doesn't look like an API key: it should be one run of letters, digits and dashes with no spaces.";
  const r = await api("videoCategories?part=snippet&regionCode=US", key);
  if (!r.ok && r.status !== 0) return `YouTube didn't accept that key: ${r.message}`;
  await store("youtubeKey", key);
  return null;
}

const thumbOf = (s: any): string | null => {
  const t = s?.thumbnails;
  const url = t?.medium?.url ?? t?.default?.url ?? t?.high?.url;
  return typeof url === "string" && url.startsWith("https://") ? url : null;
};

export const followed = async (): Promise<Channel[]> => (await setting<Channel[]>("youtubeFollow").catch(() => null)) ?? [];
export const savedSeries = async (): Promise<Series[]> => (await setting<Series[]>("youtubeSeries").catch(() => null)) ?? [];

const channelOf = (c: any): Channel | null => {
  const uploads = c?.contentDetails?.relatedPlaylists?.uploads;
  if (typeof c?.id !== "string" || typeof uploads !== "string") return null;
  return { id: c.id, title: String(c.snippet?.title ?? "A channel").slice(0, 100), handle: typeof c.snippet?.customUrl === "string" ? c.snippet.customUrl : null, thumb: thumbOf(c.snippet), uploads };
};

/**
 * Follows a channel given as its handle ("@GothamChess"), its address on YouTube, its id, or its name.
 * A handle or id is looked up directly; anything else is searched for and the first channel found is taken.
 */
export async function follow(text: string): Promise<{ channel: Channel } | { error: string }> {
  const key = await apiKey();
  if (!key) return { error: "Add your YouTube API key in Settings first." };
  const t = text.trim().slice(0, 200);
  if (!t) return { error: "Type a channel's handle, address or name." };
  const id = t.match(/(UC[A-Za-z0-9_-]{22})/)?.[1];
  const handle = t.match(/@([A-Za-z0-9._-]{3,40})/)?.[1];
  const part = "part=snippet,contentDetails";
  let found: Channel | null = null;
  if (id) {
    const r = await api(`channels?${part}&id=${id}`, key);
    if (!r.ok) return { error: r.message };
    found = channelOf(r.data.items?.[0]);
  } else if (handle) {
    const r = await api(`channels?${part}&forHandle=${encodeURIComponent(`@${handle}`)}`, key);
    if (!r.ok) return { error: r.message };
    found = channelOf(r.data.items?.[0]);
  }
  if (!found) {
    // By name: the handle part without its sign, or the words as typed.
    const q = (handle ?? t).replace(/^https?:\/\/\S*\//, "").replace(/[@/]/g, " ").trim();
    const s = await api(`search?part=snippet&type=channel&maxResults=1&q=${encodeURIComponent(`${q} chess`)}`, key);
    if (!s.ok) return { error: s.message };
    const cid = s.data.items?.[0]?.id?.channelId;
    if (typeof cid !== "string") return { error: "No channel was found for that." };
    const r = await api(`channels?${part}&id=${cid}`, key);
    if (!r.ok) return { error: r.message };
    found = channelOf(r.data.items?.[0]);
  }
  if (!found) return { error: "No channel was found for that." };
  const list = await followed();
  if (!list.some((c) => c.id === found.id)) await store("youtubeFollow", [...list, found].slice(0, 40));
  mem().delete("latest");
  return { channel: found };
}

export async function unfollow(id: string) {
  await store("youtubeFollow", (await followed()).filter((c) => c.id !== id));
  mem().delete("latest");
}

/** Adds a series: a playlist's address or id, or words to search for (the first playlist found is taken, and shown). */
export async function addSeries(text: string): Promise<{ series: Series } | { error: string }> {
  const key = await apiKey();
  if (!key) return { error: "Add your YouTube API key in Settings first." };
  const t = text.trim().slice(0, 200);
  if (!t) return { error: "Paste a playlist's address, or type what to look for." };
  let id = t.match(/[?&]list=([A-Za-z0-9_-]{13,60})/)?.[1] ?? t.match(/^((?:PL|UU|OL|FL)[A-Za-z0-9_-]{11,60})$/)?.[1] ?? null;
  if (!id) {
    const s = await api(`search?part=snippet&type=playlist&maxResults=1&q=${encodeURIComponent(t)}`, key);
    if (!s.ok) return { error: s.message };
    id = s.data.items?.[0]?.id?.playlistId ?? null;
    if (typeof id !== "string") return { error: "No playlist was found for that." };
  }
  const r = await api(`playlists?part=snippet,contentDetails&id=${encodeURIComponent(id)}`, key);
  if (!r.ok) return { error: r.message };
  const p = r.data.items?.[0];
  if (!p) return { error: "That playlist couldn't be read (it may be private)." };
  const series: Series = { id: String(p.id), title: String(p.snippet?.title ?? "A series").slice(0, 140), channel: String(p.snippet?.channelTitle ?? "").slice(0, 100), thumb: thumbOf(p.snippet), count: typeof p.contentDetails?.itemCount === "number" ? p.contentDetails.itemCount : null };
  const list = await savedSeries();
  if (!list.some((x) => x.id === series.id)) await store("youtubeSeries", [...list, series].slice(0, 40));
  return { series };
}

export async function removeSeries(id: string) {
  await store("youtubeSeries", (await savedSeries()).filter((s) => s.id !== id));
}

const videoOf = (i: any): Video | null => {
  const id = i?.contentDetails?.videoId ?? i?.snippet?.resourceId?.videoId;
  const title = String(i?.snippet?.title ?? "");
  // A video that was removed or made private is still listed, without anything to show.
  if (typeof id !== "string" || !/^[A-Za-z0-9_-]{6,20}$/.test(id) || !title || title === "Private video" || title === "Deleted video") return null;
  const at = Date.parse(i?.contentDetails?.videoPublishedAt ?? i?.snippet?.publishedAt ?? "");
  return { id, title: title.slice(0, 160), channel: String(i?.snippet?.videoOwnerChannelTitle ?? i?.snippet?.channelTitle ?? "").slice(0, 100), thumb: thumbOf(i?.snippet), at: Number.isFinite(at) ? at : null };
};

async function kept<T>(name: string, ms: number, make: () => Promise<T | null>): Promise<T | null> {
  const have = mem().get(name);
  if (have && Date.now() - have.at < ms) return have.value as T;
  const value = await make();
  if (value !== null) mem().set(name, { at: Date.now(), value });
  return value ?? ((have?.value as T | undefined) ?? null);
}

/** The newest videos of the channels you follow, newest first; asked for at most once in half an hour. */
export async function latestVideos(limit = 16): Promise<Video[]> {
  const key = await apiKey();
  const channels = await followed();
  if (!key || channels.length === 0) return [];
  const all = await kept<Video[]>("latest", 30 * 60_000, async () => {
    const lists = await Promise.all(
      channels.map(async (c) => {
        const r = await api(`playlistItems?part=snippet,contentDetails&maxResults=6&playlistId=${encodeURIComponent(c.uploads)}`, key);
        return r.ok ? ((r.data.items ?? []) as any[]).map(videoOf).filter((v): v is Video => v !== null) : [];
      }),
    );
    return lists.flat().sort((a, b) => (b.at ?? 0) - (a.at ?? 0));
  });
  return (all ?? []).slice(0, limit);
}

/** A series from its first video to its last (up to 200), in the order its maker put them. */
export async function seriesVideos(id: string): Promise<Video[] | null> {
  const key = await apiKey();
  if (!key || !/^[A-Za-z0-9_-]{13,60}$/.test(id)) return null;
  return kept<Video[]>(`series:${id}`, 6 * 3600_000, async () => {
    const out: Video[] = [];
    let page = "";
    for (let n = 0; n < 4; n++) {
      const r = await api(`playlistItems?part=snippet,contentDetails&maxResults=50&playlistId=${encodeURIComponent(id)}${page ? `&pageToken=${page}` : ""}`, key);
      if (!r.ok) return out.length ? out : null;
      out.push(...((r.data.items ?? []) as any[]).map(videoOf).filter((v): v is Video => v !== null));
      page = typeof r.data.nextPageToken === "string" ? r.data.nextPageToken : "";
      if (!page) break;
    }
    return out;
  });
}

/**
 * Live streams on YouTube for these words ("chess", or an event's name), the most watched first; null
 * without a key. A search costs a hundredth of the key's daily allowance, so an answer is kept for
 * twenty minutes. In English or Hindi where the stream says its language, in Latin letters otherwise,
 * with more than five people watching.
 */
export async function youtubeLive(words: string, limit = 12, any = false): Promise<import("./streams").LiveStream[] | null> {
  const key = await apiKey();
  if (!key) return null;
  const q = words.trim().slice(0, 100);
  if (!q) return [];
  // `any` is for one event's own stream: whatever its language and however few are watching, by how well it matches the name.
  const found = await kept<import("./streams").LiveStream[]>(`live:${any ? "any:" : ""}${q.toLowerCase()}`, 20 * 60_000, async () => {
    const s = await api(`search?part=snippet&type=video&eventType=live&order=${any ? "relevance" : "viewCount"}&maxResults=25${any ? "" : "&relevanceLanguage=en"}&q=${encodeURIComponent(q)}`, key);
    if (!s.ok) return null;
    const ids = ((s.data.items ?? []) as any[]).map((i) => i?.id?.videoId).filter((x): x is string => typeof x === "string" && /^[A-Za-z0-9_-]{6,20}$/.test(x));
    if (ids.length === 0) return [];
    const v = await api(`videos?part=snippet,liveStreamingDetails&id=${ids.join(",")}`, key);
    if (!v.ok) return null;
    const words4 = [...new Set(q.toLowerCase().replace(/[^a-z ]+/g, " ").split(/\s+/).filter((w) => w.length >= 4 && !["chess", "open", "tour", "final", "grand", "round", "robin", "rapid", "blitz", "group", "women", "womens"].includes(w)))];
    const latin = (t: string) => !/[^\u0000-\u024F\u1E00-\u1EFF\u2000-\u206F\u2600-\u27BF\uD83C-\uDBFF\uDC00-\uDFFF\uFE0F]/.test(t);
    const list: import("./streams").LiveStream[] = [];
    for (const i of (v.data.items ?? []) as any[]) {
      {
        const lang = String(i?.snippet?.defaultAudioLanguage ?? i?.snippet?.defaultLanguage ?? "").toLowerCase();
        const title = String(i?.snippet?.title ?? "").slice(0, 140);
        const name = String(i?.snippet?.channelTitle ?? "").slice(0, 80);
        const viewers = Number(i?.liveStreamingDetails?.concurrentViewers);
        // For one event: the stream has to name it (two of its telling words), or anything live would do for a search.
        const text = `${title} ${name}`.toLowerCase();
        const about = words4.length === 0 ? text.includes("chess") : words4.filter((w) => text.includes(w)).length >= Math.min(2, words4.length);
        const ok = any ? about && (!lang || /^(en|hi)/.test(lang)) : lang ? /^(en|hi)/.test(lang) : latin(title) && latin(name);
        if (ok && typeof i?.id === "string" && (any || (Number.isFinite(viewers) && viewers > 5))) list.push({ platform: "youtube", id: i.id, name, title, viewers: Number.isFinite(viewers) ? viewers : 0, thumbnail: thumbOf(i.snippet) });
      }
    }
    // An event's streams keep the order of the search (the closest match first).
    return any ? list.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id)) : list.sort((a, b) => b.viewers - a.viewers);
  });
  return (found ?? []).slice(0, limit);
}

/** Of these videos, the ones being broadcast live now (one unit of the key's allowance for each fifty, up to 150). */
export async function liveAmong(ids: string[]): Promise<import("./streams").LiveStream[] | null> {
  const key = await apiKey();
  if (!key) return null;
  const clean = [...new Set(ids.filter((x) => /^[A-Za-z0-9_-]{11}$/.test(x)))].slice(0, 150);
  if (clean.length === 0) return [];
  const items: any[] = [];
  for (let i = 0; i < clean.length; i += 50) {
    const v = await api(`videos?part=snippet,liveStreamingDetails&id=${clean.slice(i, i + 50).join(",")}`, key);
    if (v.ok) items.push(...((v.data.items ?? []) as any[]));
  }
  return items
    .filter((i) => i?.snippet?.liveBroadcastContent === "live" && typeof i?.id === "string")
    .map((i) => {
      const viewers = Number(i?.liveStreamingDetails?.concurrentViewers);
      return { platform: "youtube" as const, id: i.id as string, name: String(i.snippet?.channelTitle ?? "").slice(0, 80), title: String(i.snippet?.title ?? "").slice(0, 140), viewers: Number.isFinite(viewers) ? viewers : 0, thumbnail: thumbOf(i.snippet) };
    })
    .sort((a, b) => b.viewers - a.viewers);
}

/** What a channel is broadcasting live now, from its newest uploads (a live broadcast is listed among them): "@handle" or "channel/UC...". */
export async function liveOnChannel(ref: string): Promise<import("./streams").LiveStream[] | null> {
  const key = await apiKey();
  if (!key) return null;
  const id = ref.match(/UC[A-Za-z0-9_-]{22}/)?.[0];
  const c = await api(id ? `channels?part=contentDetails&id=${id}` : `channels?part=contentDetails&forHandle=${encodeURIComponent(ref)}`, key);
  const uploads = c.ok ? c.data.items?.[0]?.contentDetails?.relatedPlaylists?.uploads : null;
  if (typeof uploads !== "string") return [];
  const list = await api(`playlistItems?part=contentDetails&maxResults=10&playlistId=${encodeURIComponent(uploads)}`, key);
  if (!list.ok) return [];
  return liveAmong(((list.data.items ?? []) as any[]).map((i) => i?.contentDetails?.videoId).filter((x): x is string => typeof x === "string"));
}

const uploadsOf = new Map<string, string | null>();

/**
 * What these channels are broadcasting live now. A channel's list of uploads is found once and
 * remembered; after that a pass costs one unit a channel and one for all their newest videos together.
 */
export async function liveOnChannels(refs: string[]): Promise<import("./streams").LiveStream[] | null> {
  const key = await apiKey();
  if (!key) return null;
  const ids: string[] = [];
  await Promise.all(
    refs.map(async (ref) => {
      if (!uploadsOf.has(ref)) {
        const id = ref.match(/UC[A-Za-z0-9_-]{22}/)?.[0];
        const c = await api(id ? `channels?part=contentDetails&id=${id}` : `channels?part=contentDetails&forHandle=${encodeURIComponent(ref)}`, key);
        const up = c.ok ? c.data.items?.[0]?.contentDetails?.relatedPlaylists?.uploads : undefined;
        // A handle that doesn't exist is remembered as such; a failed request is tried again next time.
        if (c.ok) uploadsOf.set(ref, typeof up === "string" ? up : null);
      }
      const uploads = uploadsOf.get(ref);
      if (!uploads) return;
      // The newest twelve: a channel that posts clips all day (ChessBase India) has its live stream further down than four.
      const list = await api(`playlistItems?part=contentDetails&maxResults=12&playlistId=${encodeURIComponent(uploads)}`, key);
      if (list.ok) for (const i of (list.data.items ?? []) as any[]) if (typeof i?.contentDetails?.videoId === "string") ids.push(i.contentDetails.videoId);
    }),
  );
  return liveAmong(ids);
}

import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db/client";
import { settings } from "@/db/schema";

/**
 * Chess TV (Watch): who is streaming chess on Twitch right now.
 *
 * Twitch's API needs an application of your own: a Client ID and a secret, made at dev.twitch.tv and
 * pasted into Settings by you. They are kept on this computer (never in a backup, never sent back to
 * the browser) and used for two requests: one for an app token, one for the public list of live
 * streams in the Chess category. Nothing about you is sent. Without keys the panel says how to add them.
 */

export interface ChessStream {
  login: string;
  name: string;
  title: string;
  viewers: number;
  language: string;
  /** A small picture of the stream as it is now. */
  thumbnail: string | null;
  startedAt: number | null;
}

const KEY = "twitch";
const UA = "Bastion chess trainer (chess streams)";
const cache = globalThis as unknown as { __outpostTwitch?: { token?: { value: string; until: number; id: string }; game?: string; streams?: { at: number; list: ChessStream[] } } };
const mem = () => (cache.__outpostTwitch ??= {});

async function keys(): Promise<{ clientId: string; secret: string } | null> {
  const row = await db.query.settings.findFirst({ where: eq(settings.key, KEY) });
  const v = row?.value as { clientId?: unknown; secret?: unknown } | undefined;
  return typeof v?.clientId === "string" && typeof v?.secret === "string" && v.clientId && v.secret ? { clientId: v.clientId, secret: v.secret } : null;
}

export async function twitchSaved(): Promise<boolean> {
  return (await keys()) !== null;
}

/** Asks Twitch for an app token with these keys: the check that they work. */
async function tokenFor(clientId: string, secret: string): Promise<{ value: string; until: number } | null> {
  const res = await fetch("https://id.twitch.tv/oauth2/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", "user-agent": UA },
    body: new URLSearchParams({ client_id: clientId, client_secret: secret, grant_type: "client_credentials" }),
    signal: AbortSignal.timeout(9000),
    cache: "no-store",
  });
  if (!res.ok) return null;
  const j = (await res.json()) as { access_token?: unknown; expires_in?: unknown };
  if (typeof j.access_token !== "string") return null;
  return { value: j.access_token, until: Date.now() + (typeof j.expires_in === "number" ? j.expires_in : 3600) * 1000 - 60_000 };
}

/** Stores the keys after checking them with Twitch; both empty removes them. Answers with what went wrong, if anything. */
export async function saveTwitch(clientId: string, secret: string): Promise<string | null> {
  cache.__outpostTwitch = {};
  if (!clientId && !secret) {
    await db.delete(settings).where(eq(settings.key, KEY));
    return null;
  }
  if (!/^[a-z0-9]{20,40}$/i.test(clientId) || !/^[a-z0-9]{20,40}$/i.test(secret)) return "A Client ID and a secret are each about 30 letters and digits.";
  let token: Awaited<ReturnType<typeof tokenFor>>;
  try {
    token = await tokenFor(clientId, secret);
  } catch {
    return "Twitch couldn't be reached to check the keys. Try again when you are online.";
  }
  if (!token) return "Twitch didn't accept those keys. Check the Client ID, and make a new secret if you are not sure of it.";
  const row = { key: KEY, value: { clientId, secret }, updatedAt: new Date() };
  await db.insert(settings).values(row).onConflictDoUpdate({ target: settings.key, set: row });
  mem().token = { ...token, id: clientId };
  return null;
}

async function helix(path: string, k: { clientId: string; secret: string }): Promise<unknown | null> {
  const m = mem();
  if (!m.token || m.token.id !== k.clientId || m.token.until < Date.now()) {
    const t = await tokenFor(k.clientId, k.secret);
    if (!t) return null;
    m.token = { ...t, id: k.clientId };
  }
  const res = await fetch(`https://api.twitch.tv/helix/${path}`, { headers: { authorization: `Bearer ${m.token.value}`, "client-id": k.clientId, "user-agent": UA }, signal: AbortSignal.timeout(9000), cache: "no-store" });
  if (res.status === 401) m.token = undefined;
  return res.ok ? await res.json() : null;
}

/* eslint-disable @typescript-eslint/no-explicit-any -- the API's JSON is read field by field below */
/**
 * Live chess streams in English or Hindi with more than five viewers, the most watched first, twenty at most; null when no
 * keys are saved, and an empty list when Twitch doesn't answer. Asked for at most once in two minutes.
 */
export async function chessStreams(): Promise<ChessStream[] | null> {
  const k = await keys().catch(() => null);
  if (!k) return null;
  const m = mem();
  if (m.streams && Date.now() - m.streams.at < 120_000) return m.streams.list;
  try {
    if (!m.game) {
      const g = (await helix("games?name=Chess", k)) as any;
      const id = g?.data?.[0]?.id;
      if (typeof id !== "string") return m.streams?.list ?? [];
      m.game = id;
    }
    const j = (await helix(`streams?game_id=${encodeURIComponent(m.game)}&type=live&first=40&language=en&language=hi`, k)) as any;
    if (!j) return m.streams?.list ?? [];
    const latinOnly = (t: string) => !/[^\u0000-\u024F\u1E00-\u1EFF\u2000-\u206F\u2600-\u27BF\uD83C-\uDBFF\uDC00-\uDFFF\uFE0F]/.test(t);
    const list: ChessStream[] = (Array.isArray(j.data) ? j.data : [])
      .map((s: any) => ({
        login: String(s.user_login ?? ""),
        name: String(s.user_name ?? s.user_login ?? ""),
        title: String(s.title ?? "").slice(0, 140),
        viewers: typeof s.viewer_count === "number" ? s.viewer_count : 0,
        language: String(s.language ?? ""),
        thumbnail: typeof s.thumbnail_url === "string" && s.thumbnail_url.startsWith("https://") ? s.thumbnail_url.replace("{width}x{height}", "320x180") : null,
        startedAt: Number.isFinite(Date.parse(s.started_at)) ? Date.parse(s.started_at) : null,
      }))
      // More than five people watching, and written in Latin letters like the rest of the app.
      .filter((s: ChessStream) => /^[a-z0-9_]{2,30}$/i.test(s.login) && s.viewers > 5 && latinOnly(s.title) && latinOnly(s.name))
      .slice(0, 20);
    m.streams = { at: Date.now(), list };
    return list;
  } catch {
    return m.streams?.list ?? [];
  }
}

/** Which of these Twitch channels are live now, with what they are showing; null when no keys are saved. */
export async function liveByLogin(logins: string[]): Promise<ChessStream[] | null> {
  const k = await keys().catch(() => null);
  if (!k) return null;
  const clean = logins.filter((x) => /^[a-z0-9_]{2,30}$/i.test(x)).slice(0, 50);
  if (clean.length === 0) return [];
  try {
    const j = (await helix(`streams?type=live&${clean.map((x) => `user_login=${encodeURIComponent(x)}`).join("&")}`, k)) as any;
    return (Array.isArray(j?.data) ? j.data : []).map((s: any) => ({
      login: String(s.user_login ?? ""),
      name: String(s.user_name ?? s.user_login ?? ""),
      title: String(s.title ?? "").slice(0, 140),
      viewers: typeof s.viewer_count === "number" ? s.viewer_count : 0,
      language: String(s.language ?? ""),
      thumbnail: typeof s.thumbnail_url === "string" && s.thumbnail_url.startsWith("https://") ? s.thumbnail_url.replace("{width}x{height}", "320x180") : null,
      startedAt: Number.isFinite(Date.parse(s.started_at)) ? Date.parse(s.started_at) : null,
    }));
  } catch {
    return [];
  }
}

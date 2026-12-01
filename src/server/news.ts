import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db/client";
import { settings } from "@/db/schema";
import { broadcasts, otherScript } from "./watch";
import { aboutNews } from "@/lib/watch/about";

/**
 * Chess now (PLAN-6): tournaments being played and the latest headlines, for Today.
 *
 * Read from what the sites publish for exactly this: Lichess's list of broadcasts and the news
 * feeds of Chess.com, ChessBase, FIDE, The Week in Chess, the Lichess blog and Chessdom. Only a headline, its
 * date and its link are kept; the article is read on the site it belongs to. Nothing of yours is
 * sent: the requests carry no name, key or cookie. Kept for half an hour, and switched off in
 * Settings by anyone who wants the app to stay off the internet.
 */

export interface ChessEvent {
  /** The tournament's id: it opens in the app at /watch/<id>. */
  id: string;
  name: string;
  /** 5 is the strongest kind of event. */
  tier: number;
  /** "Game 1", "Round 7" */
  round: string | null;
  /** When the round starts or started. */
  startsAt: number | null;
  /** A round is being played now. */
  live: boolean;
  /** "Geneva, Switzerland" */
  place: string | null;
  players: string | null;
}

export interface Headline {
  title: string;
  url: string;
  source: string;
  at: number | null;
  /** The article's picture, where the feed gives one. */
  image?: string | null;
  /** The feed's own first lines about the article, cut short. The article itself is read on its site. */
  summary?: string | null;
}

export interface ChessNow {
  events: ChessEvent[];
  news: Headline[];
  fetchedAt: number;
}

const FEEDS: { source: string; url: string }[] = [
  { source: "Chess.com", url: "https://www.chess.com/rss/news" },
  { source: "ChessBase", url: "https://en.chessbase.com/feed" },
  { source: "FIDE", url: "https://www.fide.com/feed" },
  { source: "The Week in Chess", url: "https://theweekinchess.com/twic-rss-feed" },
  { source: "Lichess", url: "https://lichess.org/blog.atom" },
  { source: "Chessdom", url: "https://www.chessdom.com/feed/" },
];
// Tried on 23 November 2026 and not answering as feeds: ChessBase India (no feed found; it has a link on the
// panel), US Chess (refuses), Chess24 (gone), Chess Daily News (no answer).

const KEEP_MS = 30 * 60_000;
const cache = globalThis as unknown as { __outpostNews5?: ChessNow };

async function get(url: string, accept: string): Promise<string | null> {
  try {
    const res = await fetch(url, { headers: { accept, "user-agent": "Bastion chess trainer (news reader)" }, signal: AbortSignal.timeout(7000), cache: "no-store" });
    return res.ok ? await res.text() : null;
  } catch {
    return null;
  }
}

const decode = (s: string) =>
  s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    // A tag is a break between words (a paragraph's end, a line break): taking it out without leaving
    // a space ran the sentences together, as in "November 24.Lichess".
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;|&#160;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n)))
    .replace(/\s+/g, " ")
    .replace(/\s+([.,;:!?])/g, "$1")
    // And where the site itself left the space out: a full stop straight before a capitalised word.
    .replace(/([a-z0-9)\]"'])([.!?])(?=[A-Z][a-z])/g, "$1$2 ")
    .trim();

const tag = (block: string, name: string) => block.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`, "i"))?.[1] ?? null;

/** The items of an RSS or Atom feed: title, link and date. A page that isn't a feed (a block page, say) gives none. */
export function parseFeed(xml: string, source: string): Headline[] {
  const out: Headline[] = [];
  for (const m of xml.matchAll(/<(item|entry)\b[\s\S]*?<\/\1>/gi)) {
    const block = m[0];
    const title = decode(tag(block, "title") ?? "");
    const link = decode(tag(block, "link") ?? "") || (block.match(/<link[^>]*href="([^"]+)"/i)?.[1] ?? "");
    const date = tag(block, "pubDate") ?? tag(block, "updated") ?? tag(block, "published") ?? tag(block, "dc:date");
    const at = date ? Date.parse(decode(date)) : Number.NaN;
    // The picture: what the feed marks as one, or the first picture in its text.
    const body = tag(block, "content:encoded") ?? tag(block, "content") ?? "";
    const about = tag(block, "description") ?? tag(block, "summary") ?? "";
    const marked = block.match(/<(?:media:content|media:thumbnail|enclosure)[^>]*url=["'](https:\/\/[^"']+)["'][^>]*>/i);
    const markedOk = marked && (!/enclosure/i.test(marked[0]) || /type="image\//i.test(marked[0]) || /\.(jpe?g|png|webp)(\?|$)/i.test(marked[1]));
    const inText = `${about}${body}`.replace(/<!\[CDATA\[|\]\]>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').match(/<img[^>]*src="(https:\/\/[^"]+)"/i);
    const image = (markedOk ? marked[1] : inText?.[1])?.replace(/&amp;/g, "&") ?? null;
    const words = decode(decode(about || body));
    const summary = words && words !== title ? (words.length > 210 ? `${words.slice(0, 200).replace(/\s\S*$/, "")}…` : words) : null;
    // Headlines are read in English: one written in other letters is left out.
    if (title && !otherScript(title) && /^https?:\/\//.test(link)) out.push({ title: title.slice(0, 160), url: link, source, at: Number.isFinite(at) ? at : null, image: image && image.length < 600 ? image : null, summary: summary && !otherScript(summary) ? summary : null });
  }
  return out;
}

/** National team leagues are broadcast as strong events but are of local interest: Today leaves them to the Watch page. */
const LEAGUE = /team|equipos|ekipno|liga\b|league|bundesliga|divisi[oó]n|clubs?\b|extraliga|meesterklasse|superleague/i;

async function events(): Promise<ChessEvent[]> {
  const all = await broadcasts();
  return (all?.live ?? [])
    .filter((t) => t.tier >= 5 || (t.tier === 4 && !LEAGUE.test(t.name)))
    .slice(0, 6)
    .map((t) => ({ id: t.id, name: t.name, tier: t.tier, round: t.round?.name ?? null, startsAt: t.round?.startsAt ?? null, live: !!t.round?.ongoing, place: t.place, players: t.players }));
}

async function headlines(): Promise<Headline[]> {
  const lists = await Promise.all(FEEDS.map(async (f) => parseFeed((await get(f.url, "application/rss+xml, application/atom+xml, text/xml")) ?? "", f.source).slice(0, 4)));
  const list = lists
    .flat()
    .sort((a, b) => (b.at ?? 0) - (a.at ?? 0))
    .slice(0, 14);
  // Some feeds (Chess.com, ChessBase) carry no pictures: the article's own page names one for exactly this use.
  await Promise.all(
    list.map(async (n) => {
      if (n.image && n.summary) return;
      const page = await preview(n.url);
      n.image ??= page.image;
      n.summary ??= page.summary;
    }),
  );
  return list;
}

/** The picture and the one-line description an article's page offers for previews of it (its "og" tags). */
async function preview(url: string): Promise<{ image: string | null; summary: string | null }> {
  const none = { image: null, summary: null };
  // A feed's links are followed only to the news sites themselves, never to another address a feed might name.
  let host = "";
  try {
    host = new URL(url).hostname;
  } catch {
    return none;
  }
  if (!/(^|\.)(chess\.com|chessbase\.com|fide\.com|theweekinchess\.com|lichess\.org|chessdom\.com)$/.test(host) || !url.startsWith("https://")) return none;
  const html = await get(url, "text/html");
  if (!html) return none;
  const head = html.slice(0, 120_000);
  const meta = (name: string) => {
    const m = head.match(new RegExp(`<meta[^>]+(?:property|name)=["']${name}["'][^>]*>`, "i"))?.[0];
    return m?.match(/content=["']([^"']+)["']/i)?.[1] ?? null;
  };
  const image = meta("og:image") ?? meta("twitter:image");
  const words = decode(meta("og:description") ?? meta("description") ?? "");
  return {
    image: image && /^https:\/\//.test(image) && image.length < 600 ? image.replace(/&amp;/g, "&") : null,
    summary: words && !otherScript(words) ? (words.length > 210 ? `${words.slice(0, 200).replace(/\s\S*$/, "")}…` : words) : null,
  };
}

export async function newsEnabled(): Promise<boolean> {
  const row = await db.query.settings.findFirst({ where: eq(settings.key, "news") });
  return (row?.value as { enabled?: boolean } | undefined)?.enabled !== false;
}

export async function setNewsEnabled(enabled: boolean) {
  const row = { key: "news", value: { enabled }, updatedAt: new Date() };
  await db.insert(settings).values(row).onConflictDoUpdate({ target: settings.key, set: row });
  if (!enabled) cache.__outpostNews5 = undefined;
}

/** Tournaments and headlines, or null when the panel is switched off. A source that doesn't answer is left out. */
export async function chessNow(): Promise<ChessNow | null> {
  if (!(await newsEnabled().catch(() => true))) return null;
  const have = cache.__outpostNews5;
  if (have && Date.now() - have.fetchedAt < KEEP_MS) return have;
  const [e, n] = await Promise.all([events(), headlines()]);
  // Nothing came back (no internet): keep what there was, and try again next time.
  if (e.length === 0 && n.length === 0) return have ?? { events: [], news: [], fetchedAt: 0 };
  const next = { events: e, news: n, fetchedAt: Date.now() };
  cache.__outpostNews5 = next;
  return next;
}


/**
 * The headlines about one event: those that name enough of the telling words of its name (its place,
 * its sponsor, "World Championship"), so a page about an event can carry its news. A name with
 * initials in it ("WR", "TCEC") must be matched on those: "Grand", "Tour" and "Final" alone are in too many names.
 */
export async function eventNews(name: string): Promise<Headline[]> {
  const now = await chessNow().catch(() => null);
  if (!now) return [];
  // The rule is in lib/watch/about.ts, with its tests: the event's telling words, and the same kind of event.
  return now.news.filter((n) => aboutNews(`${n.title} ${n.summary ?? ""}`, name));
}

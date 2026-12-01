import "server-only";
import { roundName } from "@/lib/watch/about";

/**
 * Watch (PLAN-6): tournaments being broadcast, their rounds and their games, read from Lichess's
 * public broadcast API (https://lichess.org/api#tag/Broadcasts), which is published for this use.
 * The games are shown on the app's own board. Nothing of yours is sent: no name, key or cookie.
 * Answers are kept for a short while so a page of boards doesn't ask the same thing many times.
 */

export interface Tour {
  id: string;
  name: string;
  /** 5 is the strongest kind of event, 3 the ordinary kind. */
  tier: number;
  image: string | null;
  place: string | null;
  players: string | null;
  format: string | null;
  /** A team event: its players belong to teams and the rounds are matches between them. */
  teams: boolean;
  timeControl: string | null;
  /** The kind of time control by FIDE's own three: "Classical", "Rapid" or "Blitz". */
  speed: string | null;
  website: string | null;
  /** First and last day, when known. */
  dates: number[];
  /** The round to open: the one being played, or the next, or the last. */
  round: { id: string; name: string; startsAt: number | null; ongoing: boolean; finished: boolean } | null;
}

export interface Round {
  id: string;
  name: string;
  startsAt: number | null;
  ongoing: boolean;
  finished: boolean;
}

export interface BoardPlayer {
  name: string;
  title: string | null;
  rating: number | null;
  fed: string | null;
  /** The player's team, in a team event. */
  team: string | null;
  /** Hundredths of a second left, when the broadcast carries clocks. */
  clock: number | null;
  /** The player's FIDE number, and their photograph when the broadcast has one. */
  fideId: number | null;
  photo: string | null;
  photoCredit: string | null;
}

export interface RoundGame {
  id: string;
  fen: string;
  lastMove: string | null;
  /** "*", "1-0", "0-1", "½-½" */
  status: string;
  players: [BoardPlayer, BoardPlayer];
  /** Seconds the side to move had been thinking when the boards were read (the clock of that side has run down by this much since its last move). */
  thinkTime: number | null;
}

export interface GameMoves {
  id: string;
  white: string;
  black: string;
  result: string;
  opening: string | null;
  /** The moves in SAN, and the clock after each where the broadcast has it ("1:30:58"). */
  moves: string[];
  clocks: (string | null)[];
}

const UA = "Bastion chess trainer (broadcast viewer)";
const kept = ((globalThis as unknown as { __outpostWatch?: Map<string, { at: number; value: unknown }> }).__outpostWatch ??= new Map());

async function cached<T>(key: string, ms: number, load: () => Promise<T | null>): Promise<T | null> {
  const have = kept.get(key);
  if (have && Date.now() - have.at < ms) return have.value as T;
  const value = await load().catch(() => null);
  // An answer that didn't come: the last one stands, if there was one.
  if (value === null) return (have?.value as T | undefined) ?? null;
  kept.set(key, { at: Date.now(), value });
  if (kept.size > 200) kept.delete(kept.keys().next().value!);
  return value;
}

async function get(url: string, accept: string): Promise<string | null> {
  const res = await fetch(url, { headers: { accept, "accept-language": "en-GB,en;q=0.9", "user-agent": UA }, signal: AbortSignal.timeout(9000), cache: "no-store" });
  return res.ok ? await res.text() : null;
}

/** A name with letters outside the Latin alphabets (Chinese, Korean, Cyrillic, Arabic...). */
export const otherScript = (name: string) => /[^\u0000-\u024F\u1E00-\u1EFF\u2000-\u206F]/.test(name);

/**
 * The app is in English, so what it shows is written in Latin letters. Text from a broadcast that has
 * other letters in it loses them (a round named in Korean beside its number keeps the number); with
 * nothing left it becomes `fallback`.
 */
export function latin(text: unknown, fallback: string | null): string | null {
  if (typeof text !== "string" || !text.trim()) return fallback;
  if (!otherScript(text)) return text;
  const kept = text
    .replace(/[^\u0000-\u024F\u1E00-\u1EFF\u2000-\u206F]+/g, " ")
    .replace(/\s+/g, " ")
    .replace(/^[\s|,:.\-]+|[\s|,:\-]+$/g, "")
    .trim();
  if (!/[A-Za-z]/.test(kept)) return /\d/.test(kept) && fallback ? `${fallback} ${kept.match(/\d+/)![0]}` : fallback;
  return kept;
}

/* eslint-disable @typescript-eslint/no-explicit-any -- the API's JSON is read field by field below */
const roundOf = (r: any): Round => ({ id: String(r.id), name: roundName(latin(r.name, "Round") ?? "Round"), startsAt: typeof r.startsAt === "number" ? r.startsAt : null, ongoing: !!r.ongoing, finished: !!r.finished });

function tourOf(t: any, round?: any): Tour {
  const info = t.info ?? {};
  return {
    id: String(t.id),
    name: String(t.name ?? "").slice(0, 140),
    tier: typeof t.tier === "number" ? t.tier : 3,
    image: typeof t.image === "string" && t.image.startsWith("https://") ? t.image : null,
    place: latin(info.location, null),
    players: latin(info.players, null),
    format: typeof info.format === "string" ? info.format.slice(0, 80) : null,
    teams: !!t.teamTable,
    timeControl: typeof info.tc === "string" ? info.tc.slice(0, 80) : null,
    speed: info.fideTC === "standard" ? "Classical" : info.fideTC === "rapid" ? "Rapid" : info.fideTC === "blitz" ? "Blitz" : null,
    website: typeof info.website === "string" && /^https?:\/\//.test(info.website) ? info.website : null,
    dates: Array.isArray(t.dates) ? t.dates.filter((d: unknown) => typeof d === "number") : [],
    round: round ? roundOf(round) : null,
  };
}

/** Tournaments being played, coming, and just finished. */
export async function broadcasts(): Promise<{ live: Tour[]; upcoming: Tour[]; past: Tour[] } | null> {
  return cached("top", 120_000, async () => {
    const text = await get("https://lichess.org/api/broadcast/top", "application/json");
    if (!text) return null;
    const j = JSON.parse(text);
    // An event named in another script (Chinese, Japanese, Cyrillic, Arabic) is left out: the list is read in Latin letters.
    const list = (items: any[]) =>
      items
        .map((x) => tourOf(x.tour, x.round))
        .filter((t) => !otherScript(t.name))
        .sort((a, b) => b.tier - a.tier);
    return { live: list(j.active ?? []), upcoming: list(j.upcoming ?? []), past: list(j.past?.currentPageResults ?? []).slice(0, 12) };
  });
}

/** One tournament and its rounds. */
export async function tournament(id: string): Promise<{ tour: Tour; rounds: Round[]; defaultRound: string | null } | null> {
  if (!/^[A-Za-z0-9]{6,12}$/.test(id)) return null;
  return cached(`tour:${id}`, 60_000, async () => {
    const text = await get(`https://lichess.org/api/broadcast/${id}`, "application/json");
    if (!text) return null;
    const j = JSON.parse(text);
    const rounds: Round[] = (j.rounds ?? []).map(roundOf);
    return { tour: tourOf(j.tour), rounds, defaultRound: typeof j.defaultRoundId === "string" ? j.defaultRoundId : (rounds.at(-1)?.id ?? null) };
  });
}

export interface Standing {
  rank: number | null;
  name: string;
  title: string | null;
  fed: string | null;
  rating: number | null;
  played: number;
  score: number;
  /** The rating the result so far is worth, and the rating gained or lost. */
  performance: number | null;
  change: number | null;
}

/** An event's table: every player with their points, by rank. Read again at most once a minute. */
export async function standings(tourId: string): Promise<Standing[] | null> {
  if (!/^[A-Za-z0-9]{6,12}$/.test(tourId)) return null;
  return cached(`standings:${tourId}`, 60_000, async () => {
    const text = await get(`https://lichess.org/broadcast/${tourId}/players`, "application/json");
    if (!text) return null;
    const list: any[] = JSON.parse(text);
    if (!Array.isArray(list)) return null;
    const first = (o: unknown) => (o && typeof o === "object" ? (Object.values(o as Record<string, unknown>).find((v) => typeof v === "number") as number | undefined) : undefined);
    return list.slice(0, 400).map((x) => ({
      rank: typeof x.rank === "number" ? x.rank : null,
      name: latin(x.name, "?") ?? "?",
      title: typeof x.title === "string" ? x.title : null,
      fed: typeof x.fed === "string" ? x.fed : null,
      rating: typeof x.rating === "number" ? x.rating : null,
      played: typeof x.played === "number" ? x.played : 0,
      score: typeof x.score === "number" ? x.score : 0,
      performance: first(x.performances) ?? null,
      change: first(x.ratingDiffs) ?? null,
    }));
  });
}

/** The boards of a round as they stand: position, players, clocks and result. */
export async function roundGames(roundId: string): Promise<{ round: Round; games: RoundGame[]; readAt: number } | null> {
  if (!/^[A-Za-z0-9]{6,12}$/.test(roundId)) return null;
  return cached(`round:${roundId}`, 5_000, async () => {
    const text = await get(`https://lichess.org/api/broadcast/-/-/${roundId}`, "application/json");
    if (!text) return null;
    const j = JSON.parse(text);
    const photos: Record<string, any> = j.photos ?? {};
    const picture = (url: unknown) => (typeof url === "string" && url.startsWith("https://image.lichess.org/") ? url : null);
    const player = (p: any): BoardPlayer => {
      const photo = typeof p?.fideId === "number" ? photos[String(p.fideId)] : null;
      return {
        name: latin(p?.name, "?") ?? "?",
        title: p?.title ?? null,
        rating: typeof p?.rating === "number" ? p.rating : null,
        fed: p?.fed ?? null,
        team: latin(p?.team, null),
        clock: typeof p?.clock === "number" ? p.clock : null,
        fideId: typeof p?.fideId === "number" ? p.fideId : null,
        photo: picture(photo?.small),
        photoCredit: typeof photo?.credit === "string" ? photo.credit.slice(0, 80) : null,
      };
    };
    const games: RoundGame[] = (j.games ?? []).map((g: any) => ({
      id: String(g.id),
      fen: String(g.fen ?? ""),
      lastMove: typeof g.lastMove === "string" ? g.lastMove : null,
      status: String(g.status ?? "*"),
      players: [player(g.players?.[0]), player(g.players?.[1])],
      thinkTime: typeof g.thinkTime === "number" ? g.thinkTime : null,
    }));
    return { round: roundOf(j.round ?? { id: roundId }), games, readAt: Date.now() };
  });
}

/**
 * Every round of an event with its games' players and results, for the crosstable, the teams' table
 * and the knockout tree. A finished round is read once and kept for an hour; a round being played or
 * still to come is read again after half a minute. At most sixty rounds, a few at a time.
 */
export async function eventResults(tourId: string): Promise<{ format: string | null; rounds: import("@/lib/watch/tables").ResultRound[] } | null> {
  const t = await tournament(tourId);
  if (!t) return null;
  const rounds = t.rounds.slice(0, 60);
  const out: import("@/lib/watch/tables").ResultRound[] = [];
  for (let i = 0; i < rounds.length; i += 6) {
    const part = await Promise.all(
      rounds.slice(i, i + 6).map((r) =>
        cached(`results:${r.id}:${r.finished ? "done" : "open"}`, r.finished ? 3_600_000 : 30_000, async () => {
          // A round that has not begun has no games worth asking for.
          if (!r.finished && !r.ongoing && (r.startsAt === null || r.startsAt > Date.now())) return { id: r.id, name: r.name, finished: false, ongoing: false, games: [] };
          const g = await roundGames(r.id);
          if (!g) return null;
          const ref = (p: BoardPlayer) => ({ name: p.name, title: p.title, rating: p.rating, fed: p.fed, team: p.team });
          return { id: r.id, name: r.name, finished: r.finished, ongoing: r.ongoing, games: g.games.map((x) => ({ id: x.id, white: ref(x.players[0]), black: ref(x.players[1]), status: x.status })) };
        }),
      ),
    );
    part.forEach((x, k) => out.push(x ?? { id: rounds[i + k].id, name: rounds[i + k].name, finished: rounds[i + k].finished, ongoing: rounds[i + k].ongoing, games: [] }));
  }
  return { format: t.tour.format, rounds: out };
}

export interface FidePlayer {
  id: number;
  name: string;
  title: string | null;
  fed: string | null;
  rating: number | null;
  photo: string | null;
  photoCredit: string | null;
}

/**
 * A player in FIDE's list by the name a game gives ("Carlsen, Magnus"), with their photograph when
 * Lichess has one. Only an exact match of the name is taken: a wrong face is worse than none.
 * The name of a player in a published game is all that is sent.
 */
export async function fidePlayer(name: string): Promise<FidePlayer | null> {
  const wanted = name.trim().replace(/\s+/g, " ");
  if (wanted.length < 4 || wanted.length > 60 || !/^[\p{L} ,.'-]+$/u.test(wanted)) return null;
  const plain = (x: string) => x.toLowerCase().replace(/[^\p{L}]+/gu, " ").trim();
  const found = await cached<{ player: FidePlayer | null }>(`fide:${plain(wanted)}`, 24 * 3600_000, async () => {
    const text = await get(`https://lichess.org/api/fide/player?q=${encodeURIComponent(wanted)}`, "application/json");
    if (!text) return null;
    const list: any[] = JSON.parse(text);
    const hit = list.find((x) => plain(String(x.name ?? "")) === plain(wanted));
    if (!hit) return { player: null };
    const photo = typeof hit.photo?.small === "string" && hit.photo.small.startsWith("https://image.lichess.org/") ? hit.photo.small : null;
    return {
      player: {
        id: Number(hit.id),
        name: String(hit.name),
        title: hit.title ?? null,
        fed: hit.federation ?? null,
        rating: typeof hit.standard === "number" ? hit.standard : null,
        photo,
        photoCredit: photo && typeof hit.photo?.credit === "string" ? hit.photo.credit.slice(0, 80) : null,
      },
    };
  });
  return found?.player ?? null;
}
/* eslint-enable @typescript-eslint/no-explicit-any */

/** The moves of a PGN's main line, with the clock after each when it is written in the comments. */
export function movesOfPgn(body: string): { moves: string[]; clocks: (string | null)[] } {
  const moves: string[] = [];
  const clocks: (string | null)[] = [];
  // Comments are taken out one by one, so the clock in each can be given to the move before it.
  let depth = 0;
  for (const token of body.replace(/\{([^}]*)\}/g, (_, c: string) => ` {${(c.match(/\[%clk\s+([0-9:.]+)\]/)?.[1] ?? "").trim()}} `).split(/\s+/)) {
    if (!token) continue;
    if (token.startsWith("{")) {
      if (depth === 0 && moves.length > 0) clocks[moves.length - 1] = token.slice(1, -1) || null;
      continue;
    }
    // Variations are skipped: a broadcast's game is its main line.
    if (token.startsWith("(")) depth++;
    if (depth > 0) {
      if (token.endsWith(")")) depth--;
      continue;
    }
    if (/^\d+\.+$/.test(token) || /^(\*|1-0|0-1|1\/2-1\/2)$/.test(token) || token.startsWith("$")) continue;
    const san = token.replace(/^\d+\.+/, "").replace(/[!?]+$/, "");
    if (!/^([KQRBN]?[a-h]?[1-8]?x?[a-h][1-8](=[QRBN])?|O-O(-O)?)[+#]?$/.test(san)) continue;
    moves.push(san);
    clocks.push(null);
  }
  return { moves, clocks };
}

/** One game of a round as the broadcast's own PGN text, clocks and all. */
export async function broadcastPgn(roundId: string, gameId: string, fresh = false): Promise<string | null> {
  if (!/^[A-Za-z0-9]{6,12}$/.test(roundId) || !/^[A-Za-z0-9]{6,12}$/.test(gameId)) return null;
  // The boards of a round and its moves are two separate answers, each kept for a few seconds, so the moves can be
  // a move behind the boards. A board that sees it is behind asks afresh: then the copy kept is at most 1.5 seconds old.
  const pgn = await cached(`pgn:${roundId}`, fresh ? 1_500 : 5_000, () => get(`https://lichess.org/api/broadcast/round/${roundId}.pgn`, "application/x-chess-pgn"));
  if (!pgn) return null;
  return pgn.split(/\n\n(?=\[Event )/).find((g) => g.includes(`/${gameId}"]`)) ?? null;
}

/** One game of a round, move by move. */
export async function gameMoves(roundId: string, gameId: string, fresh = false): Promise<GameMoves | null> {
  const game = await broadcastPgn(roundId, gameId, fresh);
  if (!game) return null;
  const header = (name: string) => game.match(new RegExp(`\\[${name} "([^"]*)"\\]`))?.[1] ?? null;
  const body = game.slice(game.lastIndexOf("]\n") + 2);
  return { id: gameId, white: header("White") ?? "White", black: header("Black") ?? "Black", result: header("Result") ?? "*", opening: header("Opening"), ...movesOfPgn(body) };
}

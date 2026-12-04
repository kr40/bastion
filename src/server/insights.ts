import "server-only";
import { and, asc, desc, eq, gte, inArray, isNotNull, ne, sql } from "drizzle-orm";
import { db } from "@/db/client";
import { games, puzzleAttempts, repertoire, reviewLog, settings, srsCards } from "@/db/schema";
import { OPENINGS } from "@/data/openings";
import { LESSON_FOR_KIND, strategyLesson } from "@/data/strategy";
import { detectMotifs } from "@/lib/analysis/motifs";
import { buildReview } from "@/lib/analysis/review";
import type { StoredAnalysis } from "@/lib/analysis/types";
import { gameAccuracy, moveNumberLabel } from "@/lib/chess/analysis";
import { START_FEN } from "@/lib/chess/position";
import { outcomeOf } from "@/lib/games/outcome";
import type { Color } from "@/lib/chess/types";
import {
  type Conversion,
  type GameFact,
  type MistakeKind,
  type OpeningResult,
  type PhaseAccuracy,
  type StyleProfile,
  type StyleTag,
  type TimeTrouble,
  accuracyByPhase,
  baseSeconds,
  clocksFromPgn,
  conversion,
  mistakeTypes,
  openingResults,
  styleProfile,
  timeTrouble,
} from "@/lib/insights/profile";
import type { Opening } from "@/lib/openings/types";
import { type ConnectedAccount, accountGamesWhere, listConnectedAccounts } from "./accounts";
import { openingOfLine } from "./openings/names";
import { getPlayerSetup } from "./onboarding";
import { playerRating } from "./profile";
import { gameTitle } from "./review-data";

/** A finding in plain words, with the number behind it and one thing to do about it. */
export interface Insight {
  id: string;
  title: string;
  reading: string;
  tone: "work" | "good";
  action: { label: string; href: string };
  /** When the reading is "n of your m ...": the two numbers, so the share can be drawn. */
  share?: { part: number; whole: number };
  /** Where it happened, when there's a clear example. */
  example?: { label: string; href: string };
}

export interface Recommendation {
  opening: Pick<Opening, "slug" | "name" | "side" | "category" | "theory" | "style"> & { risk?: string };
  for: "white" | "vs-e4" | "vs-d4";
  reasons: string[];
  score: number;
}

/** Games in an opening before it can be named as the one that costs you points. */
export const WEAK_OPENING_GAMES = 8;

export interface Insights {
  imported: number;
  analysed: number;
  phases: PhaseAccuracy[];
  /** `like`: five puzzles like the latest example ("game:<id>:<ply>"), when the kind has them. */
  mistakes: { kind: MistakeKind; count: number; like: string | null }[];
  openings: (OpeningResult & { href: string; lesson: string | null })[];
  conversion: Conversion;
  time: TimeTrouble;
  style: StyleProfile & { override: StyleTag | null; effective: StyleTag };
  insights: Insight[];
  recommendations: Recommendation[];
}

const family = (name: string | null) => name?.split(":")[0].replace(/\s+/g, " ").trim() || null;
const norm = (s: string) => s.toLowerCase().replace(/[^a-z]/g, "");

/** Which of your games a page looks at (PLAN-4 phase 32): old games inform, recent ones describe you now. */
export type Period = "recent" | "year" | "all";
export const periodOf = (v: unknown): Period => (v === "year" || v === "all" ? v : "recent");

// One game's facts don't change until it's analysed again: kept in memory so a whole history isn't rebuilt on every page.
const factCache = ((globalThis as unknown as { __outpostFacts?: Map<string, GameFact | null> }).__outpostFacts ??= new Map<string, GameFact | null>());

/** Facts for analysed games you played, newest first: the newest `limit`, or a period (the last 100, 12 months, or everything). */
export async function loadFacts(which: number | Period = 300, account?: ConnectedAccount | null): Promise<{ facts: GameFact[]; imported: number }> {
  const acctWhere = accountGamesWhere(account);
  // Games kept without analysis (bullet games from a whole-history import) aren't waiting for anything.
  const [{ n: imported }] = await db
    .select({ n: sql<number>`count(*)` })
    .from(games)
    .where(and(isNotNull(games.playerColor), ne(games.analysisStatus, "skipped"), acctWhere));
  const limit = typeof which === "number" ? which : which === "recent" ? 100 : 20_000;
  const since = which === "year" ? new Date(Date.now() - 365 * 86_400_000) : null;
  // Ids first: batch-fetch only the games not yet in memory instead of N serial queries.
  const ids = await db
    .select({ id: games.id, analysedAt: games.analysedAt })
    .from(games)
    .where(and(eq(games.analysisStatus, "done"), isNotNull(games.playerColor), since ? gte(games.playedAt, since) : undefined, acctWhere))
    .orderBy(desc(games.playedAt))
    .limit(limit);
  const missing: { id: string; key: string }[] = [];
  for (const row of ids) {
    const key = `${row.id}|${row.analysedAt?.getTime() ?? 0}`;
    if (!factCache.has(key)) missing.push({ id: row.id, key });
  }
  const CHUNK = 100;
  for (let i = 0; i < missing.length; i += CHUNK) {
    const slice = missing.slice(i, i + CHUNK);
    const fetched = await db.select().from(games).where(inArray(games.id, slice.map((m) => m.id)));
    const byId = new Map(fetched.map((g) => [g.id, g]));
    for (const m of slice) {
      const g = byId.get(m.id);
      factCache.set(m.key, g ? factOf(g) : null);
    }
  }
  const facts: GameFact[] = [];
  for (const row of ids) {
    const f = factCache.get(`${row.id}|${row.analysedAt?.getTime() ?? 0}`);
    if (f) facts.push(f);
  }
  return { facts, imported };
}

function factOf(g: typeof games.$inferSelect): GameFact | null {
  const analysis = g.analysis as StoredAnalysis | null;
  // An unfinished game has no result, so it can't count for or against you.
  const outcome = outcomeOf(g.result, g.playerColor);
  if (!analysis || !g.playerColor || !outcome) return null;
  const r = buildReview({
    startFen: g.startFen,
    moves: g.moves,
    positions: analysis.positions,
    playerColor: g.playerColor,
    bookPlies: g.bookPlies,
    white: g.white,
    black: g.black,
    result: g.result,
    termination: g.termination,
  });
  const clocks = clocksFromPgn(g.pgn);
  const you = g.playerColor;
  return {
    id: g.id,
    title: gameTitle(g),
    you,
    outcome,
    playedAt: g.playedAt,
    baseSeconds: baseSeconds(g.pgn),
    lostOnTime: /time/i.test(g.termination ?? "") && outcome === "loss",
    // The app's own opening names (lichess-org/chess-openings), so families group the same way for every site.
    family: family(openingOfLine(g.startFen, g.moves)?.name ?? g.openingName),
    plies: r.plies.map((p, i) => ({
      mover: p.mover,
      san: p.san,
      uci: p.uci,
      fenBefore: p.fenBefore,
      fenAfter: p.fenAfter,
      loss: p.loss,
      cls: p.cls,
      book: p.book,
      whiteWin: p.whiteWin,
      clock: clocks.length === g.moves.length ? clocks[i] : undefined,
      motifs:
        p.mover === you && (p.cls === "mistake" || p.cls === "blunder") && analysis.positions[i + 1]
          ? detectMotifs({
              fenBefore: p.fenBefore,
              fenAfter: p.fenAfter,
              playedUci: p.uci,
              mover: p.mover,
              before: analysis.positions[i],
              after: analysis.positions[i + 1],
              plyIndex: i,
            })
          : undefined,
    })),
  };
}

/** Kinds of mistake the puzzle collection has look-alikes for. */
const LIKE_KINDS = new Set<MistakeKind>(["hangs", "fork", "lineTactic", "allowsMate", "backRank", "missedMate", "missedMaterial", "promotion", "kingSafety"]);

const fmtN = (n: number) => n.toLocaleString("en-GB");

const MISTAKE: Record<MistakeKind, { title: string; reading: (n: number, of: number) => string; action: { label: string; href: string } }> = {
  hangs: {
    title: "Pieces left where they can be taken",
    reading: (n, of) => `${fmtN(n)} of your ${fmtN(of)} mistakes left a piece or a pawn that your opponent could simply take.`,
    action: { label: "Practice spotting free pieces", href: "/train/puzzles?theme=hangingPiece" },
  },
  fork: {
    title: "Walking into forks",
    reading: (n, of) => `${fmtN(n)} of your ${fmtN(of)} mistakes let one enemy piece attack two of yours at once.`,
    action: { label: "Practice forks", href: "/train/puzzles?theme=fork" },
  },
  backRank: {
    title: "Back-rank weakness",
    reading: (n, of) => `${fmtN(n)} of your ${fmtN(of)} mistakes allowed a mate on your back rank, with your king boxed in by its own pawns.`,
    action: { label: "Practice back-rank mates", href: "/train/puzzles?theme=backRankMate" },
  },
  allowsMate: {
    title: "Missing mating threats",
    reading: (n, of) => `${fmtN(n)} of your ${fmtN(of)} mistakes allowed your opponent a forced checkmate.`,
    action: { label: "Practice mate-in-two", href: "/train/puzzles?theme=mateIn2" },
  },
  missedMate: {
    title: "Missed checkmates",
    reading: (n) => `${fmtN(n)} times you had a forced checkmate and played something else.`,
    action: { label: "Practice mate-in-one", href: "/train/puzzles?theme=mateIn1" },
  },
  missedMaterial: {
    title: "Material you could have won",
    reading: (n, of) => `${fmtN(n)} of your ${fmtN(of)} mistakes missed a chance to win material: a loose piece or pawn, or a tactic that won one.`,
    action: { label: "Practice taking what's free", href: "/train/puzzles?theme=hangingPiece" },
  },
  material: {
    title: "Losing material in exchanges",
    reading: (n, of) => `${fmtN(n)} of your ${fmtN(of)} mistakes let your opponent win material a few moves later, through a series of captures or threats.`,
    action: { label: "Practice counting captures", href: "/train/puzzles?theme=capturingDefender" },
  },
  lineTactic: {
    title: "Pins, skewers and discovered attacks",
    reading: (n, of) => `${fmtN(n)} of your ${fmtN(of)} mistakes lost material to a piece lined up on yours, or to a piece that stepped out of the way.`,
    action: { label: "Practice pins", href: "/train/puzzles?theme=pin" },
  },
  promotion: {
    title: "Passed pawns",
    reading: (n, of) => `${fmtN(n)} of your ${fmtN(of)} mistakes missed a promotion or let your opponent's pawn through to promote.`,
    action: { label: "Practice promotion", href: "/train/puzzles?theme=promotion" },
  },
  trade: {
    title: "When to trade",
    reading: (n, of) => `${fmtN(n)} of your ${fmtN(of)} mistakes swapped pieces while behind in material, or kept pieces on while ahead.`,
    action: { label: "Practice endgames", href: "/train/puzzles?theme=endgame" },
  },
  kingSafety: {
    title: "Your king's pawn shelter",
    reading: (n, of) => `${fmtN(n)} of your ${fmtN(of)} mistakes moved a pawn in front of your castled king, and the attack came straight in.`,
    action: { label: "Practice defending", href: "/train/puzzles?theme=defensiveMove" },
  },
  habit: {
    title: "Opening habits",
    reading: (n, of) => `${fmtN(n)} of your ${fmtN(of)} mistakes came from habits like moving the queen out early, a knight to the edge, or the same piece twice.`,
    action: { label: "Learn an opening's ideas", href: "/learn" },
  },
  other: {
    title: "Other mistakes",
    reading: (n, of) => `${fmtN(n)} of your ${fmtN(of)} mistakes were positional slips without a single tactic behind them.`,
    action: { label: "Review your mistakes", href: "/train/mistakes" },
  },
};

/**
 * What to do about the weakest phase (PLAN-3 phase 25): the opening review, the strategy lesson for the kind of
 * mistake you make most, or the endgame course.
 */
function phaseAction(phase: "opening" | "middlegame" | "endgame", mistakes: { kind: MistakeKind }[]): { label: string; href: string } {
  if (phase === "opening") return { label: "Review your openings", href: "/train/openings" };
  if (phase === "endgame") return { label: "Start the endgame course", href: "/learn/endgames" };
  const lesson = mistakes.map((m) => strategyLesson(LESSON_FOR_KIND[m.kind] ?? "")).find(Boolean);
  return lesson ? { label: `Take the lesson: ${lesson.title}`, href: `/learn/strategy/${lesson.id}` } : { label: "Sharpen tactics with puzzles", href: "/train/puzzles?mode=mix" };
}

/** Whether a game's opening family and a library opening are the same opening ("Vienna Game" and "Vienna Gambit" are). */
export function sameOpening(family: string, name: string): boolean {
  const f = norm(family);
  const n = norm(name);
  if (f.includes(n) || n.includes(f)) return true;
  const first = (x: string) => norm(x.split(" ")[0]);
  // "Queen's" and "King's" start too many different openings to match on.
  const w = first(family);
  return w.length >= 5 && !["queens", "kings"].includes(w) && w === first(name);
}

/** The library lesson for an opening you play with this colour, if there is one. */
function lessonFor(fam: string, side: Color): Opening | null {
  return OPENINGS.find((o) => o.category !== "trap" && o.side === side && sameOpening(fam, o.name)) ?? null;
}

const ATTACK = /\b(attack\w*|aggress\w*|tactic\w*|sharp\w*|sacrific\w*|gambit|initiative|wild|fierce|dynamic)\b/i;
const SOLID = /\b(solid|classical|structure|safe|calm|quiet|exchange|symmetrical|positional|steady|patient)\b/i;

function openingStyleTag(o: { name: string; style: string; category: string }): StyleTag {
  // Strip negated words ("don't attack", "without sharp theory") before matching style signals.
  const cleanStyle = o.style.replace(/\b(?:don't|do not|never|not|avoid|without)\s+\w+/gi, " ");
  const text = `${o.name} ${cleanStyle}`;
  if (SOLID.test(text)) return "solid";
  if (o.category === "gambit" || ATTACK.test(cleanStyle)) return "attacking";
  return "balanced";
}

/** Scores library openings for this player: style fit, theory load, risk, and what they already play (PLAN.md 6.6). */
export function recommend(style: StyleTag, rating: number, results: OpeningResult[], repertoireSlugs: Set<string>): Recommendation[] {
  const out = rankOpenings(style, rating, results, repertoireSlugs);
  const best = (slot: Recommendation["for"], n: number) => out.filter((r) => r.for === slot).slice(0, n);
  return [...best("white", 2), ...best("vs-e4", 1), ...best("vs-d4", 1)];
}

/** Every library opening scored for this player, best first. `preferLight` adds weight to low-theory openings. */
export function rankOpenings(
  style: StyleTag,
  rating: number,
  results: OpeningResult[],
  repertoireSlugs: Set<string>,
  { preferLight = false }: { preferLight?: boolean } = {},
): Recommendation[] {
  const out: Recommendation[] = [];
  for (const o of OPENINGS) {
    if (o.category === "trap") continue;
    // Black openings are filed strictly by the first move they meet (1.e4 or 1.d4).
    // Responses to flank openings (like From's Gambit vs 1.f4, or anti-1.c4/1.Nf3/1.g3) don't belong under 1.e4 or 1.d4.
    let slot: Recommendation["for"];
    if (o.side === "white") {
      slot = "white";
    } else if (o.category === "vs-d4" || o.tabiya[0] === "d4") {
      slot = "vs-d4";
    } else if (o.category === "vs-e4" || o.tabiya[0] === "e4") {
      slot = "vs-e4";
    } else {
      continue;
    }
    const reasons: string[] = [];
    let score = 0;
    const kind: StyleTag = openingStyleTag(o);
    if (kind === style) {
      score += 3;
      reasons.push(style === "attacking" ? "Fits your attacking style." : style === "solid" ? "Fits your solid, patient style." : "Suits a balanced style.");
    } else if (style === "balanced" || kind === "balanced") score += 1;
    if (o.theory === "Light") {
      score += preferLight ? 3 : 2;
      reasons.push("Little theory to learn.");
    } else if (o.theory === "Medium") score += 1;
    if (o.risk === "Risky" && rating < 1200) score -= 2;
    if (o.risk === "Sound") {
      score += 1;
      reasons.push("Sound even against careful defense.");
    }
    const mine = results.find((r) => r.as === o.side && sameOpening(r.family, o.name));
    if (mine) {
      // Building on what you already play beats starting something new, more so when it works.
      score += mine.score >= 60 ? 3 : 2;
      reasons.push(`You already play it: ${mine.games} games, scoring ${mine.score}%.`);
    }
    if (repertoireSlugs.has(o.slug)) reasons.push("Already in your repertoire.");
    out.push({
      opening: { slug: o.slug, name: o.name, side: o.side, category: o.category, theory: o.theory, style: o.style, risk: o.risk },
      for: slot,
      reasons: reasons.length ? reasons : ["A good all-round choice."],
      score,
    });
  }
  return out.sort((a, b) => b.score - a.score);
}

async function styleOverride(): Promise<StyleTag | null> {
  const row = await db.query.settings.findFirst({ where: eq(settings.key, "styleOverride") });
  return row?.value === "attacking" || row?.value === "solid" || row?.value === "balanced" ? row.value : null;
}

export async function setStyleOverride(tag: StyleTag | null) {
  if (!tag) {
    await db.delete(settings).where(eq(settings.key, "styleOverride"));
    return;
  }
  const row = { key: "styleOverride", value: tag, updatedAt: new Date() };
  await db.insert(settings).values(row).onConflictDoUpdate({ target: settings.key, set: row });
}

let cache: { key: string; value: Insights } | null = null;

/** Insights, recomputed only when a game finishes analysis or the style choice changes. */
const periodCache = new Map<string, Insights>();
const inflightInsights = new Map<string, Promise<Insights>>();

/** Insights over a period of your games; without one, your newest 300 (what Today and the lessons use). */
export async function buildInsights(period?: Period, account?: ConnectedAccount | null): Promise<Insights> {
  const [[stamp], [total], override, setup] = await Promise.all([
    db.select({ n: sql<number>`count(*)`, last: sql<number>`max(${games.analysedAt})` }).from(games).where(eq(games.analysisStatus, "done")),
    db.select({ n: sql<number>`count(*)` }).from(games),
    styleOverride(),
    getPlayerSetup(),
  ]);
  const acctKey = account?.id ?? "all";
  const key = `${stamp.n}|${stamp.last}|${override ?? ""}|${setup?.quizStyle ?? ""}|${setup?.level ?? ""}|${total.n}|${acctKey}`;
  const fullKey = `${period ?? "default"}|${key}`;
  if (period || account) {
    const hit = periodCache.get(fullKey);
    if (hit) return hit;
  } else if (cache?.key === key) {
    return cache.value;
  }
  const running = inflightInsights.get(fullKey);
  if (running) return running;
  const job = computeInsights(period, account)
    .then((value) => {
      if (period || account) {
        if (periodCache.size >= 8) {
          const oldest = periodCache.keys().next().value;
          if (oldest) periodCache.delete(oldest);
        }
        periodCache.set(fullKey, value);
      } else {
        cache = { key, value };
      }
      return value;
    })
    .finally(() => {
      if (inflightInsights.get(fullKey) === job) inflightInsights.delete(fullKey);
    });
  inflightInsights.set(fullKey, job);
  return job;
}

async function computeInsights(period?: Period, account?: ConnectedAccount | null): Promise<Insights> {
  const { facts, imported } = await loadFacts(period ?? 300, account);
  const phases = accuracyByPhase(facts);
  const mistakes = mistakeTypes(facts);
  const opening = openingResults(facts);
  const conv = conversion(facts);
  const time = timeTrouble(facts);
  const style = styleProfile(facts);
  const override = await styleOverride();
  // Until there are enough games, the onboarding quiz stands in for the measured style.
  const quiz = (await getPlayerSetup())?.quizStyle ?? null;
  const effective = override ?? (style.enough || !quiz ? style.tag : quiz);
  const totalMistakes = mistakes.reduce((n, m) => n + m.count, 0);

  const openings = opening.map((r) => {
    const lesson = lessonFor(r.family, r.as);
    const g = facts.find((f) => f.id === r.gameId)!;
    const at = g.plies[Math.min(g.plies.length, 8) - 1]?.fenAfter ?? START_FEN;
    return { ...r, lesson: lesson?.slug ?? null, href: lesson ? `/learn/${lesson.slug}` : `/learn/prep/board?side=${r.as}&fen=${encodeURIComponent(at)}` };
  });

  const insights: Insight[] = [];
  // 1. The commonest kinds of mistake.
  for (const m of mistakes.slice(0, 2)) {
    if (m.count < 3 || m.kind === "other") continue;
    const t = MISTAKE[m.kind];
    insights.push({
      id: `mistake-${m.kind}`,
      title: t.title,
      reading: t.reading(m.count, totalMistakes),
      share: { part: m.count, whole: totalMistakes },
      tone: "work",
      action: t.action,
      example: m.example
        ? { label: `${moveNumberLabel(m.example.ply)}${m.example.san} in "${m.example.title}"`, href: `/games/${m.example.gameId}?ply=${m.example.ply}` }
        : undefined,
    });
  }
  // 2. The weakest phase, when it clearly lags.
  const measured = phases.filter((p) => p.moves >= 30);
  if (measured.length >= 2) {
    const worst = [...measured].sort((a, b) => b.mistakesPer100 - a.mistakesPer100)[0];
    const best = [...measured].sort((a, b) => a.mistakesPer100 - b.mistakesPer100)[0];
    if (worst.mistakesPer100 - best.mistakesPer100 >= 2) {
      const every = (p: typeof worst) => (p.mistakesPer100 > 0 ? Math.round(100 / p.mistakesPer100) : null);
      insights.push({
        id: `phase-${worst.phase}`,
        title: `Your ${worst.phase === "middlegame" ? "middlegames" : `${worst.phase}s`} need the most work`,
        reading: `In close positions you make a mistake about every ${every(worst)} moves in the ${worst.phase}, against ${every(best) ? `every ${every(best)}` : "almost never"} in the ${best.phase}.`,
        tone: "work",
        action: phaseAction(worst.phase, mistakes),
      });
    }
  }
  // 3. The opening that costs the most.
  // Rank by a score pulled toward 50% for small samples, so a few games can't outrank many.
  const steady = (o: { score: number; games: number }) => (o.score * o.games + 50 * 2) / (o.games + 2);
  // An opening is named only with enough games to mean something (8), and only when you come out of it
  // worse: at 47% or better after the opening, the points were lost later, and that is not the opening's fault.
  const weakOpening = openings
    .filter((o) => o.games >= WEAK_OPENING_GAMES && (o.afterOpening === null || o.afterOpening < 47))
    .sort((a, b) => steady(a) - steady(b))[0];
  if (weakOpening && weakOpening.score < 45) {
    insights.push({
      id: `opening-${weakOpening.as}-${norm(weakOpening.family)}`,
      title: `The ${weakOpening.family} as ${weakOpening.as === "white" ? "White" : "Black"}`,
      reading: `You score ${weakOpening.score}% in ${weakOpening.games} games${weakOpening.afterOpening !== null ? `, and come out of the opening with ${weakOpening.afterOpening}% winning chances on average` : ""}.`,
      tone: "work",
      action: { label: weakOpening.lesson ? "Take the lesson" : "Prepare it on the prep board", href: weakOpening.href },
    });
  }
  // 4. Winning positions that slipped away.
  if (conv.winning >= 3 && conv.converted / conv.winning < 0.7) {
    insights.push({
      id: "conversion",
      title: "Winning positions that slip away",
      reading: `You were clearly winning in ${conv.winning} games but won only ${conv.converted} of them.`,
      tone: "work",
      action: { label: "Play out your winning positions", href: "/train/sparring" },
    });
  }
  // 5. The clock.
  if ((time.blunders >= 4 && time.blundersShortOfTime / time.blunders >= 0.3) || time.lostOnTime >= 3) {
    insights.push({
      id: "time",
      title: "The clock costs you points",
      reading:
        time.lostOnTime >= 3
          ? `You lost ${time.lostOnTime} games on time${time.blunders ? `, and ${time.blundersShortOfTime} of your ${time.blunders} blunders came with little time left` : ""}.`
          : `${time.blundersShortOfTime} of your ${time.blunders} blunders came with under a tenth of your time left.`,
      tone: "work",
      action: { label: "Speed up with 3-minute puzzles", href: "/train/puzzles?mode=timed&min=3" },
    });
  }
  // 6. Something that goes well.
  if (conv.losing >= 3 && conv.saved / conv.losing >= 0.3) {
    insights.push({
      id: "resilience",
      title: "You don't give up",
      reading: `You saved ${conv.saved} of the ${conv.losing} games where you were clearly losing.`,
      tone: "good",
      action: { label: "Keep it up with today's training", href: "/" },
    });
  }
  const strong = openings.filter((o) => o.games >= 3).sort((a, b) => steady(b) - steady(a))[0];
  if (strong && strong.score >= 60) {
    insights.push({
      id: `strong-${norm(strong.family)}`,
      title: `Your ${strong.family} works`,
      reading: `You score ${strong.score}% with it in ${strong.games} games as ${strong.as === "white" ? "White" : "Black"}.`,
      tone: "good",
      action: { label: strong.lesson ? "Deepen it in the lesson" : "Deepen it on the prep board", href: strong.href },
    });
  }

  const rating = await playerRating(account);
  const rep = await db.selectDistinct({ source: repertoire.source }).from(repertoire);
  const slugs = new Set(rep.map((r) => r.source.split("/")[0]));

  return {
    imported,
    analysed: facts.length,
    phases,
    mistakes: mistakes.map(({ kind, count, example }) => ({ kind, count, like: example && LIKE_KINDS.has(kind) ? `game:${example.gameId}:${example.ply}` : null })),
    openings,
    conversion: conv,
    time,
    style: { ...style, override, effective },
    insights,
    recommendations: recommend(effective, rating, opening, slugs),
  };
}

// ---------- Progress ----------

export interface Progress {
  rating: { speed: string; points: { date: string; rating: number }[] } | null;
  /** Username whose rating curve is charted when multiple accounts are connected. */
  ratingAccount?: string | null;
  /** Every time control with 20 games or more: one point a week, with the peak and where it stands. */
  /** `skipped`: the account's first games, played from the site's starting rating, are in neither the best nor the chart. */
  ratings: { speed: string; games: number; now: number; peak: number; peakDate: string; skipped: number; points: { date: string; rating: number }[] }[];
  accuracy: { week: string; accuracy: number; games: number }[];
  puzzles: { date: string; rating: number }[];
  training: { reviews: number; cardsKnown: number; puzzlesSolved: number; puzzlesTried: number };
}

const isoDay = (d: Date) => d.toISOString().slice(0, 10);
function weekStart(d: Date): string {
  const x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  x.setUTCDate(x.getUTCDate() - ((x.getUTCDay() + 6) % 7));
  return isoDay(x);
}

export async function buildProgress(facts?: GameFact[], account?: ConnectedAccount | null): Promise<Progress> {
  // Rating curves only make sense for a single account: mixing two accounts' Elo histories creates
  // artificial spikes and lets a brand-new alt's provisional games hijack peak ratings. When viewing
  // "All accounts" with multiple connected accounts, chart the Primary account's rating history.
  let ratingTarget: ConnectedAccount | null = account ?? null;
  if (!ratingTarget) {
    const connected = await listConnectedAccounts().catch(() => []);
    if (connected.length > 1) {
      ratingTarget = connected.find((a) => a.role === "primary") ?? connected[0];
    }
  }
  const rows = await db
    .select({ you: games.playerColor, w: games.whiteRating, b: games.blackRating, tc: games.timeControl, at: games.playedAt })
    .from(games)
    .where(and(isNotNull(games.playerColor), ne(games.source, "practice"), accountGamesWhere(ratingTarget)))
    .orderBy(asc(games.playedAt));
  const rated = rows
    .map((r) => ({ speed: r.tc?.split(" ")[0] ?? null, rating: r.you === "white" ? r.w : r.b, at: r.at }))
    .filter((r): r is { speed: string; rating: number; at: Date } => !!r.speed && !!r.rating && !!r.at);
  const counts = new Map<string, number>();
  for (const r of rated) counts.set(r.speed, (counts.get(r.speed) ?? 0) + 1);
  const speed = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];

  const f = facts ?? (await loadFacts(300, account)).facts;
  const weeks = new Map<string, number[]>();
  for (const g of f) {
    if (!g.playedAt) continue;
    const w = weekStart(g.playedAt);
    const list = weeks.get(w) ?? [];
    list.push(gameAccuracy(g.plies.map((p) => ({ loss: p.loss, mover: p.mover })), g.you));
    weeks.set(w, list);
  }

  const attempts = await db.select({ at: puzzleAttempts.at, rating: puzzleAttempts.ratingAfter, solved: puzzleAttempts.solved }).from(puzzleAttempts).orderBy(asc(puzzleAttempts.at));
  const [{ n: reviews }] = await db.select({ n: sql<number>`count(*)` }).from(reviewLog);
  const cards = await db.select({ state: srsCards.state }).from(srsCards);

  // One point a week (the last rating that week): a whole history is thousands of games.
  const weekly = (list: typeof rated) => {
    const byWeek = new Map<string, { date: string; rating: number }>();
    for (const r of list) byWeek.set(weekStart(r.at), { date: r.at.toISOString(), rating: r.rating });
    return [...byWeek.values()];
  };
  const ratings = [...counts.entries()]
    .filter(([, n]) => n >= 20)
    .sort((a, b) => b[1] - a[1])
    .map(([sp, n]) => {
      const list = rated.filter((r) => r.speed === sp);
      // A new account starts at a provisional rating (1200 on Chess.com) and falls to its level: the first 30 games aren't a peak.
      const settled = list.length > 60 ? list.slice(30) : list;
      const peak = settled.reduce((b, r) => (r.rating > b.rating ? r : b), settled[0]);
      // The chart is drawn from the same games as the best, and the best is one of its points: before, the
      // chart began with the starting rating (over 1000) under a headline that said the best was lower.
      const points = weekly(settled);
      const peakPoint = { date: peak.at.toISOString(), rating: peak.rating };
      if (!points.some((x) => x.rating === peak.rating)) {
        const i = points.findIndex((x) => x.date > peakPoint.date);
        points.splice(i < 0 ? points.length : i, 0, peakPoint);
      }
      return { speed: sp, games: n, now: list.at(-1)!.rating, peak: peak.rating, peakDate: peak.at.toISOString(), skipped: list.length - settled.length, points };
    });
  return {
    ratingAccount: ratingTarget?.username ?? null,
    ratings,
    rating: speed ? { speed, points: rated.filter((r) => r.speed === speed).length > 400 ? weekly(rated.filter((r) => r.speed === speed)) : rated.filter((r) => r.speed === speed).map((r) => ({ date: r.at.toISOString(), rating: r.rating })) } : null,
    accuracy: [...weeks.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .slice(-12)
      .map(([week, list]) => ({ week, accuracy: Math.round(list.reduce((a, b) => a + b, 0) / list.length), games: list.length })),
    puzzles: attempts.map((a) => ({ date: a.at.toISOString(), rating: a.rating })),
    training: {
      reviews,
      // "Known": the scheduler expects you to remember it for three weeks or more.
      cardsKnown: cards.filter((c) => Number(c.state.stability ?? 0) >= 21).length,
      puzzlesSolved: attempts.filter((a) => a.solved).length,
      puzzlesTried: attempts.length,
    },
  };
}


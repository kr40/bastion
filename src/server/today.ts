import "server-only";
import { and, desc, eq, gte, isNotNull, notInArray, sql } from "drizzle-orm";
import { db } from "@/db/client";
import { games, lessonProgress, puzzleAttempts, reviewLog, settings, srsCards } from "@/db/schema";
import { BASICS_ITEMS, basicsItem, basicsSectionOf } from "@/data/basics";
import { openingBySlug } from "@/data/openings";
import { moveNumberLabel } from "@/lib/chess/analysis";
import { START_FEN, uciSquares } from "@/lib/chess/position";
import { themeLabel } from "@/lib/training/takeaway";
import { buildInsights } from "./insights";
import { NON_OPENING_SLUGS, continueLearning, getProgress } from "./lessons";
import { MIX_THEMES, puzzleStats } from "./puzzles";
import { deckCounts, firstDueCard, localDay, streakFromDays, trainingDays } from "./training";
import { courseItem, courseItems } from "@/data/endgames";
import { strategyLesson } from "@/data/strategy";
import { tacticTitle } from "@/data/tactics";
import { guessGames, sparringPositions } from "@/db/schema";
import { buildPath, weekOnPath } from "./path";
import { fromYourGames } from "./sparring";

export interface TodayStep {
  kind: "review" | "mistake" | "puzzles" | "lesson" | "play" | "basics" | "spar";
  title: string;
  /** The whole sentence: read out by a screen reader and shown when you hover, not printed on the row. */
  detail: string;
  /** What is left, as numbers to draw: done so far today, of how many. */
  progress?: { done: number; total: number };
  /** The name of the thing the step opens ("Chapter 3, Open files"), when the title doesn't already say it. */
  what?: string;
  minutes: number;
  href: string;
  done: boolean;
}

export interface Today {
  /** Minutes you want to train today; the queue is sized to it. */
  budget: Budget;
  steps: TodayStep[];
  minutes: number;
  preview: { fen: string; lastMove?: [string, string]; caption: string; orientation: "white" | "black" };
  /** The step to start with: the first one not done yet, or null when all four are. */
  next: TodayStep | null;
  week: { day: string; done: boolean; today: boolean }[];
  streak: number;
  weekly: { reviews: number; puzzlesSolved: number; puzzlesTried: number; games: number; ratingChange: number | null; lessons: number; testsPassed: string[] };
  /** Where you are on the road to 2000 (PLAN-4 phase 33). */
  path: { level: number; from: number; to: number; title: string; checklist: number; tests: string; testsPassed: number; testsTotal: number; rating: number | null; next: { label: string; href: string } | null };
}

/** The puzzle theme behind each kind of mistake. */
const THEME_FOR = { hangs: "hangingPiece", fork: "fork", backRank: "backRankMate", allowsMate: "mateIn2", missedMate: "mateIn1", missedMaterial: "hangingPiece" } as const;

export const BUDGETS = [15, 30, 45] as const;
export type Budget = (typeof BUDGETS)[number];

/** How much of each step fits the time: mistakes to fix, puzzles to solve, review cap, and whether a practice game and a basics exercise join. */
const SIZE: Record<Budget, { mistakes: number; puzzles: number; practice: boolean; basics: boolean; reviewCap: number }> = {
  15: { mistakes: 1, puzzles: 5, practice: false, basics: false, reviewCap: 3 },
  30: { mistakes: 2, puzzles: 8, practice: false, basics: false, reviewCap: 4 },
  45: { mistakes: 3, puzzles: 10, practice: true, basics: true, reviewCap: 4 },
};

export async function getBudget(): Promise<Budget> {
  const row = await db.query.settings.findFirst({ where: eq(settings.key, "todayBudget") });
  const v = Number(row?.value);
  return (BUDGETS as readonly number[]).includes(v) ? (v as Budget) : 15;
}

export async function setBudget(minutes: number) {
  if (!(BUDGETS as readonly number[]).includes(minutes)) throw new Error("Choose 15, 30 or 45 minutes.");
  const row = { key: "todayBudget", value: minutes, updatedAt: new Date() };
  await db.insert(settings).values(row).onConflictDoUpdate({ target: settings.key, set: row });
}

const startOfToday = () => {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
};

/**
 * Today's session (PLAN.md 6.6, rebuilt from the level path in PLAN-3 phase
 * 31), sized to your time budget, always in this order: cards from your new
 * games, due opening reviews, puzzles on the weakest theme, one lesson step
 * from your level, then one sparring position or master game.
 */
export async function buildToday(): Promise<Today> {
  const today = startOfToday();
  const budget = await getBudget();
  const size = SIZE[budget];
  const [firstOpening, firstMistake] = await Promise.all([firstDueCard("opening"), firstDueCard("mistake")]);
  const [openings, mistakes, insights, puzzles, cont, days, progress, path] = await Promise.all([
    deckCounts("opening"),
    deckCounts("mistake"),
    buildInsights(),
    puzzleStats(),
    continueLearning(),
    trainingDays(),
    getProgress(),
    buildPath(),
  ]);
  const streak = streakFromDays(days);
  const openingCards = firstOpening ? [firstOpening] : [];
  const mistakeCards = firstMistake ? [firstMistake] : [];
  const [mistakeToday] = await db
    .select({ n: sql<number>`count(*)` })
    .from(reviewLog)
    .innerJoin(srsCards, eq(srsCards.id, reviewLog.cardId))
    .where(and(eq(srsCards.deck, "mistake"), gte(reviewLog.reviewedAt, today)));
  const [lessonToday] = await db
    .select({ n: sql<number>`count(*)` })
    .from(lessonProgress)
    .where(and(gte(lessonProgress.completedAt, today), notInArray(lessonProgress.slug, NON_OPENING_SLUGS)));

  const steps: TodayStep[] = [];
  const rec = insights.recommendations[0];

  // 1. Opening reviews.
  const dueOpenings = openings.due + openings.newAvailable;
  if (openings.total === 0) {
    steps.push({
      kind: "review",
      title: rec ? `Add the ${rec.opening.name} to your repertoire` : "Choose your first opening",
      detail: rec ? `${rec.reasons[0]} Its moves then come back here for review.` : "Pick one from the library to start reviewing its moves.",
      minutes: 2,
      href: rec ? `/learn/${rec.opening.slug}` : "/learn",
      done: false,
    });
  } else {
    // Once today's moves are gone through, quick re-checks of the ones you missed don't reopen the step.
    const caughtUp = dueOpenings === 0 || (openings.reviewedToday > 0 && openings.newAvailable === 0 && openings.dueUntouchedToday === 0);
    steps.push({
      kind: "review",
      title: "Opening review",
      detail: caughtUp
        ? dueOpenings
          ? `Done. ${dueOpenings === 1 ? "A move you missed is" : `${dueOpenings} moves you missed are`} ready for one more look.`
          : "All caught up for today"
        : `${dueOpenings} ${dueOpenings === 1 ? "move" : "moves"} to go over${openingCards[0]?.opening ? `, starting with the ${openingCards[0].opening.split(":")[0]}` : ""}`,
      progress: { done: openings.reviewedToday, total: openings.reviewedToday + (caughtUp ? 0 : dueOpenings) },
      minutes: Math.min(size.reviewCap, Math.max(1, Math.ceil(dueOpenings * 0.4))),
      href: "/train/openings",
      done: caughtUp,
    });
  }

  // 2. Mistakes from recent games, as many as the time allows. Without any reviewed games there's nothing to fix, and a
  // step you can't finish would keep the session open for ever, so it waits until there is.
  const m = mistakeCards[0];
  if (mistakes.total > 0) {
    steps.push({
      kind: "mistake",
      title: size.mistakes === 1 ? "Fix a mistake" : `Fix ${size.mistakes} mistakes`,
      detail:
        mistakeToday.n >= size.mistakes
          ? "Done for today"
          : mistakeToday.n > 0
            ? `${mistakeToday.n} of ${size.mistakes} done`
            : m?.note
              ? `${m.line ? `Move ${moveNumberLabel(m.line.length).replace(/[.…]$/, "")}` : "A position"} from "${m.note.gameTitle}"`
              : "Nothing due today",
      progress: { done: Math.min(mistakeToday.n, size.mistakes), total: size.mistakes },
      minutes: 2 * size.mistakes,
      href: "/train/mistakes",
      done: mistakeToday.n >= size.mistakes || mistakes.due + mistakes.newAvailable === 0,
    });
  }

  // 3. Puzzles on the weakest theme: from your games' mistakes first, then puzzle ratings.
  const kind = insights.mistakes.find((x) => x.kind in THEME_FOR && x.count >= 3)?.kind as keyof typeof THEME_FOR | undefined;
  const theme = kind ? THEME_FOR[kind] : puzzles.themes.find((t) => t.games >= 3 && MIX_THEMES.includes(t.key))?.key;
  // No puzzle collection yet (it's a separate download): practise the basics instead.
  if (puzzles.available === 0) {
    const doneBasics = new Set(progress["basics"] ?? []);
    const [doneToday] = await db
      .select({ chapter: lessonProgress.chapter })
      .from(lessonProgress)
      .where(and(gte(lessonProgress.completedAt, today), eq(lessonProgress.slug, "basics")))
      .orderBy(desc(lessonProgress.completedAt))
      .limit(1);
    // Once one is done, the step keeps naming that one rather than jumping to the next.
    const item =
      (doneToday && BASICS_ITEMS.find((i) => i.id === doneToday.chapter)) || BASICS_ITEMS.find((i) => !doneBasics.has(i.id)) || BASICS_ITEMS[0];
    steps.push({
      kind: "puzzles",
      title: `Basics: ${item.title.toLowerCase()}`,
      detail: doneToday ? "Done for today" : (basicsSectionOf(item.id)?.title ?? "A short exercise"),
      minutes: 3,
      href: `/train/basics/${item.id}`,
      done: !!doneToday,
    });
  } else steps.push({
    kind: "puzzles",
    title: theme ? `Puzzles: ${themeLabel(theme).toLowerCase()}` : "Puzzles",
    detail:
      puzzles.today.played >= size.puzzles
        ? `${puzzles.today.solved} of ${puzzles.today.played} solved today`
        : `${size.puzzles - puzzles.today.played} to go. ${kind ? "The kind of mistake you make most in your games" : theme ? "Your lowest-rated pattern" : "A mix near your rating"}`,
    progress: { done: Math.min(puzzles.today.played, size.puzzles), total: size.puzzles },
    minutes: size.puzzles,
    href: theme ? `/train/puzzles?theme=${theme}` : "/train/puzzles?mode=mix",
    done: puzzles.today.played >= size.puzzles,
  });

  // 4. One lesson step: the next lesson your level asks for, or the next opening chapter.
  const opening = cont?.opening ?? (rec ? openingBySlug(rec.opening.slug) : null) ?? openingBySlug("italian-game")!;
  const chapter = cont?.next ?? opening.chapters[0];
  const index = opening.chapters.indexOf(chapter);
  const pathLesson = nextPathLesson(path.levels[path.current].items.map((i) => i.item), progress);
  if (pathLesson) {
    const [doneToday] = await db
      .select({ n: sql<number>`count(*)` })
      .from(lessonProgress)
      .where(and(gte(lessonProgress.completedAt, today), eq(lessonProgress.slug, pathLesson.slug)));
    steps.push({
      kind: "lesson",
      title: `Your milestone: ${pathLesson.title}`,
      detail: doneToday.n > 0 ? "Done for today" : pathLesson.detail,
      what: pathLesson.detail,
      minutes: 5,
      href: pathLesson.href,
      done: doneToday.n > 0,
    });
  } else
    steps.push({
      kind: "lesson",
      title: `${cont ? "Continue" : "New"}: ${opening.name}`,
      detail: lessonToday.n > 0 ? "Done for today" : `Chapter ${index + 1}, ${chapter.title}`,
      what: `Chapter ${index + 1}, ${chapter.title}`,
      minutes: 4,
      href: `/learn/${opening.slug}/${chapter.id}`,
      done: lessonToday.n > 0,
    });

  // 5. One sparring position or master game, alternating by day, when there's time.
  if (budget >= 30) {
    const [[sparToday], [guessToday]] = await Promise.all([
      db.select({ n: sql<number>`count(*)` }).from(sparringPositions).where(gte(sparringPositions.lastPlayedAt, today)),
      db.select({ n: sql<number>`count(*)` }).from(guessGames).where(gte(guessGames.updatedAt, today)),
    ]);
    const masterDay = today.getDate() % 2 === 1;
    if (masterDay) {
      steps.push({
        kind: "spar",
        title: "A master game: guess the moves",
        detail: guessToday.n > 0 ? "Done for today" : "A strong player beating a club player in an opening you play",
        minutes: 8,
        href: "/games/masters",
        done: guessToday.n > 0,
      });
    } else {
      const { winIt, saveIt } = await fromYourGames().catch(() => ({ winIt: [], saveIt: [] }));
      const pick = [...winIt, ...saveIt].find((x) => !x.successes) ?? null;
      const q = pick ? new URLSearchParams({ fen: pick.fen, side: pick.side, spar: pick.source, goal: pick.goal, title: pick.title }) : null;
      steps.push({
        kind: "spar",
        title: pick ? `Play it out: ${pick.goal === "win" ? "win" : "hold"} a position from your games` : "Play it out",
        detail: sparToday.n > 0 ? "Done for today" : pick ? pick.title : "A position from your games or the endgame course",
        what: pick?.title,
        minutes: 8,
        href: q ? `/train/practice?${q}` : "/train/sparring",
        done: sparToday.n > 0,
      });
    }
  }

  // 6. With the most time: a practice game, then a basics exercise.
  if (size.practice && budget >= 45) {
    const [played] = await db
      .select({ n: sql<number>`count(*)` })
      .from(games)
      .where(and(eq(games.source, "practice"), gte(games.importedAt, today)));
    steps.push({
      kind: "play",
      title: "Practice game",
      detail: played.n > 0 ? "Done for today" : "Play your openings out against the bot; the game is reviewed afterwards",
      minutes: 8,
      href: "/train/practice",
      done: played.n > 0,
    });
  }
  if (size.basics && puzzles.available > 0) {
    const doneBasics = new Set(progress["basics"] ?? []);
    const [doneToday] = await db
      .select({ chapter: lessonProgress.chapter })
      .from(lessonProgress)
      .where(and(gte(lessonProgress.completedAt, today), eq(lessonProgress.slug, "basics")))
      .orderBy(desc(lessonProgress.completedAt))
      .limit(1);
    const item = (doneToday && BASICS_ITEMS.find((i) => i.id === doneToday.chapter)) || BASICS_ITEMS.find((i) => !doneBasics.has(i.id)) || BASICS_ITEMS[0];
    steps.push({
      kind: "basics",
      title: `Basics: ${item.title.toLowerCase()}`,
      detail: doneToday ? "Done for today" : (basicsSectionOf(item.id)?.title ?? "A short exercise"),
      minutes: 4,
      href: `/train/basics/${item.id}`,
      done: !!doneToday,
    });
  }

  // New-game cards first (PLAN-3 phase 31): the mistake step leads when it has anything to do.
  const ORDER: TodayStep["kind"][] = ["mistake", "review", "puzzles", "lesson", "spar", "play", "basics"];
  steps.sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind));
  const next = steps.find((s) => !s.done) ?? null;

  // Lightweight preview payload (avoids unnecessary SAN replay on every Today load).
  const firstCard = next?.kind === "review" ? openingCards[0] : next?.kind === "mistake" ? m : null;
  const preview: Today["preview"] = firstCard
    ? {
        fen: firstCard.fen,
        lastMove: firstCard.lastMove ? uciSquares(firstCard.lastMove) : undefined,
        orientation: firstCard.side,
        caption: `First up: you're ${firstCard.side === "white" ? "White" : "Black"}${firstCard.opening ? ` in the ${firstCard.opening.split(":")[0]}` : ""}. What do you play here?`,
      }
    : {
        fen: START_FEN,
        orientation: opening.side,
        caption: next ? `${opening.name}: where today's lesson starts.` : `All done for today. ${opening.name} is next time.`,
      };

  // This week, Monday to Sunday.
  const monday = new Date(today);
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  const week = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(monday);
    d.setDate(d.getDate() + i);
    return { day: d.toLocaleDateString("en-GB", { weekday: "short" }), done: days.has(localDay(d)), today: localDay(d) === localDay(today) };
  });

  const weekAgo = new Date(Date.now() - 7 * 86_400_000);
  const onPath = await weekOnPath();
  const [[reviews], [puzzleWeek], recentGames] = await Promise.all([
    db.select({ n: sql<number>`count(*)` }).from(reviewLog).where(gte(reviewLog.reviewedAt, weekAgo)),
    db
      .select({ n: sql<number>`count(*)`, solved: sql<number>`coalesce(sum(${puzzleAttempts.solved}), 0)` })
      .from(puzzleAttempts)
      .where(gte(puzzleAttempts.at, weekAgo)),
    db
      .select({ you: games.playerColor, w: games.whiteRating, b: games.blackRating, tc: games.timeControl, at: games.playedAt })
      .from(games)
      .where(and(isNotNull(games.playerColor), gte(games.playedAt, weekAgo)))
      .orderBy(games.playedAt),
  ]);
  // Rating change over the week, in your most-played speed.
  const speedOf = (tc: string | null) => tc?.split(" ")[0] ?? "";
  const counts = new Map<string, number>();
  for (const g of recentGames) counts.set(speedOf(g.tc), (counts.get(speedOf(g.tc)) ?? 0) + 1);
  const speed = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  const rated = recentGames.filter((g) => speedOf(g.tc) === speed).map((g) => (g.you === "white" ? g.w : g.b)).filter((r): r is number => !!r);

  return {
    budget,
    steps,
    minutes: steps.filter((s) => !s.done).reduce((n, s) => n + s.minutes, 0),
    preview,
    next,
    week,
    streak,
    weekly: {
      reviews: reviews.n,
      puzzlesSolved: Number(puzzleWeek.solved),
      puzzlesTried: puzzleWeek.n,
      games: recentGames.length,
      ratingChange: rated.length >= 2 ? rated.at(-1)! - rated[0] : null,
      lessons: onPath.lessons,
      testsPassed: onPath.testsPassed,
    },
    path: {
      level: path.current + 1,
      from: path.levels[path.current].level.from,
      to: path.levels[path.current].level.to,
      title: path.levels[path.current].level.title,
      checklist: path.levels[path.current].checklist,
      tests: `${path.levels[path.current].tests.filter((x) => x.passed).length} of ${path.levels[path.current].tests.length}`,
      testsPassed: path.levels[path.current].tests.filter((x) => x.passed).length,
      testsTotal: path.levels[path.current].tests.length,
      rating: path.rating.now,
      next: path.next,
    },
  };
}

/** The first lesson on the level's checklist not done yet: a basics exercise, a middlegame lesson or an endgame exercise. Null when the next lesson-like item is opening chapters. */
function nextPathLesson(items: import("@/data/path").PathItem[], progress: Record<string, string[]>): { slug: string; title: string; detail: string; href: string } | null {
  for (const item of items) {
    if (item.kind === "openingChapters") {
      const done = Object.entries(progress).filter(([s]) => !NON_OPENING_SLUGS.includes(s)).reduce((n, [, ids]) => n + ids.length, 0);
      if (done < item.count) return null;
      continue;
    }
    if (item.kind === "lessons") {
      const have = new Set(progress[item.slug] ?? []);
      const id = item.ids.find((x) => !have.has(x));
      if (!id) continue;
      if (item.slug === "basics") {
        const b = basicsItem(id);
        if (b) return { slug: "basics", title: b.title, detail: item.label, href: `/train/basics/${id}` };
      } else if (item.slug === "strategy") {
        const s = strategyLesson(id);
        if (s) return { slug: "strategy", title: s.title, detail: item.label, href: `/learn/strategy/${id}` };
      } else if (item.slug === "tactics") {
        return { slug: "tactics", title: `Tactic lesson: ${tacticTitle(id).toLowerCase()}`, detail: item.label, href: `/train/tactics/${id}` };
      } else {
        const e = courseItem(id);
        if (e) return { slug: "endgames", title: e.item.title, detail: item.label, href: `/learn/endgames/${id}` };
      }
    }
    if (item.kind === "endgameCount") {
      const have = new Set(progress["endgames"] ?? []);
      if (have.size >= item.count) continue;
      const e = courseItems().find((x) => !have.has(x.item.id));
      if (e) return { slug: "endgames", title: e.item.title, detail: item.label, href: `/learn/endgames/${e.item.id}` };
    }
  }
  return null;
}

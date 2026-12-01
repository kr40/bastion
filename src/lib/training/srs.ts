import { DefaultScheduler, Rating } from "ts-fsrs";

/**
 * Spaced repetition for drill cards (PLAN.md 6.3), on FSRS through ts-fsrs.
 * Card state is kept as plain JSON in the database; the Date fields are
 * revived here before the scheduler sees them.
 */

export { Rating };
/** 1 Again, 2 Hard, 3 Good, 4 Easy. */
export type Grade = 1 | 2 | 3 | 4;

/** New cards introduced per day, unless changed in settings. */
export const NEW_PER_DAY = 10;

type Scheduler = Awaited<ReturnType<typeof DefaultScheduler>>;
let scheduler: Promise<Scheduler> | null = null;

function getScheduler(): Promise<Scheduler> {
  scheduler ??= DefaultScheduler({
    desiredRetention: 0.9,
    enableShortTerm: true,
    // A miss comes back in the same sitting, so it's fixed while it's fresh.
    learningSteps: ["1m", "10m"],
    relearningSteps: ["10m"],
    allowModelOverride: false,
    enableFuzz: false,
    maximumInterval: 365,
  });
  return scheduler;
}

export type CardState = Record<string, unknown>;

const DATE_FIELDS = ["dueAt", "lastReviewAt"] as const;

function revive(state: CardState): CardState {
  const out: CardState = { ...state };
  for (const f of DATE_FIELDS) {
    const v = out[f];
    if (typeof v === "string" || typeof v === "number") out[f] = new Date(v);
  }
  return out;
}

function toJson(card: object): CardState {
  return JSON.parse(JSON.stringify(card)) as CardState;
}

/** A fresh card, due now. */
export async function newCardState(now = new Date()): Promise<{ state: CardState; due: Date }> {
  const s = await getScheduler();
  const card = s.newCard({ now });
  return { state: toJson(card), due: card.dueAt };
}

/** Applies one review. Returns the new state and when the card is next due. */
export async function review(state: CardState, grade: Grade, now = new Date()): Promise<{ state: CardState; due: Date; log: CardState }> {
  const s = await getScheduler();
  // The scheduler's types describe its own card shape; ours is the same object after a JSON round trip.
  const result = s.review({ card: revive(state) as never, grade: grade as never, now });
  return { state: toJson(result.card), due: result.card.dueAt, log: toJson(result.revlog) };
}

/** True when the card has never been reviewed. */
export function isNew(state: CardState): boolean {
  return state.scheduleStatus === "new" || state.reps === 0;
}

/**
 * Turns how an answer went into a grade:
 * wrong, or had to be shown the move: Again; needed a hint: Hard;
 * right first time: Good, or Easy when it was instant on a card you already know.
 */
export function gradeAnswer(a: { correct: boolean; usedHint: boolean; shown: boolean; tookMs: number; reps: number }): Grade {
  if (!a.correct || a.shown) return 1;
  if (a.usedHint) return 2;
  if (a.tookMs < 3000 && a.reps >= 2) return 4;
  return 3;
}

import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db/client";
import { games } from "@/db/schema";
import type { StyleTag } from "@/lib/insights/profile";
import { getSetting, setSetting } from "./settings";

/** What onboarding learns (PLAN.md 3.4). Kept in settings under "player". */
export interface PlayerSetup {
  /** Starting rating before any games are imported, from "How long have you played?". */
  level: number;
  experience: string;
  /** Provisional style from the quiz, until there are enough games to measure it. */
  quizStyle: StyleTag | null;
  onboardedAt: string | null;
}

export async function getPlayerSetup(): Promise<PlayerSetup | null> {
  return getSetting<PlayerSetup>("player");
}

export async function savePlayerSetup(patch: Partial<PlayerSetup>): Promise<PlayerSetup> {
  const current = (await getPlayerSetup()) ?? { level: 1000, experience: "", quizStyle: null, onboardedAt: null };
  const next = { ...current, ...patch };
  await setSetting("player", next);
  return next;
}

/** True on a fresh install: setup never finished or skipped, and no games imported. */
export async function needsOnboarding(): Promise<boolean> {
  if ((await getPlayerSetup())?.onboardedAt) return false;
  const [{ n }] = await db.select({ n: sql<number>`count(*)` }).from(games);
  return n === 0;
}

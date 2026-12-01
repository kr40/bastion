import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db/client";
import { settings } from "@/db/schema";
import { type CoachConfig, type CoachStatus, DEFAULT_CONFIG, type Effort, type Provider, validModel } from "@/lib/coach/models";

type KeySource = { key: string; from: "settings" | "environment" } | null;

async function setting(key: string): Promise<unknown> {
  return (await db.query.settings.findFirst({ where: eq(settings.key, key) }))?.value;
}

/** Saved in Settings, or ANTHROPIC_API_KEY. Never sent to the browser. */
export async function getAnthropicKey(): Promise<KeySource> {
  const v = await setting("anthropicKey");
  if (typeof v === "string" && v.length > 20) return { key: v, from: "settings" };
  const env = process.env.ANTHROPIC_API_KEY;
  return env && env.length > 20 ? { key: env, from: "environment" } : null;
}

/** Saved in Settings, or GEMINI_API_KEY. Never sent to the browser. */
export async function getGeminiKey(): Promise<KeySource> {
  const v = await setting("geminiKey");
  if (typeof v === "string" && v.length > 20) return { key: v, from: "settings" };
  const env = process.env.GEMINI_API_KEY;
  return env && env.length > 20 ? { key: env, from: "environment" } : null;
}

/** Provider, model and effort from Settings. The Claude model can also come from COACH_MODEL. */
export async function getCoachConfig(): Promise<CoachConfig> {
  const raw = (await setting("coachConfig")) as Partial<CoachConfig> | undefined;
  const base: CoachConfig = { ...DEFAULT_CONFIG, claudeModel: process.env.COACH_MODEL || DEFAULT_CONFIG.claudeModel };
  if (!raw || typeof raw !== "object") return base;
  return {
    provider: raw.provider === "gemini" ? "gemini" : "claude",
    claudeModel: validModel("claude", raw.claudeModel) ? raw.claudeModel : base.claudeModel,
    geminiModel: validModel("gemini", raw.geminiModel) ? raw.geminiModel : base.geminiModel,
    effort: (["low", "medium", "high"] as Effort[]).includes(raw.effort as Effort) ? (raw.effort as Effort) : base.effort,
  };
}

export async function setCoachConfig(c: CoachConfig) {
  const row = { key: "coachConfig", value: c, updatedAt: new Date() };
  await db.insert(settings).values(row).onConflictDoUpdate({ target: settings.key, set: row });
}

export async function coachStatus(): Promise<CoachStatus> {
  const [a, g, config] = await Promise.all([getAnthropicKey(), getGeminiKey(), getCoachConfig()]);
  const has = { claude: !!a, gemini: !!g };
  const active: Provider | null = has[config.provider] ? config.provider : has.claude ? "claude" : has.gemini ? "gemini" : null;
  return {
    anthropic: { saved: !!a, from: a?.from ?? null },
    gemini: { saved: !!g, from: g?.from ?? null },
    config,
    active,
  };
}

export async function coachAvailable(): Promise<boolean> {
  return (await coachStatus()).active !== null;
}

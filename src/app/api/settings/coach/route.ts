import Anthropic from "@anthropic-ai/sdk";
import { ApiError as GeminiApiError, GoogleGenAI } from "@google/genai";
import { eq } from "drizzle-orm";
import { connection, type NextRequest, NextResponse } from "next/server";
import { db } from "@/db/client";
import { settings } from "@/db/schema";
import { type CoachConfig, curateGoogle, type Effort, type ModelChoice, validModel } from "@/lib/coach/models";
import { coachStatus, getCoachConfig, getGeminiKey, setCoachConfig } from "@/server/coach/config";

/** Which keys are saved (never the keys themselves), and the chosen provider, model and effort. */
export async function GET(request: NextRequest) {
  await connection();
  // ?models=gemini: every model the saved Google key can use for text, read from Google itself.
  if (request.nextUrl.searchParams.get("models") === "gemini") return NextResponse.json(await geminiModels());
  return NextResponse.json(await coachStatus());
}

/**
 * The models Google offers this key for a written conversation. Asked of Google directly (with the key
 * in a header), so a model released after the app was built is in the list. `models` is the short list
 * to choose from (the newest of each size, with a plain word on what it is for); `all` is every text
 * model the key can use, one line per name. Both empty when there is no key or no answer.
 */
async function geminiModels(): Promise<{ models: ModelChoice[]; all: ModelChoice[] }> {
  const key = (await getGeminiKey())?.key;
  if (!key) return { models: [], all: [] };
  const raw: { id: string; label: string; about?: string }[] = [];
  let page = "";
  try {
    for (let n = 0; n < 5; n++) {
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?pageSize=200${page ? `&pageToken=${encodeURIComponent(page)}` : ""}`, { headers: { "x-goog-api-key": key }, signal: AbortSignal.timeout(10_000), cache: "no-store" });
      if (!res.ok) break;
      const j = (await res.json()) as { models?: { name?: string; displayName?: string; description?: string; supportedGenerationMethods?: string[] }[]; nextPageToken?: string };
      for (const m of j.models ?? []) {
        const id = (m.name ?? "").replace(/^models\//, "");
        if (!validModel("gemini", id) || !m.supportedGenerationMethods?.includes("generateContent")) continue;
        raw.push({ id, label: (m.displayName || id).slice(0, 80), about: (m.description ?? "").replace(/\s+/g, " ").trim().slice(0, 160) || undefined });
      }
      page = j.nextPageToken ?? "";
      if (!page) break;
    }
  } catch {}
  const { picks, all } = curateGoogle(raw);
  return { models: picks, all };
}

async function saveSetting(key: string, value: string) {
  const row = { key, value, updatedAt: new Date() };
  await db.insert(settings).values(row).onConflictDoUpdate({ target: settings.key, set: row });
}

/**
 * { anthropicKey } or { geminiKey }: saves a key after checking it works ("" removes it).
 * { config: { provider, claudeModel, geminiModel, effort } }: saves the coach's setup.
 */
export async function PUT(request: NextRequest) {
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return NextResponse.json({ error: "Bad request" }, { status: 400 });
  const current = await getCoachConfig();

  if (typeof body.anthropicKey === "string") {
    const key = body.anthropicKey.trim();
    if (!key) {
      await db.delete(settings).where(eq(settings.key, "anthropicKey"));
      return NextResponse.json(await coachStatus());
    }
    if (!/^sk-ant-[A-Za-z0-9_-]{20,200}$/.test(key)) return NextResponse.json({ error: "Anthropic API keys start with sk-ant-." }, { status: 400 });
    try {
      // Free check: look up the chosen model.
      await new Anthropic({ apiKey: key, maxRetries: 0, timeout: 15_000 }).models.retrieve(current.claudeModel);
    } catch (e) {
      if (e instanceof Anthropic.AuthenticationError) return NextResponse.json({ error: "Anthropic didn't accept that key." }, { status: 400 });
      if (e instanceof Anthropic.APIError && e.status !== undefined && e.status < 500 && !(e instanceof Anthropic.NotFoundError)) {
        return NextResponse.json({ error: `Anthropic said: ${e.message}` }, { status: 400 });
      }
      // Network trouble or an unknown model: keep the key; the model can be changed below.
    }
    await saveSetting("anthropicKey", key);
    return NextResponse.json(await coachStatus());
  }

  if (typeof body.geminiKey === "string") {
    const key = body.geminiKey.trim();
    if (!key) {
      await db.delete(settings).where(eq(settings.key, "geminiKey"));
      return NextResponse.json(await coachStatus());
    }
    // Google's keys have changed shape over the years (the older "AIza..." ones, newer ones with a dot in them): only what
    // could not be a key at all is turned away here, and Google itself says whether the key works.
    if (!/^[A-Za-z0-9._~-]{20,300}$/.test(key)) return NextResponse.json({ error: "That doesn't look like a Gemini API key: it should be one run of letters, digits, dots and dashes with no spaces." }, { status: 400 });
    try {
      await new GoogleGenAI({ apiKey: key }).models.get({ model: current.geminiModel });
    } catch (e) {
      // Only a refusal of the key itself turns it away. A model Google doesn't know by this name, a busy service or no
      // internet keeps the key: the model can be changed below, and the coach says what is wrong when it is asked.
      const refused = e instanceof GeminiApiError && (e.status === 401 || e.status === 403 || (e.status === 400 && /api[ _]key|API_KEY_INVALID|credential/i.test(e.message)));
      if (refused) {
        const said = (e as Error).message.match(/"message":\s*"([^"]{5,200})"/)?.[1];
        return NextResponse.json({ error: `Google didn't accept that key${said ? `: ${said}` : "."}` }, { status: 400 });
      }
    }
    await saveSetting("geminiKey", key);
    return NextResponse.json(await coachStatus());
  }

  if (typeof body.config === "object" && body.config !== null) {
    const c = body.config as Partial<CoachConfig>;
    const next: CoachConfig = {
      provider: c.provider === "gemini" ? "gemini" : c.provider === "claude" ? "claude" : current.provider,
      claudeModel: validModel("claude", c.claudeModel) ? c.claudeModel : current.claudeModel,
      geminiModel: validModel("gemini", c.geminiModel) ? c.geminiModel : current.geminiModel,
      effort: (["low", "medium", "high"] as Effort[]).includes(c.effort as Effort) ? (c.effort as Effort) : current.effort,
    };
    await setCoachConfig(next);
    return NextResponse.json(await coachStatus());
  }
  return NextResponse.json({ error: "Nothing to save" }, { status: 400 });
}

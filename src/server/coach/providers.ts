import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { jsonSchemaOutputFormat } from "@anthropic-ai/sdk/helpers/json-schema";
import { type Content, type FunctionCall, type GenerateContentConfig, GoogleGenAI, ApiError as GeminiApiError, type Part, ThinkingLevel } from "@google/genai";
import type { CoachConfig, Effort, Provider } from "@/lib/coach/models";
import { coachStatus, getAnthropicKey, getGeminiKey } from "./config";
import { SYSTEM_PROMPT } from "./prompt";
import { TOOLS } from "./tools";

/**
 * The coach on either provider. A session holds the provider's own message
 * history, append-only: both providers need their earlier turns (Claude's
 * thinking blocks, Gemini's thought signatures) sent back unchanged.
 */

export interface ToolCall {
  id: string;
  name: string;
  input: unknown;
}

export interface TurnResult {
  stop: "tool" | "end" | "refusal";
  toolCalls: ToolCall[];
}

export interface ChatSession {
  provider: Provider;
  model: string;
  history: unknown[];
  addUser(parts: string[]): void;
  turn(onText: (delta: string) => void, signal?: AbortSignal): Promise<TurnResult>;
  addToolResults(results: { call: ToolCall; text: string; isError: boolean }[]): void;
}

export interface Setup {
  provider: Provider;
  model: string;
  effort: Effort;
}

/** The provider and model to use now, or null when there's no key at all. */
export async function currentSetup(): Promise<Setup | null> {
  const s = await coachStatus();
  if (!s.active) return null;
  return { provider: s.active, model: s.active === "claude" ? s.config.claudeModel : s.config.geminiModel, effort: s.config.effort };
}

// ---------- Claude ----------

const clients = new Map<string, Anthropic>();
async function anthropic(): Promise<Anthropic> {
  const k = await getAnthropicKey();
  if (!k) throw new Error("No Anthropic key");
  let c = clients.get(k.key);
  if (!c) clients.set(k.key, (c = new Anthropic({ apiKey: k.key, maxRetries: 2 })));
  return c;
}

/** Server-side refusal fallback where the model has one (Opus and Sonnet 5.5; Haiku 5.5 has none). */
function fallbackParams(model: string) {
  return /^claude-(opus|sonnet)-5-5/.test(model) ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const } : {};
}

function claudeSession(setup: Setup, history: unknown[]): ChatSession {
  const h = history as Anthropic.Beta.Messages.BetaMessageParam[];
  return {
    provider: "claude",
    model: setup.model,
    history: h,
    addUser(parts) {
      h.push({ role: "user", content: parts.map((text) => ({ type: "text" as const, text })) });
    },
    async turn(onText, signal) {
      const client = await anthropic();
      const stream = client.beta.messages.stream(
        {
          model: setup.model,
          max_tokens: 64000,
          system: SYSTEM_PROMPT,
          tools: TOOLS,
          messages: h,
          output_config: { effort: setup.effort },
          cache_control: { type: "ephemeral" },
          ...fallbackParams(setup.model),
        },
        { signal },
      );
      stream.on("text", onText);
      const message = await stream.finalMessage();
      h.push({ role: "assistant", content: message.content });
      if (message.stop_reason === "refusal") return { stop: "refusal", toolCalls: [] };
      const calls = message.content
        .filter((b): b is Anthropic.Beta.Messages.BetaToolUseBlock => b.type === "tool_use")
        .map((b) => ({ id: b.id, name: b.name, input: b.input }));
      return { stop: message.stop_reason === "tool_use" && calls.length ? "tool" : "end", toolCalls: calls };
    },
    addToolResults(results) {
      h.push({
        role: "user",
        content: results.map((r) => ({ type: "tool_result" as const, tool_use_id: r.call.id, content: r.text, is_error: r.isError })),
      });
    },
  };
}

// ---------- Gemini ----------

async function gemini(): Promise<GoogleGenAI> {
  const k = await getGeminiKey();
  if (!k) throw new Error("No Gemini key");
  return new GoogleGenAI({ apiKey: k.key });
}

const GEMINI_TOOLS = [
  {
    functionDeclarations: TOOLS.map((t) => {
      const tool = t as { name: string; description?: string; input_schema: Record<string, unknown> };
      const schema = tool.input_schema;
      const empty = !schema.properties || Object.keys(schema.properties as object).length === 0;
      return { name: tool.name, description: tool.description, ...(empty ? {} : { parametersJsonSchema: schema }) };
    }),
  },
];

const LEVEL: Record<Effort, ThinkingLevel> = { low: ThinkingLevel.LOW, medium: ThinkingLevel.MEDIUM, high: ThinkingLevel.HIGH };
const BLOCKED = new Set(["SAFETY", "PROHIBITED_CONTENT", "BLOCKLIST", "SPII", "RECITATION"]);

function geminiSession(setup: Setup, history: unknown[]): ChatSession {
  const h = history as Content[];
  return {
    provider: "gemini",
    model: setup.model,
    history: h,
    addUser(parts) {
      h.push({ role: "user", parts: parts.map((text) => ({ text })) });
    },
    async turn(onText, signal) {
      const ai = await gemini();
      const config: GenerateContentConfig = {
        systemInstruction: SYSTEM_PROMPT,
        tools: GEMINI_TOOLS,
        thinkingConfig: { thinkingLevel: LEVEL[setup.effort] },
        abortSignal: signal,
      };
      const stream = await ai.models.generateContentStream({ model: setup.model, contents: h, config });
      // Keep every part as it came, so thought signatures go back with their parts.
      const parts: Part[] = [];
      let finish: string | undefined;
      for await (const chunk of stream) {
        const c = chunk.candidates?.[0];
        for (const p of c?.content?.parts ?? []) {
          parts.push(p);
          if (p.text && !p.thought) onText(p.text);
        }
        if (c?.finishReason) finish = c.finishReason;
        if (chunk.promptFeedback?.blockReason) finish = "SAFETY";
      }
      h.push({ role: "model", parts });
      if (finish && BLOCKED.has(finish)) return { stop: "refusal", toolCalls: [] };
      const calls = parts
        .map((p) => p.functionCall)
        .filter((f): f is FunctionCall => !!f?.name)
        .map((f, i) => ({ id: f.id ?? `${f.name}-${h.length}-${i}`, name: f.name!, input: f.args ?? {} }));
      return { stop: calls.length ? "tool" : "end", toolCalls: calls };
    },
    addToolResults(results) {
      h.push({
        role: "user",
        parts: results.map((r) => {
          let body: unknown;
          try {
            body = JSON.parse(r.text);
          } catch {
            body = r.text;
          }
          // Gemini 3+ always sends an id, which must be echoed back exactly.
          const id = r.call.id.startsWith(`${r.call.name}-`) ? undefined : r.call.id;
          return { functionResponse: { name: r.call.name, ...(id ? { id } : {}), response: r.isError ? { error: body } : { result: body } } };
        }),
      });
    },
  };
}

export function openSession(setup: Setup, history: unknown[]): ChatSession {
  return setup.provider === "claude" ? claudeSession(setup, history) : geminiSession(setup, history);
}

/** One structured (JSON) answer, for explanations. Returns null on a refusal or an unreadable reply. */
export async function structuredJson<T>(
  setup: Setup,
  system: string,
  prompt: string,
  schema: Record<string, unknown> & { type: "object" },
): Promise<{ data: T; model: string } | null> {
  if (setup.provider === "claude") {
    const client = await anthropic();
    const r = await client.beta.messages.parse({
      model: setup.model,
      max_tokens: 16000,
      system,
      messages: [{ role: "user", content: prompt }],
      // Explanations are short; the lowest effort is plenty.
      output_config: { effort: "low", format: jsonSchemaOutputFormat(schema as never) },
      ...fallbackParams(setup.model),
    });
    if (r.stop_reason === "refusal" || !r.parsed_output) return null;
    return { data: r.parsed_output as T, model: r.model };
  }
  const ai = await gemini();
  const r = await ai.models.generateContent({
    model: setup.model,
    contents: [{ role: "user", parts: [{ text: prompt }] }],
    config: {
      systemInstruction: system,
      responseMimeType: "application/json",
      responseJsonSchema: schema,
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
    },
  });
  try {
    return r.text ? { data: JSON.parse(r.text) as T, model: setup.model } : null;
  } catch {
    return null;
  }
}

/** A plain-words error for the chat, from either SDK. */
export function describeError(e: unknown, provider: Provider): string {
  const name = provider === "claude" ? "Anthropic" : "Google";
  if (e instanceof Anthropic.AuthenticationError) return "Anthropic didn't accept the API key. Check it in Settings.";
  if (e instanceof Anthropic.NotFoundError) return "That Claude model isn't available to your key. Pick another in Settings.";
  if (e instanceof Anthropic.RateLimitError) return "The coach is busy (rate limited). Try again in a minute.";
  if (e instanceof Anthropic.APIConnectionError) return "Couldn't reach Anthropic. Check your internet connection.";
  if (e instanceof Anthropic.APIError) return `The coach hit an error (${e.status ?? "unknown"}). Try again.`;
  if (e instanceof GeminiApiError) {
    if (e.status === 400 && /api key/i.test(e.message)) return "Google didn't accept the Gemini key. Check it in Settings.";
    if (e.status === 401 || e.status === 403) return "Google didn't accept the Gemini key. Check it in Settings.";
    if (e.status === 404) return "That Gemini model isn't available to your key. Pick another in Settings.";
    if (e.status === 429) return "Gemini is busy or your quota is used up. Try again later.";
    return `The coach hit an error from ${name} (${e.status}). Try again.`;
  }
  return `Something went wrong while talking to ${name}.`;
}

export type { CoachConfig };

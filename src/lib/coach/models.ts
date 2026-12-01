/** The models the coach can run on, shown in Settings. */

export type Provider = "claude" | "gemini";
export type Effort = "low" | "medium" | "high";

export interface ModelChoice {
  id: string;
  label: string;
  note: string;
}

export const CLAUDE_MODELS: ModelChoice[] = [
  { id: "claude-sonnet-5-5", label: "Claude Sonnet 5.5", note: "Recommended: strong and quick" },
  { id: "claude-opus-5-5", label: "Claude Opus 5.5", note: "Most capable, about twice the cost of Sonnet" },
  { id: "claude-haiku-5-5", label: "Claude Haiku 5.5", note: "Fastest and much cheaper; good for trying things out" },
];

export const GEMINI_MODELS: ModelChoice[] = [
  { id: "gemini-3.8-flash", label: "Gemini 3.8 Flash", note: "Recommended: fast and capable" },
  { id: "gemini-4-carbon", label: "Gemini 4 Carbon", note: "Google's strongest reasoning model" },
  { id: "gemini-3.5-flash-lite", label: "Gemini 3.5 Flash-Lite", note: "Fastest and cheapest" },
];

/** What Google's list says about one model. */
export interface RawGoogleModel {
  id: string;
  label: string;
  /** Google's own line about the model, when it gives one. */
  about?: string;
}

/** Names that are not for a written conversation: pictures, music, sound, transcription, research and agent previews, embeddings. */
const NOT_CHAT = /embed|imagen|veo|tts|audio|image|aqa|robotics|computer[- ]use|lyria|banana|transcri|research|agent|live|learnlm|dialog|music|clip|guard|translat|speech|video|vision/i;

const TIERS = [
  { key: "flash", word: "balanced (recommended)", note: "Balanced, and the one to start with: quick, and sound on chess ideas" },
  { key: "pro", word: "deepest explanations", note: "Deepest explanations: slower, and costs the most" },
  { key: "flash-lite", word: "fast and cheapest", note: "Fast and cheapest: fine for short questions" },
] as const;

/** The newest generation goes by names, not sizes. What each is for, as far as it is known; a name not here is in the full list only. */
const NAMED: Record<string, { word: string; note: string }> = {
  hydrogen: { word: "newest generation, everyday", note: "The newest generation's quick, everyday model" },
  carbon: { word: "newest generation, strongest", note: "The newest generation's strongest model: slowest, and costs the most" },
};

/**
 * Google's list for a key, made fit to choose from (Settings, the coach's model).
 *
 * `all` is every model for written conversation, one line per name: models that make pictures, music
 * or sound, that transcribe or research, and two lines with the same name are left out.
 * `picks` is the short list shown first, three to five of them, each with a plain word on what it is
 * for: the newest finished model of each of Google's three sizes, and the newest generation's named
 * models that are known.
 */
export function curateGoogle(raw: RawGoogleModel[]): { picks: ModelChoice[]; all: ModelChoice[] } {
  const seen = new Map<string, RawGoogleModel>();
  for (const m of raw) {
    if (!m.id || NOT_CHAT.test(m.id) || NOT_CHAT.test(m.label)) continue;
    const name = (m.label || m.id).trim().toLowerCase();
    const have = seen.get(name);
    // Two lines with one name (an alias and its dated copy): the shorter id is the alias, and it is kept.
    if (!have || m.id.length < have.id.length) seen.set(name, m);
  }
  const kept = [...seen.values()].sort((a, b) => b.id.localeCompare(a.id, "en", { numeric: true }));
  const all = kept.map((m) => ({ id: m.id, label: m.label || m.id, note: m.about || "From Google's list for your key" }));

  const sized = kept
    .map((m) => {
      const x = m.id.match(/^gemini-(\d+(?:\.\d+)?)-(flash-lite|flash|pro)$/);
      return x ? { m, version: Number(x[1]), tier: x[2] } : null;
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);
  const newest = Math.max(0, ...sized.map((x) => x.version));
  const picks: ModelChoice[] = [];
  for (const t of TIERS) {
    const numbered = sized.filter((x) => x.tier === t.key).sort((a, b) => b.version - a.version)[0];
    const alias = kept.find((m) => m.id === `gemini-${t.key}-latest`);
    // A size whose numbered model is a whole generation behind the others: Google's own "latest" name for it is the better pick.
    const best = numbered && (!alias || newest - numbered.version < 1) ? numbered.m : (alias ?? numbered?.m);
    if (best) picks.push({ id: best.id, label: `${best.label || best.id}: ${t.word}`, note: t.note });
  }
  for (const m of kept) {
    const x = m.id.match(/^gemini-(\d+)-([a-z]+)$/);
    const known = x && Number(x[1]) > newest ? NAMED[x[2]] : undefined;
    if (known && picks.length < 5) picks.push({ id: m.id, label: `${m.label || m.id}: ${known.word}`, note: known.note });
  }
  return { picks, all };
}

export const EFFORTS: { id: Effort; label: string; note: string }[] = [
  { id: "low", label: "Quick", note: "Shortest wait, lowest cost" },
  { id: "medium", label: "Balanced", note: "Thinks a bit longer on hard questions" },
  { id: "high", label: "Thorough", note: "Best answers, slower and costs more" },
];

export interface CoachConfig {
  provider: Provider;
  claudeModel: string;
  geminiModel: string;
  effort: Effort;
}

export const DEFAULT_CONFIG: CoachConfig = {
  provider: "claude",
  claudeModel: "claude-sonnet-5-5",
  geminiModel: "gemini-3.8-flash",
  effort: "medium",
};

/** Accepts a listed model, or any id that looks like one of the provider's (models change often). */
export function validModel(provider: Provider, id: unknown): id is string {
  if (typeof id !== "string") return false;
  // Google's list is read from the key itself (Settings), and its families don't all start with "gemini-".
  return provider === "claude" ? /^claude-[a-z0-9.-]{3,60}$/.test(id) : /^[a-z0-9][a-z0-9._-]{2,80}$/.test(id);
}

export interface CoachStatus {
  anthropic: { saved: boolean; from: "settings" | "environment" | null };
  gemini: { saved: boolean; from: "settings" | "environment" | null };
  config: CoachConfig;
  /** The provider actually in use: the chosen one if it has a key, otherwise the one that does. */
  active: Provider | null;
}

"use client";

import { Check, ExternalLink } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { CLAUDE_MODELS, type CoachConfig, type CoachStatus, EFFORTS, GEMINI_MODELS, type ModelChoice, type Provider } from "@/lib/coach/models";
import { refreshCoachAvailable } from "@/lib/coach/screen";
import { FIELD_LABEL } from "@/components/ui/Text";

const PROVIDERS: { id: Provider; name: string; field: "anthropicKey" | "geminiKey"; keyName: string; href: string; site: string; placeholder: string }[] = [
  {
    id: "claude",
    name: "Claude (Anthropic)",
    field: "anthropicKey",
    keyName: "Anthropic API key",
    href: "https://platform.claude.com/settings/keys",
    site: "the Claude Console",
    placeholder: "sk-ant-…",
  },
  {
    id: "gemini",
    name: "Gemini (Google)",
    field: "geminiKey",
    keyName: "Gemini API key",
    href: "https://aistudio.google.com/apikey",
    site: "Google AI Studio",
    placeholder: "AIza…",
  },
];

async function put(body: Record<string, unknown>): Promise<CoachStatus | { error: string }> {
  const res = await fetch("/api/settings/coach", {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  }).catch(() => null);
  const json = (await res?.json().catch(() => ({}))) as CoachStatus & { error?: string };
  if (!res?.ok) return { error: json.error ?? "Couldn't save." };
  refreshCoachAvailable();
  return json;
}

function KeyForm({ p, status, onStatus }: { p: (typeof PROVIDERS)[number]; status: CoachStatus; onStatus: (s: CoachStatus) => void }) {
  const [key, setKey] = useState("");
  const [state, setState] = useState<{ kind: "idle" | "busy" } | { kind: "error"; message: string }>({ kind: "idle" });
  const saved = p.id === "claude" ? status.anthropic : status.gemini;
  const env = p.id === "claude" ? "ANTHROPIC_API_KEY" : "GEMINI_API_KEY";

  const save = async (value: string) => {
    setState({ kind: "busy" });
    const r = await put({ [p.field]: value });
    if ("error" in r) return setState({ kind: "error", message: r.error });
    onStatus(r);
    setKey("");
    setState({ kind: "idle" });
  };

  if (saved.saved) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-panel border border-line bg-surface px-4 py-3">
        <p className="flex items-center gap-2 text-body">
          <Check aria-hidden className="size-4 text-good" />
          {saved.from === "environment" ? `${p.keyName} from ${env}.` : `${p.keyName} saved.`}
        </p>
        {saved.from === "settings" && (
          <Button variant="quiet" onClick={() => void save("")} disabled={state.kind === "busy"}>
            Remove key
          </Button>
        )}
      </div>
    );
  }
  const id = `key-${p.id}`;
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void save(key);
      }}
    >
      <p className="text-small text-ink-soft">
        <a
          href={p.href}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 font-semibold text-brass-text underline-offset-2 hover:underline"
        >
          Create a key in {p.site}
          <ExternalLink aria-hidden className="size-3.5" />
        </a>
        , then paste it here. It stays on the Bastion host; use is billed to that account.
      </p>
      <label htmlFor={id} className={`mt-3 block ${FIELD_LABEL}`}>
        {p.keyName}
      </label>
      <div className="mt-1.5 flex max-w-lg gap-2">
        <input
          id={id}
          type="password"
          autoComplete="off"
          spellCheck={false}
          value={key}
          onChange={(e) => {
            setKey(e.target.value);
            setState({ kind: "idle" });
          }}
          placeholder={p.placeholder}
          className="h-10 min-w-0 flex-1 rounded-control border border-line-strong bg-paper px-3 font-mono text-small outline-none placeholder:text-ink-faint focus:border-brass"
        />
        <Button type="submit" variant="secondary" disabled={!key.trim() || state.kind === "busy"}>
          {state.kind === "busy" ? "Checking…" : "Save key"}
        </Button>
      </div>
      {state.kind === "error" && <p className="mt-2 text-small text-blunder">{state.message}</p>}
    </form>
  );
}

/** Choice of provider, model and effort. Changes save as soon as they're made. */
function SetupForm({ status, onStatus }: { status: CoachStatus; onStatus: (s: CoachStatus) => void }) {
  const [error, setError] = useState<string | null>(null);
  const c = status.config;
  const update = async (patch: Partial<CoachConfig>) => {
    setError(null);
    onStatus({ ...status, config: { ...c, ...patch } });
    const r = await put({ config: { ...c, ...patch } });
    if ("error" in r) setError(r.error);
    else onStatus(r);
  };
  const has = { claude: status.anthropic.saved, gemini: status.gemini.saved };
  const provider = status.active ?? c.provider;
  // Google's models are read from Google with your key. A short list is offered first (the newest of each
  // size, with a plain word on what it is for); every other text model the key can use is one press away.
  const [googleModels, setGoogleModels] = useState<ModelChoice[] | null>(null);
  const [googleAll, setGoogleAll] = useState<ModelChoice[]>([]);
  const [showAll, setShowAll] = useState(false);
  const askGoogle = provider === "gemini" && status.gemini.saved;
  useEffect(() => {
    if (!askGoogle) return;
    let live = true;
    fetch("/api/settings/coach?models=gemini")
      .then((r) => r.json())
      .then((j: { models?: ModelChoice[]; all?: ModelChoice[] }) => {
        if (!live) return;
        setGoogleModels(Array.isArray(j.models) && j.models.length > 0 ? j.models : null);
        setGoogleAll(Array.isArray(j.all) ? j.all : []);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [askGoogle]);
  const short = googleModels ?? GEMINI_MODELS;
  const models = provider === "claude" ? CLAUDE_MODELS : showAll && googleAll.length > 0 ? googleAll : short;
  const more = provider === "gemini" ? googleAll.filter((m) => !short.some((x) => x.id === m.id)).length : 0;
  const model = provider === "claude" ? c.claudeModel : c.geminiModel;
  const listed = models.some((m) => m.id === model);

  return (
    <div className="flex flex-col gap-5 rounded-panel border border-line-strong bg-surface p-5">
      <fieldset>
        <legend className={FIELD_LABEL}>Coach runs on</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {PROVIDERS.map((p) => (
            <label
              key={p.id}
              className={`flex cursor-pointer items-center gap-2 rounded-control border px-3 py-2 text-small ${
                provider === p.id ? "border-brass bg-surface font-semibold" : "border-line-strong"
              } ${has[p.id] ? "" : "cursor-not-allowed opacity-50"}`}
            >
              <input
                type="radio"
                name="coach-provider"
                value={p.id}
                checked={provider === p.id}
                disabled={!has[p.id]}
                onChange={() => void update({ provider: p.id })}
                className="accent-[var(--brass)]"
              />
              {p.name}
              {!has[p.id] && <span className="font-normal text-ink-soft">(add a key)</span>}
            </label>
          ))}
        </div>
      </fieldset>

      <div>
        <label htmlFor="coach-model" className={`block ${FIELD_LABEL}`}>
          AI coach model
        </label>
        <select
          id="coach-model"
          value={listed ? model : "__custom"}
          onChange={(e) => {
            if (e.target.value === "__custom") return;
            void update(provider === "claude" ? { claudeModel: e.target.value } : { geminiModel: e.target.value });
          }}
          className="mt-1.5 h-11 w-full max-w-md rounded-control border border-line-strong bg-paper px-3 text-body outline-none focus:border-brass"
        >
          {models.map((m) => (
            <option key={m.id} value={m.id}>
              {m.label}
            </option>
          ))}
          {!listed && <option value="__custom">{model}</option>}
        </select>
        <p className="mt-1.5 text-small text-ink-soft">{models.find((m) => m.id === model)?.note ?? (googleAll.some((m) => m.id === model) ? "From Google's full list for your key." : "A model set by hand.")}</p>
        {more > 0 && (
          <button type="button" onClick={() => setShowAll((v) => !v)} aria-pressed={showAll} className="mt-1 text-small text-ink-soft underline decoration-line-strong underline-offset-2 hover:text-ink">
            {showAll ? "Show the short list" : `Show all ${googleAll.length} text models Google offers this key`}
          </button>
        )}
      </div>

      <fieldset>
        <legend className={FIELD_LABEL}>How hard it thinks</legend>
        <div className="mt-2 inline-flex rounded-control border border-line bg-surface-sunk p-0.5">
          {EFFORTS.map((e) => (
            <label
              key={e.id}
              className={`inline-flex h-9 cursor-pointer items-center rounded-[5px] px-3 text-small font-semibold transition-colors has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-brass ${
                c.effort === e.id ? "border border-line-strong/80 bg-surface text-ink shadow-[var(--shadow-xs)]" : "border border-transparent text-ink-soft hover:text-ink"
              }`}
            >
              <input type="radio" name="coach-effort" value={e.id} checked={c.effort === e.id} onChange={() => void update({ effort: e.id })} className="sr-only" />
              {e.label}
            </label>
          ))}
        </div>
        <p className="mt-1.5 text-small text-ink-soft">{EFFORTS.find((e) => e.id === c.effort)?.note}</p>
      </fieldset>
      {error && <p className="text-small text-blunder">{error}</p>}
    </div>
  );
}

/**
 * The coach's keys and setup. Keys are pasted by you, stored on this
 * computer and never shown again. Without any key the app works as before,
 * with written explanations instead of the coach.
 */
export function CoachKeyPanel() {
  const [status, setStatus] = useState<CoachStatus | null>(null);

  useEffect(() => {
    fetch("/api/settings/coach")
      .then((r) => r.json())
      .then((d: CoachStatus) => setStatus(d))
      .catch(() => {});
  }, []);

  if (!status) return <div className="skeleton h-16 w-full" aria-busy aria-label="Loading" />;

  return (
    <div className="flex flex-col gap-6">
      {status.active && <SetupForm status={status} onStatus={setStatus} />}
      {PROVIDERS.map((p) => (
        <div key={p.id}>
          <h3 className="mb-2 font-sans text-small font-semibold text-ink-soft">{p.name}</h3>
          <KeyForm p={p} status={status} onStatus={setStatus} />
        </div>
      ))}
    </div>
  );
}

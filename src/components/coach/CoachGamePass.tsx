"use client";

import { MessageCircleQuestion } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { formatUsd } from "@/lib/coach/cost";
import { CLAUDE_MODELS, GEMINI_MODELS } from "@/lib/coach/models";
import { useCoachAvailable } from "@/lib/coach/screen";
import type { PassPlan } from "@/server/coach/game-pass";

type State =
  | { kind: "idle" }
  | { kind: "loading" }
  | { kind: "plan"; plan: PassPlan }
  | { kind: "running"; plan: PassPlan }
  | { kind: "done"; written: number; skipped: number }
  | { kind: "error"; message: string };

const modelName = (id: string | null) => [...CLAUDE_MODELS, ...GEMINI_MODELS].find((m) => m.id === id)?.label ?? id ?? "the coach";

const tokens = (n: number) => (n >= 1000 ? `${Math.round(n / 1000)}k` : String(n));

/**
 * "Write explanations for this game's mistakes": asks the coach to explain
 * each of your mistakes in one game. Shows how many and roughly what it
 * costs first, and sends nothing until you say yes. Hidden without a key.
 */
export function CoachGamePass({ gameId }: { gameId: string }) {
  const available = useCoachAvailable();
  const [s, setS] = useState<State>({ kind: "idle" });
  if (!available) return null;

  const plan = async () => {
    setS({ kind: "loading" });
    try {
      const r = await fetch(`/api/coach/game-pass?id=${encodeURIComponent(gameId)}`);
      const j = (await r.json().catch(() => ({}))) as PassPlan & { error?: string };
      if (!r.ok) return setS({ kind: "error", message: j.error ?? "Couldn't count this game's mistakes. Try again." });
      setS({ kind: "plan", plan: j });
    } catch {
      setS({ kind: "error", message: "Couldn't count this game's mistakes. Try again." });
    }
  };

  const run = async (p: PassPlan) => {
    setS({ kind: "running", plan: p });
    try {
      const r = await fetch("/api/coach/game-pass", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: gameId }) });
      const j = (await r.json().catch(() => ({}))) as { written?: number; skipped?: number; error?: string };
      if (!r.ok) return setS({ kind: "error", message: j.error ?? "The coach couldn't be reached." });
      setS({ kind: "done", written: j.written ?? 0, skipped: j.skipped ?? 0 });
    } catch {
      setS({ kind: "error", message: "The coach couldn't be reached. Try again." });
    }
  };

  if (s.kind === "idle" || s.kind === "loading" || s.kind === "error") {
    return (
      <div>
        <Button variant="quiet" onClick={plan} disabled={s.kind === "loading"} icon={<MessageCircleQuestion aria-hidden className="size-4" />}>
          {s.kind === "loading" ? "Counting…" : "Write explanations for this game's mistakes"}
        </Button>
        {s.kind === "error" && <p className="mt-1 text-small text-ink-soft">{s.message}</p>}
      </div>
    );
  }

  if (s.kind === "plan" || s.kind === "running") {
    const p = s.plan;
    const left = p.mistakes - p.done;
    if (left === 0) {
      return (
        <p className="text-small text-ink-soft">
          {p.mistakes === 0 ? "No mistakes in this game to explain." : "The coach has explained all of this game's mistakes. Open one and choose Explain this more."}
        </p>
      );
    }
    const e = p.estimate;
    return (
      <div className="rounded-panel border border-line px-4 py-3 text-small">
        <p>
          The coach will explain {left} {left === 1 ? "mistake" : "mistakes"}
          {p.done ? ` (${p.done} already done)` : ""}, one request each to your key.
          {e && (
            <>
              {" "}
              Roughly {tokens(e.inputTokens)} tokens in and {tokens(e.outputTokens)} out
              {e.usd !== null ? `, ${e.usd < 0.01 ? "" : "about "}${formatUsd(e.usd)} on ${modelName(p.model)}` : ` on ${modelName(p.model)}`}. An answer that names a move the engine can&apos;t confirm is asked for once more, so it can cost up to twice that.
            </>
          )}
        </p>
        <div className="mt-2 flex flex-wrap gap-2">
          <Button variant="primary" className="h-9" disabled={s.kind === "running"} onClick={() => run(p)}>
            {s.kind === "running" ? "Writing…" : "Write them"}
          </Button>
          <Button variant="quiet" className="h-9" disabled={s.kind === "running"} onClick={() => setS({ kind: "idle" })}>
            Cancel
          </Button>
        </div>
      </div>
    );
  }

  return (
    <p role="status" className="text-small text-ink-soft">
      Wrote {s.written} {s.written === 1 ? "explanation" : "explanations"}
      {s.skipped ? `; ${s.skipped} couldn't be checked and were left out` : ""}. Open a mistake and choose Explain this more to read it.
    </p>
  );
}

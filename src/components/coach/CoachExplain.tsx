"use client";

import { MessageCircleQuestion } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { useCoachAvailable } from "@/lib/coach/screen";
import { CoachText } from "./CoachChat";

interface Explanation {
  explanation: string;
  concept: string;
}

/**
 * "Explain this more": the coach's version of a move explanation, built from
 * the same engine facts as the written one and cached. Hidden without a key.
 */
export function CoachExplain({ fen, move, compact = false }: { fen: string; move: string; compact?: boolean }) {
  const available = useCoachAvailable();
  const [state, setState] = useState<{ kind: "idle" | "busy" | "none" } | { kind: "done"; e: Explanation }>({ kind: "idle" });
  if (!available) return null;

  const ask = async () => {
    setState({ kind: "busy" });
    try {
      const res = await fetch("/api/coach/explain", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ fen, move }),
      });
      if (res.status !== 200) return setState({ kind: "none" });
      setState({ kind: "done", e: (await res.json()) as Explanation });
    } catch {
      setState({ kind: "none" });
    }
  };

  if (state.kind === "done") {
    return (
      <div className={`max-w-[62ch] rounded-panel border-l-[3px] border-brass bg-paper px-4 py-3 text-body ${compact ? "mt-1 basis-full" : "mt-3"}`}>
        <p className="text-small font-semibold text-brass-text">{state.e.concept}</p>
        <div className="mt-1">
          <CoachText text={state.e.explanation} />
        </div>
        {/* The explanation is the coach's answer, here on the page. A question of your own about it goes to the coach's panel, which knows the position. */}
        <button type="button" onClick={() => window.dispatchEvent(new Event("outpost:ask-coach"))} className="mt-2 text-small font-semibold text-brass-text underline-offset-2 hover:underline">
          Ask the coach about this
        </button>
      </div>
    );
  }
  // In a row of actions: an icon, so the row stays one line. Its answer takes the full width under the row.
  if (compact) {
    return (
      <>
        <button type="button" onClick={() => void ask()} disabled={state.kind === "busy"} aria-label="Ask the coach to explain this more" title={state.kind === "busy" ? "The coach is looking…" : "Ask the coach to explain this more"} className="grid size-9 shrink-0 place-items-center rounded-control text-ink-soft hover:bg-surface-sunk hover:text-ink disabled:opacity-50">
          <MessageCircleQuestion aria-hidden className={`size-4 ${state.kind === "busy" ? "animate-pulse" : ""}`} />
        </button>
        {/* Said in words under the row: a small icon that only pulses looked as though the press had done nothing. */}
        {state.kind === "busy" && (
          <p role="status" className="flex basis-full items-center gap-2 text-small text-ink-soft">
            <span aria-hidden className="size-2 animate-pulse rounded-full bg-brass" />
            The coach is looking at this move…
          </p>
        )}
        {state.kind === "none" && <p className="basis-full text-small text-ink-soft">The coach couldn&apos;t add anything checked to this one.</p>}
      </>
    );
  }
  return (
    <div className="mt-3">
      <Button variant="quiet" onClick={() => void ask()} disabled={state.kind === "busy"} icon={<MessageCircleQuestion aria-hidden className="size-4" />}>
        {state.kind === "busy" ? "The coach is looking…" : "Explain this more"}
      </Button>
      {state.kind === "none" && <p className="mt-1 text-small text-ink-soft">The coach couldn&apos;t add anything checked to this one.</p>}
    </div>
  );
}

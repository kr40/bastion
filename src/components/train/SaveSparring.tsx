"use client";

import { Swords } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import type { Color } from "@/lib/chess/types";

/** "Save for sparring" (PLAN-3 phase 28): puts a position in your Play it out library with a goal. */
export function SaveSparring({ fen, side, title, source, compact = false }: { fen: string; side: Color; title: string; source?: string; compact?: boolean }) {
  const [state, setState] = useState<"idle" | "choose" | "saved">("idle");
  const save = async (goal: "win" | "draw" | "good") => {
    const res = await fetch("/api/sparring", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "save", fen, side, goal, title, source }) });
    if (res.ok) setState("saved");
  };
  if (state === "saved") return <span className="text-small text-ink-soft">Saved to Play it out.</span>;
  if (state === "choose") {
    return (
      <span className="inline-flex flex-wrap items-center gap-1 text-small">
        <span className="text-ink-soft">Goal:</span>
        <Button variant="quiet" className="h-8" onClick={() => void save("win")}>
          Win it
        </Button>
        <Button variant="quiet" className="h-8" onClick={() => void save("draw")}>
          Hold it
        </Button>
        <Button variant="quiet" className="h-8" onClick={() => void save("good")}>
          A good game
        </Button>
      </span>
    );
  }
  // In a row of actions: an icon, so the row stays one line.
  if (compact) {
    return (
      <button type="button" onClick={() => setState("choose")} aria-label="Save this position to play out against the engine" title="Save for sparring: play this position out against the engine" className="grid size-9 shrink-0 place-items-center rounded-control text-ink-soft hover:bg-surface-sunk hover:text-ink disabled:opacity-50">
        <Swords aria-hidden className="size-4" />
      </button>
    );
  }
  return (
    <Button variant="quiet" onClick={() => setState("choose")} icon={<Swords aria-hidden className="size-4" />}>
      Save for sparring
    </Button>
  );
}

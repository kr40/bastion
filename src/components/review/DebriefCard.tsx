"use client";

import Link from "next/link";
import { useState } from "react";
import { MoveText } from "@/components/board/MoveText";
import { Button } from "@/components/ui/Button";
import { TaskCard } from "@/components/train/DrillFrame";

const CAUSES = [
  ["threat", "Didn't look at their threat"],
  ["rushed", "Rushed"],
  ["time", "Low on time"],
  ["tilt", "Tilted"],
  ["opening", "Didn't know the opening"],
  ["calculation", "Miscalculated"],
  ["other", "Something else"],
] as const;

/**
 * The debrief after a loss (PLAN-3 phase 30): one tap on why the worst
 * mistake happened. Asked once per lost game; Your habits shows the causes
 * over time.
 */
export function DebriefCard({ gameId, ply, moveLabel, san, onShow }: { gameId: string; ply: number; moveLabel: string; san: string; onShow: () => void }) {
  const [state, setState] = useState<"ask" | "other" | "saving" | "done" | "skipped" | "error">("ask");
  const [note, setNote] = useState("");

  const save = async (cause: string, text?: string) => {
    setState("saving");
    const r = await fetch("/api/habits", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "debrief", gameId, ply, cause, note: text }) }).catch(() => null);
    setState(r?.ok ? (cause === "skipped" ? "skipped" : "done") : "error");
  };

  if (state === "skipped") return null;
  if (state === "done")
    return (
      <p role="status" className="rounded-panel border border-line bg-surface px-4 py-3 text-small text-ink-soft">
        Noted. Over time,{" "}
        <Link href="/games/habits" className="font-semibold text-brass-text hover:underline">
          Your habits
        </Link>{" "}
        shows which causes come up most.
      </p>
    );

  return (
    <TaskCard as="section" labelledBy="debrief-heading">
      <h2 id="debrief-heading" className="font-display text-lead leading-snug text-ink">
        Why did{" "}
        <button type="button" onClick={onShow} className="rounded-[4px] px-0.5 underline-offset-2 hover:underline">
          {moveLabel}
          <MoveText san={san} />
        </button>{" "}
        happen?
      </h2>
      <p className="mt-0.5 text-small text-ink-soft">Your worst mistake in this game. One tap; it takes 20 seconds and shows a pattern over time.</p>
      {state === "other" ? (
        <form
          className="mt-3 flex flex-wrap gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void save("other", note);
          }}
        >
          <label htmlFor="debrief-note" className="sr-only">
            What happened
          </label>
          <input
            id="debrief-note"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={300}
            placeholder="What happened, in a few words"
            className="h-10 min-w-0 flex-1 rounded-control border border-line bg-paper px-3 text-small"
          />
          <Button type="submit" variant="primary">
            Save
          </Button>
        </form>
      ) : (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {CAUSES.map(([k, label]) => (
            <Button key={k} variant="secondary" disabled={state === "saving"} onClick={() => (k === "other" ? setState("other") : void save(k))}>
              {label}
            </Button>
          ))}
          <Button variant="quiet" disabled={state === "saving"} onClick={() => void save("skipped")}>
            Not now
          </Button>
        </div>
      )}
      {state === "error" && <p className="mt-2 text-small text-blunder">Couldn&apos;t save that. Try again.</p>}
    </TaskCard>
  );
}

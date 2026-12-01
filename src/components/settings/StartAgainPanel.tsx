"use client";

import { RotateCcw } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { GROUP_HEAD } from "@/components/ui/Text";

type Step = { at: "closed" } | { at: "choose" } | { at: "sure" } | { at: "busy" } | { at: "done"; backup: string | null } | { at: "error"; text: string };

/**
 * "Start again" (PLAN-6, item 8): the app as it was when first installed. Two questions before
 * anything happens (what to keep, then "are you sure"), and a copy of the database is saved first.
 */
export function StartAgainPanel() {
  const [step, setStep] = useState<Step>({ at: "closed" });
  const [games, setGames] = useState(false);

  const run = async () => {
    setStep({ at: "busy" });
    const res = await fetch("/api/backup", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ startAgain: games ? "everything" : "keep-games", sure: true }) }).catch(() => null);
    const j = (await res?.json().catch(() => ({}))) as { error?: string; backup?: string | null };
    if (!res?.ok) return setStep({ at: "error", text: j.error ?? "It couldn't be done. Nothing has changed." });
    // What this browser remembers (the board, the sounds, the menu, a game in progress) goes too.
    try {
      localStorage.clear();
      sessionStorage.clear();
    } catch {}
    // Every other browser that opens the app does the same when it sees the new time (StartCheck).
    setStep({ at: "done", backup: j.backup ?? null });
  };

  const choice = (value: boolean, title: string, text: string) => (
    <label className={`flex cursor-pointer gap-3 rounded-panel border p-3 ${games === value ? "border-brass bg-brass-wash/40" : "border-line-strong"}`}>
      <input type="radio" name="start-again" checked={games === value} onChange={() => setGames(value)} className="mt-1 size-4 shrink-0 accent-[var(--brass)]" />
      <span>
        <span className="block text-body font-semibold">{title}</span>
        <span className="mt-0.5 block text-small text-ink-soft">{text}</span>
      </span>
    </label>
  );

  return (
    <div>
      <h3 className={GROUP_HEAD}>Start again</h3>
      <p className="mt-1 max-w-[60ch] text-small text-ink-soft">Put the app back as it was when first installed. Your keys, engines, books, tablebases and databases stay.</p>
      <div className="mt-3">
        <Button variant="secondary" onClick={() => setStep({ at: "choose" })} icon={<RotateCcw aria-hidden className="size-4" />}>
          Start again…
        </Button>
      </div>

      {step.at !== "closed" && (
        <Dialog label="Start again" onClose={() => (step.at === "busy" ? undefined : step.at === "done" ? window.location.replace("/") : setStep({ at: "closed" }))} showClose={step.at !== "busy" && step.at !== "done"}>
          <div className="p-6">
            <h2 className="text-h3">Start again</h2>
            {step.at === "choose" && (
              <>
                <p className="mt-2 text-small text-ink-soft">
                  Everything you did in the app is removed: lessons and courses done, your repertoire, review cards, puzzle history and ratings, drills, coach conversations, and the choices from setup. What you installed stays: keys, engines, opening books,
                  Maia, tablebases, the reference databases, your own databases and the courses made from your books.
                </p>
                <div className="mt-4 flex flex-col gap-2">
                  {choice(false, "Keep my games", "Your games and their analysis stay, with the usernames they are fetched from. Training is built from them again.")}
                  {choice(true, "My games too", "Your games and the usernames go as well. The app is empty, as on the first day.")}
                </div>
                <div className="mt-5 flex flex-wrap gap-2">
                  <Button variant="primary" onClick={() => setStep({ at: "sure" })}>
                    Continue
                  </Button>
                  <Button variant="quiet" onClick={() => setStep({ at: "closed" })}>
                    Cancel
                  </Button>
                </div>
              </>
            )}
            {step.at === "sure" && (
              <>
                <p className="mt-2 text-body">{games ? "Remove everything you did, and your games?" : "Remove everything you did, and keep your games?"}</p>
                <p className="mt-2 text-small text-ink-soft">
                  A copy of the whole database is saved first in the app&apos;s folder, under data/backups. Putting that file back in place of data/bastion.db is the only way to undo this.
                </p>
                <div className="mt-5 flex flex-wrap gap-2">
                  <Button variant="secondary" className="border-blunder text-blunder hover:border-blunder" onClick={() => void run()}>
                    Yes, start again
                  </Button>
                  <Button variant="quiet" onClick={() => setStep({ at: "closed" })}>
                    Cancel
                  </Button>
                </div>
              </>
            )}
            {step.at === "busy" && <p className="mt-3 text-body text-ink-soft">Saving a copy, then clearing…</p>}
            {step.at === "error" && (
              <>
                <p className="mt-3 text-body text-blunder">{step.text}</p>
                <div className="mt-5">
                  <Button variant="quiet" onClick={() => setStep({ at: "closed" })}>
                    Close
                  </Button>
                </div>
              </>
            )}
            {step.at === "done" && (
              <>
                <p className="mt-3 text-body">Done. The app is as it was when first installed{games ? "" : ", with your games"}.</p>
                {step.backup && (
                  <p className="mt-2 break-all text-small text-ink-soft">
                    The copy from before is at <span className="font-semibold text-ink">{step.backup}</span>
                  </p>
                )}
                <div className="mt-5">
                  <Button variant="primary" onClick={() => window.location.replace("/")}>
                    Open the app
                  </Button>
                </div>
              </>
            )}
          </div>
        </Dialog>
      )}
    </div>
  );
}

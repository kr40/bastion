"use client";

import { MessageCircleQuestion, SquareArrowOutUpRight, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { useCoachAvailable, useScreenContext } from "@/lib/coach/screen";
import { CoachChat } from "./CoachChat";

const BOARD_STARTERS = ["What's the plan here?", "What's the best move, and why?", "What should I watch out for?"];
const GAME_STARTERS = ["Why was this a mistake?", "Where did the game turn?", "What should I learn from this game?"];
const GENERAL_STARTERS = ["What should I work on first?", "Which opening suits me?"];

const OPEN_EVENT = "outpost:ask-coach";

/** The desktop entry point, in the navigation rail. Hidden without a key or on the Coach page. */
export function AskCoachRailButton() {
  const pathname = usePathname();
  const available = useCoachAvailable();
  if (!available || pathname.startsWith("/coach")) return null;
  return (
    <button
      type="button"
      onClick={() => window.dispatchEvent(new Event(OPEN_EVENT))}
      title="Ask coach"
      className="rail-row flex h-11 w-full items-center gap-3 rounded-control bg-frame px-3 text-body font-semibold text-[var(--frame-text)] hover:brightness-110"
    >
      <MessageCircleQuestion aria-hidden className="size-[18px] shrink-0" />
      <span className="rail-wide-inline">Ask coach</span>
    </button>
  );
}

/** The coach in the top bar on a phone or tablet, where there is no menu at the side. (It used to float over the page and cover the last row.) */
export function AskCoachHeaderButton({ className }: { className: string }) {
  const pathname = usePathname();
  const available = useCoachAvailable();
  if (!available || pathname.startsWith("/coach")) return null;
  return (
    <button type="button" onClick={() => window.dispatchEvent(new Event(OPEN_EVENT))} aria-label="Ask coach" title="Ask coach" className={className}>
      <MessageCircleQuestion aria-hidden className="size-4" />
    </button>
  );
}

/**
 * "Ask coach" on every screen (PLAN.md 6.5): a button that opens the chat in
 * a side panel, with whatever the screen is showing as context. Hidden when
 * there's no API key.
 */
export function AskCoach() {
  const pathname = usePathname();
  const available = useCoachAvailable();
  const context = useScreenContext();
  const [open, setOpen] = useState(false);
  /** Once opened, the panel stays on the page (hidden when closed), so an answer still arriving isn't thrown away. */
  const [used, setUsed] = useState(false);
  const [thread, setThread] = useState<string | null>(null);
  const [session, setSession] = useState(0);

  // The rail's "Ask coach" button (desktop) opens the same panel.
  useEffect(() => {
    const onAsk = () => {
      setUsed(true);
      setOpen(true);
    };
    window.addEventListener(OPEN_EVENT, onAsk);
    return () => window.removeEventListener(OPEN_EVENT, onAsk);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  if (!available) return null;
  // On the Coach page the panel is put away, not removed.
  const showing = open && !pathname.startsWith("/coach");

  const starters = context?.gameId ? GAME_STARTERS : context?.fen ? BOARD_STARTERS : GENERAL_STARTERS;

  return (
    <>
      {used && (
        <div
          role="dialog"
          aria-label="Coach"
          aria-hidden={!showing}
          className={`fixed inset-0 z-[70] h-dvh flex-col bg-paper px-4 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-[calc(0.75rem+env(safe-area-inset-top))] transition-transform duration-200 sm:inset-y-0 sm:left-auto sm:z-50 sm:w-[440px] sm:border-l sm:border-line-strong sm:pb-4 sm:pt-3 sm:shadow-[var(--shadow-dialog)] ${showing ? "animate-sheet-up flex sm:animate-drawer-in" : "hidden"}`}
        >
          <div className="flex items-center justify-between gap-2 border-b border-line pb-3">
            <h2 className="text-h3">Coach</h2>
            <div className="flex items-center gap-1">
              {thread && (
                <button
                  type="button"
                  onClick={() => {
                    setThread(null);
                    setSession((s) => s + 1);
                  }}
                  className="rounded-full px-3 py-1.5 text-small text-ink-soft hover:bg-surface-sunk hover:text-ink sm:rounded-control sm:px-2.5"
                >
                  New question
                </button>
              )}
              {/* With the conversation in the address, so the Coach page opens this one and not an empty one, also while the answer is still being written. */}
              <Link
                href={thread ? `/coach?thread=${encodeURIComponent(thread)}` : "/coach"}
                onClick={() => thread && window.dispatchEvent(new CustomEvent("outpost:coach-thread", { detail: thread }))}
                aria-label="Open the Coach page"
                title="Open this conversation on the Coach page"
                className="grid size-10 place-items-center rounded-full text-ink-soft hover:bg-surface-sunk hover:text-ink sm:size-9 sm:rounded-control"
              >
                <SquareArrowOutUpRight aria-hidden className="size-4" />
              </Link>
              <button
                type="button"
                aria-label="Close the coach"
                onClick={() => setOpen(false)}
                className="grid size-10 place-items-center rounded-full text-ink-soft hover:bg-surface-sunk hover:text-ink sm:size-9 sm:rounded-control"
              >
                <X aria-hidden className="size-5" />
              </button>
            </div>
          </div>
          <div className="mt-4 flex min-h-0 flex-1 flex-col">
            <CoachChat key={session} threadId={thread} onThread={setThread} context={context} starters={starters} compact />
          </div>
        </div>
      )}
    </>
  );
}

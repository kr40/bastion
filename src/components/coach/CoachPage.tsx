"use client";

import { MessageSquarePlus, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { ButtonLink } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";
import { useCoachAvailable } from "@/lib/coach/screen";
import { CoachChat } from "./CoachChat";

const STARTERS = [
  "Why did I lose my last game?",
  "What should I play against the London System?",
  "Explain the Fried Liver Attack simply",
  "Which opening suits an attacking player?",
];

interface Thread {
  id: string;
  title: string;
  updatedAt: string;
}

export function CoachPage() {
  const available = useCoachAvailable();
  const [threads, setThreads] = useState<Thread[]>([]);
  const [active, setActive] = useState<string | null>(null);
  const [chatKey, setChatKey] = useState(0);

  const refresh = useCallback(() => {
    fetch("/api/coach/threads")
      .then((r) => (r.ok ? r.json() : null))
      .then((t) => {
        if (Array.isArray(t)) setThreads(t as Thread[]);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!available) return;
    let live = true;
    fetch("/api/coach/threads")
      .then((r) => (r.ok ? r.json() : null))
      .then((t) => {
        if (live && Array.isArray(t)) setThreads(t as Thread[]);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [available]);

  const open = (id: string | null) => {
    setActive(id);
    setChatKey((k) => k + 1);
  };

  // Arriving from the side panel ("Open the Coach page"): the conversation named in the address is
  // the one shown. The page may already be open in the background, so the panel also says so directly.
  useEffect(() => {
    const show = (id: string | null) => {
      if (!id || !/^[A-Za-z0-9_-]{6,64}$/.test(id)) return;
      setActive(id);
      setChatKey((k) => k + 1);
      refresh();
    };
    const t = setTimeout(() => show(new URLSearchParams(window.location.search).get("thread")), 0);
    const onThread = (e: Event) => show((e as CustomEvent<string>).detail);
    window.addEventListener("outpost:coach-thread", onThread);
    return () => {
      clearTimeout(t);
      window.removeEventListener("outpost:coach-thread", onThread);
    };
  }, [refresh]);

  return (
    <div className="page page-std">
      <PageHeader title="Coach" />

      {available === null ? (
        <div className="skeleton mt-8 h-40 w-full" aria-busy aria-label="Loading" />
      ) : !available ? (
        <div className="mt-8">
          <EmptyState
            title="The coach needs an API key"
            body="The coach runs on Claude or Gemini, using your own API key. Add one in Settings to turn it on. Everything else in the app works without it: reviews, lessons and training use written explanations."
            action={
              <ButtonLink href="/settings#coach-heading" variant="primary">
                Add a key in Settings
              </ButtonLink>
            }
          />
        </div>
      ) : (
        <div className="mt-8 grid gap-8 lg:grid-cols-[220px_minmax(0,1fr)]">
          <aside className="order-2 lg:order-1">
            <button
              type="button"
              onClick={() => open(null)}
              className="flex w-full items-center gap-2 rounded-control px-2 py-2 text-small font-semibold hover:bg-surface-sunk"
            >
              <MessageSquarePlus aria-hidden className="size-4 text-brass-text" />
              New conversation
            </button>
            {threads.length > 0 && (
              <>
                <h2 className="mt-4 px-2 text-small font-semibold text-ink-soft">Recent</h2>
                <ul className="mt-1 flex flex-col">
                  {threads.map((t) => (
                    <li key={t.id} className="group flex items-center">
                      <button
                        type="button"
                        onClick={() => open(t.id)}
                        aria-current={active === t.id ? "true" : undefined}
                        className={`min-w-0 flex-1 truncate rounded-control px-2 py-1.5 text-left text-small hover:bg-surface-sunk ${active === t.id ? "bg-surface font-semibold" : "text-ink-soft"}`}
                      >
                        {t.title}
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete "${t.title}"`}
                        onClick={async () => {
                          try {
                            const r = await fetch(`/api/coach?thread=${encodeURIComponent(t.id)}`, { method: "DELETE" });
                            if (!r.ok) return;
                            if (active === t.id) open(null);
                            refresh();
                          } catch {
                            // Keep list intact if the server couldn't be reached.
                          }
                        }}
                        className="grid size-8 shrink-0 place-items-center rounded-control text-ink-faint opacity-60 transition-opacity hover:text-blunder focus:opacity-100 sm:opacity-0 sm:group-hover:opacity-100"
                      >
                        <Trash2 aria-hidden className="size-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </aside>
          {/* As tall as the window, so the box you type in sits at the foot of the page and not halfway down it. */}
          <div className="order-1 flex min-h-[calc(100dvh-10.5rem)] min-w-0 flex-col lg:order-2">
            <CoachChat
              key={chatKey}
              threadId={active}
              onThread={(id) => {
                setActive(id);
                refresh();
              }}
              context={null}
              starters={STARTERS}
            />
          </div>
        </div>
      )}
    </div>
  );
}

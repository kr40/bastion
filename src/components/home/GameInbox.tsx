"use client";

import { AlertTriangle, RefreshCw } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { Button } from "@/components/ui/Button";
import { ROW_ACTION } from "@/components/ui/Text";
import { RecentGamesTable } from "@/components/games/RecentGamesTable";
import type { Inbox } from "@/server/follow-up";

export interface InboxSync {
  enabled: boolean | null;
  hasAccounts: boolean;
  /** "12 minutes ago", worked out on the server so it matches on both sides. */
  lastLabel: string | null;
  lastErrors: string[];
  mismatches?: { username: string; message: string }[];
}

const link = "font-semibold text-brass-text underline-offset-2 hover:underline";

/** Games you haven't opened yet, what each one fed into your training, and the button that fetches new ones. */
export function GameInbox({ inbox, sync, played = {} }: { inbox: Inbox; sync: InboxSync; /** When each game was played, in words ("Today", "Sunday"), by its id: worked out on the server so it matches on both sides. */ played?: Record<string, string> }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [asked, setAsked] = useState(sync.enabled !== null);
  const [, start] = useTransition();

  // Auto-refresh only while newly fetched games are still pending/running in the analysis queue (not errored/skipped).
  const analysing = inbox.games.some((g) => g.pending);
  useEffect(() => {
    if (!analysing) return;
    const t = setInterval(() => start(() => router.refresh()), 3000);
    return () => clearInterval(t);
  }, [analysing, router]);

  const post = async (url: string, body: unknown) => {
    const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    if (!res.ok) throw new Error(`Request failed (${res.status})`);
    return res.json();
  };

  async function fetchNow() {
    setBusy(true);
    setNote(null);
    try {
      const r = (await post("/api/sync", { action: "run" })) as { last?: { added: number; errors: string[] } };
      const added = r.last?.added ?? 0;
      const errors = r.last?.errors ?? [];
      setNote(
        added > 0
          ? `${added} new ${added === 1 ? "game" : "games"}. ${added === 1 ? "It's" : "They're"} being analyzed now.`
          : errors.length
            ? errors.join(" ")
            : "No new games since last time.",
      );
      start(() => router.refresh());
    } catch {
      setNote("Couldn't fetch games. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  async function answer(enabled: boolean) {
    setAsked(true);
    try {
      await post("/api/sync", { action: enabled ? "enable" : "disable" });
      if (enabled) await fetchNow();
    } catch {
      setAsked(false);
      setNote("Couldn't save that setting. Try again.");
    }
  }

  return (
    <section aria-labelledby="inbox-heading">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 border-b border-line-strong pb-2">
        <h2 id="inbox-heading" className="text-h3">
          New games
          {inbox.total > 0 && <span className="ml-2 whitespace-nowrap font-sans text-small font-normal text-ink-soft">{inbox.total} not looked at</span>}
        </h2>
        <div className="flex items-center gap-3 whitespace-nowrap">
          {inbox.total > 0 && (
            <button
              type="button"
              className="text-small font-semibold text-ink-soft underline-offset-4 hover:text-ink hover:underline"
              onClick={async () => {
                try {
                  await post("/api/games/viewed", { all: true });
                  start(() => router.refresh());
                } catch {
                  setNote("Couldn't mark games as seen. Try again.");
                }
              }}
            >
              Mark all as seen
            </button>
          )}
          {sync.hasAccounts && (
            <button
              type="button"
              disabled={busy}
              onClick={fetchNow}
              className="inline-flex items-center gap-1.5 text-small font-semibold text-brass-text underline-offset-4 hover:underline disabled:opacity-60"
            >
              <RefreshCw aria-hidden className={`size-3.5 ${busy ? "animate-spin" : ""}`} />
              <span className="sm:hidden">{busy ? "Fetching…" : "Fetch"}</span>
              <span className="hidden sm:inline">{busy ? "Fetching…" : "Fetch new games"}</span>
            </button>
          )}
        </div>
      </div>

      {sync.mismatches && sync.mismatches.length > 0 && (
        <div role="alert" className="mt-3 flex items-start gap-2.5 rounded-2xl border border-inaccuracy/50 bg-inaccuracy-wash px-4 py-3 text-small text-ink sm:rounded-panel">
          <AlertTriangle aria-hidden className="mt-0.5 size-4 shrink-0 text-inaccuracy" />
          <div className="min-w-0 flex-1">
            {sync.mismatches.map((m) => (
              <p key={m.username}>{m.message}</p>
            ))}
            <p className="mt-1">
              <Link href="/settings#games-heading" className={link}>
                Review accounts in Settings →
              </Link>
            </p>
          </div>
        </div>
      )}

      {sync.hasAccounts && !asked && (
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-panel border border-line px-4 py-3">
          <p className="min-w-0 flex-1 text-small">Fetch your new games automatically every 2 hours?</p>
          <div className="flex gap-2">
            <Button variant="secondary" className="h-9" onClick={() => answer(true)}>
              Yes, fetch them
            </Button>
            <Button variant="quiet" className="h-9" onClick={() => answer(false)}>
              No, I&apos;ll fetch them
            </Button>
          </div>
        </div>
      )}

      {note && (
        <p role="status" className="mt-3 text-small text-ink-soft">
          {note}
        </p>
      )}

      {inbox.games.length > 0 ? (
        <>
          {/* The same rows as Recent games below (result, opponent and rating, your colour, time control, accuracy), with
              what the game gave your training at the end of each. Its story is on its review, and is the row's tooltip. */}
          <div className="mt-3">
            <RecentGamesTable
              caption="New games"
              rows={inbox.games.map((g) => ({
                id: g.id,
                outcome: g.outcome,
                opponent: g.opponent,
                rating: g.rating,
                colour: g.colour,
                time: g.time,
                about: `${g.opening ? `${g.opening}. ` : ""}${g.line}`,
                accuracy: g.accuracy,
                pending: g.pending,
                played: played[g.id] ?? "",
                playedAt: g.playedAt,
              }))}
              actions={(row) => {
                const g = inbox.games.find((x) => x.id === row.id);
                if (!g?.analysed) return null;
                return (
                  <span className="inline-flex items-center gap-3">
                    {g.fed.mistakeCards > 0 && (
                      <Link
                        href={`/train/mistakes?game=${encodeURIComponent(g.id)}`}
                        className={`${ROW_ACTION} text-small`}
                        title="Drill this game's mistakes right away"
                      >
                        {g.fed.mistakeCards} to fix
                      </Link>
                    )}
                    {g.fed.openingCardDue && (
                      <Link href="/train/openings" className={`${ROW_ACTION} text-small`} title="The opening move from this game is back in today's review">
                        Opening due
                      </Link>
                    )}
                    <Link href={`/games/${g.id}/first-look`} className={`${ROW_ACTION} text-small`} title="Say where the game turned before the engine tells you">
                      Own look
                    </Link>
                  </span>
                );
              }}
            />
          </div>
          {inbox.total > inbox.games.length && (
            <p className="py-2 text-small">
              <Link href="/games?new=1" className={link}>
                {inbox.total - inbox.games.length} more not looked at
              </Link>
            </p>
          )}
        </>
      ) : (
        <p className="mt-3 text-small text-ink-soft">
          {!sync.hasAccounts ? (
            <>
              <Link href="/games" className={link}>
                Connect Chess.com or Lichess
              </Link>{" "}
              and your new games arrive here, analyzed.
            </>
          ) : (
            <>
              <span className="sm:hidden">All caught up{sync.lastLabel ? ` · ${sync.lastLabel}` : ""}.</span>
              <span className="hidden sm:inline">
                You&apos;ve looked at all your games.
                {sync.lastLabel ? ` Last fetched ${sync.lastLabel}.` : ""}
              </span>
              {sync.enabled === false && (
                <>
                  {" "}
                  Fetching on open is off;{" "}
                  <Link href="/settings#games-heading" className={link}>
                    turn it on in Settings
                  </Link>
                  .
                </>
              )}
            </>
          )}
        </p>
      )}

      {sync.lastErrors.length > 0 && !note && <p className="mt-2 text-small text-ink-soft">Last fetch: {sync.lastErrors.join(" ")}</p>}
    </section>
  );
}

"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef } from "react";

/** Event sent after new games arrive, so screens that list games can refresh. */
export const SYNCED_EVENT = "outpost:synced";

/**
 * Sync on open (PLAN-3 phase 20): once per visit, if fetching is on and the
 * last fetch was a while ago, new games are fetched from your saved accounts
 * in the background. Nothing shows unless games arrive; Today then refreshes.
 */
export function AutoSync() {
  const router = useRouter();
  const pathname = usePathname();
  const started = useRef(false);
  const lastCheck = useRef(0);
  const where = useRef(pathname);
  useEffect(() => {
    where.current = pathname;
  }, [pathname]);

  useEffect(() => {
    const check = async () => {
      const now = Date.now();
      if (now - lastCheck.current < 60_000) return;
      lastCheck.current = now;
      try {
        const status = (await fetch("/api/sync").then((r) => r.json())) as { due?: boolean };
        if (!status.due) return;
        const r = (await fetch("/api/sync", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ action: "run" }),
        }).then((x) => x.json())) as { last?: { added: number } };
        if (r.last && r.last.added > 0) {
          window.dispatchEvent(new CustomEvent(SYNCED_EVENT, { detail: r.last }));
          if (where.current === "/" || where.current === "/games") router.refresh();
        }
      } catch {
        // Offline or the site is down: try again next time.
      }
    };
    // Wait a moment so the first screen loads before anything else; also re-check when returning to this tab after playing on Chess.com.
    const t = setTimeout(() => {
      if (started.current) return;
      started.current = true;
      void check();
    }, 1500);
    const onVisible = () => {
      if (document.visibilityState === "visible") void check();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    return () => {
      clearTimeout(t);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
    };
  }, [router]);

  return null;
}

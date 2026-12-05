"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef } from "react";

/** Event sent after new games arrive, so screens that list games can refresh. */
export const SYNCED_EVENT = "outpost:synced";

/**
 * Client sync companion: checks `/api/sync` on visit, when returning to an open tab,
 * and periodically while a tab stays open. If a scheduled fetch is due it triggers it;
 * if the Bastion host already synced in the background and new games arrived, it
 * notifies Today / Games to refresh automatically.
 */
export function AutoSync() {
  const router = useRouter();
  const pathname = usePathname();
  const started = useRef(false);
  const lastCheck = useRef(0);
  const lastSeenSyncAt = useRef<number | null>(null);
  const where = useRef(pathname);
  useEffect(() => {
    where.current = pathname;
  }, [pathname]);

  useEffect(() => {
    const notifyIfAdded = (last?: { added: number; at?: number } | null) => {
      if (!last || last.added <= 0) return;
      window.dispatchEvent(new CustomEvent(SYNCED_EVENT, { detail: last }));
      if (where.current === "/" || where.current === "/games") router.refresh();
    };

    const check = async () => {
      const now = Date.now();
      if (now - lastCheck.current < 60_000) return;
      lastCheck.current = now;
      try {
        const res = await fetch("/api/sync");
        if (!res.ok) return;
        const status = (await res.json()) as {
          due?: boolean;
          lastSyncAt?: number | null;
          last?: { added: number; at: number } | null;
        };
        // If the server background scheduler fetched new games while this tab stayed open, refresh the UI.
        if (
          typeof status.lastSyncAt === "number" &&
          lastSeenSyncAt.current !== null &&
          status.lastSyncAt > lastSeenSyncAt.current
        ) {
          lastSeenSyncAt.current = status.lastSyncAt;
          notifyIfAdded(status.last);
        } else if (typeof status.lastSyncAt === "number" && lastSeenSyncAt.current === null) {
          lastSeenSyncAt.current = status.lastSyncAt;
        }
        if (!status.due) return;
        const runRes = await fetch("/api/sync", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ action: "run" }),
        });
        if (!runRes.ok) return;
        const r = (await runRes.json()) as { lastSyncAt?: number | null; last?: { added: number; at: number } | null };
        if (typeof r.lastSyncAt === "number") lastSeenSyncAt.current = r.lastSyncAt;
        notifyIfAdded(r.last);
      } catch {
        // Offline or the site is down: try again next time.
      }
    };

    // Wait a moment so the first screen loads first; re-check when returning to the tab or every 15 min while left open.
    const t = setTimeout(() => {
      if (started.current) return;
      started.current = true;
      void check();
    }, 1500);
    const periodic = setInterval(() => {
      if (document.visibilityState === "visible") void check();
    }, 15 * 60_000);
    const onVisible = () => {
      if (document.visibilityState === "visible") void check();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    return () => {
      clearTimeout(t);
      clearInterval(periodic);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
    };
  }, [router]);

  return null;
}

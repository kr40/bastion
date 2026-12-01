"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { arrivedByLink, expectArrival, forgetCameFrom, noteCameFrom } from "@/lib/came-from";

/** How the page now on screen was reached: by a link in a page, by the browser's back or forward, or neither. */
let arrival: { by: "link" | "history"; to?: string } | null = null;

/**
 * Notes, for every page, the page whose link opened it (see came-from.ts). A link counts when it is in
 * the page itself: the menu, the search box and a shortcut are jumps, not steps, and so are the tabs
 * of a page (`data-tab`), which only turn it. A "back" link (`data-back`) is a step back, like the
 * browser's own button: it leaves what is noted as it was.
 */
export function TrailKeeper() {
  const pathname = usePathname();
  /** The address this component last saw: null until the first page has been seen. */
  const seen = useRef<string | null>(null);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || a.target === "_blank" || a.origin !== location.origin) return;
      if (a.pathname === location.pathname) return;
      if (a.dataset.back !== undefined) {
        arrival = { by: "history" };
        return;
      }
      if (a.dataset.tab !== undefined) return;
      if (!a.closest("main")) {
        // The menu: a jump. The page it opens has nowhere to go back to.
        forgetCameFrom(a.pathname);
        return;
      }
      // "Free pieces · Bastion": the page's own name is the part before the app's.
      noteCameFrom(a.pathname, location.pathname + location.search, document.title.split(" · ")[0].trim().slice(0, 60));
      arrival = { by: "link", to: a.pathname };
      expectArrival(a.pathname);
    };
    const onPop = () => {
      arrival = { by: "history" };
    };
    document.addEventListener("click", onClick, true);
    window.addEventListener("popstate", onPop);
    return () => {
      document.removeEventListener("click", onClick, true);
      window.removeEventListener("popstate", onPop);
    };
  }, []);

  useEffect(() => {
    // A page loaded afresh keeps what this browser tab had noted for it when it was reloaded, reached
    // by the browser's back or forward, or by a link followed a moment ago. Opened by its address, it
    // is a jump like any other. (The same address twice is no arrival at all: in development an
    // effect runs twice on a fresh page.)
    const was = seen.current;
    seen.current = pathname;
    if (was === pathname) return;
    if (was === null) {
      const how = (performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined)?.type;
      if (how !== "reload" && how !== "back_forward" && !arrivedByLink(pathname)) forgetCameFrom(pathname);
      return;
    }
    const how = arrival;
    arrival = null;
    if (how?.by === "history" || (how?.by === "link" && how.to === pathname)) return;
    forgetCameFrom(pathname);
  }, [pathname]);

  return null;
}

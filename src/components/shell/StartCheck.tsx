"use client";

import { useEffect } from "react";

const KEY = "outpost:started";

/**
 * After "Start again" (Settings), every browser that opens the app forgets what it kept on its own
 * (board, pieces, sounds, the menu, a game in progress), not only the one where the button was
 * pressed. The server says when the app was last started again; a browser that remembers another
 * time, or none while there has been one, clears its storage and loads the page afresh, once.
 */
export function StartCheck() {
  useEffect(() => {
    let live = true;
    fetch("/api/backup?what=started")
      .then((r) => (r.ok ? (r.json() as Promise<{ at: number }>) : null))
      .then((j) => {
        if (!live || !j) return;
        const at = String(j.at ?? 0);
        let mine: string | null = null;
        try {
          mine = localStorage.getItem(KEY);
        } catch {
          return;
        }
        // Never started again: nothing to forget. Just remember where things stand.
        if (mine === at) return;
        if (at === "0") return void localStorage.setItem(KEY, at);
        localStorage.clear();
        sessionStorage.clear();
        localStorage.setItem(KEY, at);
        window.location.reload();
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);
  return null;
}

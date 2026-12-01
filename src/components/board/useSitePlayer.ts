"use client";

import { useEffect, useState } from "react";

export interface SiteFace {
  name: string | null;
  title: string | null;
  country: string | null;
  avatar: string | null;
}

const found = new Map<string, SiteFace | null>();

/**
 * A Chess.com account's public picture, title and country, for the player bars of a game played
 * there. The app's server asks Chess.com once and keeps the answer; with the switch in Settings
 * off, or for an account with nothing to show, the bar carries the name alone.
 */
export function useSitePlayer(username: string | null | undefined, on = true): SiteFace | null {
  const key = on && username ? username.toLowerCase() : null;
  const [, setTick] = useState(0);
  useEffect(() => {
    if (!key || found.has(key)) return;
    let stopped = false;
    fetch(`/api/site?player=${encodeURIComponent(key)}`)
      .then((r) => (r.ok ? (r.json() as Promise<{ player: SiteFace | null }>) : { player: null }))
      .then((j) => {
        found.set(key, j.player ?? null);
        if (!stopped) setTick((n) => n + 1);
      })
      .catch(() => {});
    return () => {
      stopped = true;
    };
  }, [key]);
  return key ? (found.get(key) ?? null) : null;
}

"use client";

import { useEffect, useState } from "react";

export interface FideFace {
  title: string | null;
  fed: string | null;
  photo: string | null;
  photoCredit: string | null;
}

const found = new Map<string, FideFace | null>();

/**
 * A player's title and photograph from FIDE's list, by the name a game gives ("Carlsen, Magnus").
 * For games that are not yours (a master game, a game you watched): the app asks its own server,
 * which asks Lichess with the name and nothing else, and only when events from the internet are on
 * in Settings. A name FIDE doesn't know gives nothing, and the board shows the name alone.
 */
export function useFidePlayer(name: string | null | undefined, on = true): FideFace | null {
  const key = on && name && name.length > 3 ? name : null;
  const [, setTick] = useState(0);
  useEffect(() => {
    if (!key || found.has(key)) return;
    let stopped = false;
    fetch(`/api/watch?player=${encodeURIComponent(key)}`)
      .then((r) => (r.ok ? (r.json() as Promise<{ player: FideFace | null }>) : { player: null }))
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

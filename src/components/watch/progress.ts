"use client";

import { useSyncExternalStore } from "react";

/**
 * Where you are in the videos you have watched in the app, kept on this device: for each video the
 * second you had reached and its length. A video carries on from there when it is opened again, a
 * series knows which of its videos are watched and opens at the first that isn't, and the lists mark
 * what is done. (The app's player is YouTube's own, opened signed out, so YouTube keeps none of this.)
 */

export interface Progress {
  /** The second reached, and the video's length in seconds (0 until YouTube has said). */
  t: number;
  d: number;
  /** When it was last watched. */
  at: number;
}

const KEY = "watched:";
const listeners = new Set<() => void>();
/** Counted up at every save, so a list that shows progress is drawn again. */
let version = 0;

export function readProgress(id: string): Progress | null {
  try {
    const p = JSON.parse(localStorage.getItem(KEY + id) ?? "null") as Progress | null;
    return p && typeof p.t === "number" && typeof p.d === "number" ? p : null;
  } catch {
    return null;
  }
}

export function saveProgress(id: string, t: number, d: number) {
  if (!Number.isFinite(t) || t < 0) return;
  try {
    localStorage.setItem(KEY + id, JSON.stringify({ t: Math.floor(t), d: Math.floor(d || 0), at: Date.now() }));
  } catch {}
  version++;
  listeners.forEach((l) => l());
}

/** Watched: all but the last stretch of it (the credits, the "thanks for watching"). */
export const watched = (p: Progress | null) => !!p && p.d > 0 && p.t >= Math.max(p.d * 0.92, p.d - 60);
/** The share watched, 0 to 1; 0 when the length isn't known. */
export const share = (p: Progress | null) => (p && p.d > 0 ? Math.min(1, p.t / p.d) : 0);
/** The second to carry on from: a little before where you stopped; nothing for a video barely begun or already finished. */
export const resumeAt = (p: Progress | null) => (p && p.t > 20 && !watched(p) ? Math.max(0, p.t - 4) : 0);

/** "12:34" or "1:02:03". */
export function clock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const [h, m, r] = [Math.floor(s / 3600), Math.floor((s % 3600) / 60), s % 60];
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}` : `${m}:${String(r).padStart(2, "0")}`;
}

/** Draws again whenever some video's progress is saved. Read the progress with `readProgress` after calling it. */
export function useProgressVersion(): number {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => version,
    () => 0,
  );
}

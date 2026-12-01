"use client";

import { useEffect, useSyncExternalStore } from "react";
import type { ScreenContext } from "./types";

/**
 * The screen context the coach sees: each board screen publishes what's on
 * it, the Ask coach panel reads it. One value at a time, last writer wins.
 */
let current: ScreenContext | null = null;
const listeners = new Set<() => void>();

function set(next: ScreenContext | null) {
  current = next;
  for (const l of listeners) l();
}

export function useScreenContext(): ScreenContext | null {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => current,
    () => null,
  );
}

/** Publishes this screen's context while it's mounted. Pass null to publish nothing. */
export function useCoachScreen(ctx: ScreenContext | null) {
  const key = ctx ? JSON.stringify(ctx) : "";
  useEffect(() => {
    if (!key) return;
    set(JSON.parse(key) as ScreenContext);
    return () => {
      if (current && JSON.stringify(current) === key) set(null);
    };
  }, [key]);
}

let available: Promise<boolean> | null = null;
let known: boolean | null = null;
const availListeners = new Set<() => void>();

function load() {
  available = fetch("/api/coach")
    .then((r) => r.json())
    .then((j: { available?: boolean }) => !!j.available)
    .catch(() => false);
  void available.then((v) => {
    known = v;
    for (const x of availListeners) x();
  });
}

/** Whether the coach has a key. Null while loading. */
export function useCoachAvailable(): boolean | null {
  return useSyncExternalStore(
    (l) => {
      availListeners.add(l);
      if (!available) load();
      return () => availListeners.delete(l);
    },
    () => known,
    () => null,
  );
}

/** Call after the key changes in Settings, so the coach appears or disappears straight away. */
export function refreshCoachAvailable() {
  load();
}

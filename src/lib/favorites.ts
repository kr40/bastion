"use client";

import { useSyncExternalStore } from "react";
import { pinnableByHref } from "@/components/shell/nav";

const KEY = "outpost.menu.favorites";
const EMPTY: readonly string[] = [];
const listeners = new Set<() => void>();
let cachedRaw: string | null = null;
let cachedVal: readonly string[] = EMPTY;

function readFavorites(): readonly string[] {
  if (typeof window === "undefined") return EMPTY;
  try {
    const raw = localStorage.getItem(KEY);
    if (raw === cachedRaw) return cachedVal;
    cachedRaw = raw;
    if (!raw) {
      cachedVal = EMPTY;
      return cachedVal;
    }
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      cachedVal = EMPTY;
      return cachedVal;
    }
    const seen = new Set<string>();
    const valid: string[] = [];
    for (const x of parsed) {
      if (typeof x === "string" && !seen.has(x) && pinnableByHref(x)) {
        seen.add(x);
        valid.push(x);
      }
    }
    cachedVal = valid;
    return cachedVal;
  } catch {
    return EMPTY;
  }
}

function writeFavorites(next: string[]) {
  if (typeof window === "undefined") return;
  try {
    const raw = JSON.stringify(next);
    localStorage.setItem(KEY, raw);
    cachedRaw = raw;
    cachedVal = next;
  } catch {}
  listeners.forEach((l) => l());
}

function subscribe(fn: () => void) {
  listeners.add(fn);
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY) fn();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(fn);
    window.removeEventListener("storage", onStorage);
  };
}

/** Ordered list of pinned left-menu hrefs, synced live across tabs and between the sidebar and Settings. */
export function useMenuFavorites(): readonly string[] {
  return useSyncExternalStore(subscribe, readFavorites, () => EMPTY);
}

export function toggleMenuFavorite(href: string) {
  if (!pinnableByHref(href)) return;
  const cur = readFavorites();
  const next = cur.includes(href) ? cur.filter((x) => x !== href) : [...cur, href];
  writeFavorites(next);
}

export function moveMenuFavorite(href: string, dir: -1 | 1) {
  const cur = [...readFavorites()];
  const i = cur.indexOf(href);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= cur.length) return;
  [cur[i], cur[j]] = [cur[j], cur[i]];
  writeFavorites(cur);
}

export function clearMenuFavorites() {
  writeFavorites([]);
}

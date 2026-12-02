"use client";

import { useSyncExternalStore } from "react";

/** Small per-device preferences kept in localStorage. Every access is guarded. */
const DEFAULTS = {
  sound: true,
  engine: true,
  /** Dots on the squares a picked-up piece can go to. */
  legalDots: true,
  /** The last move and a king in check shown on the board. */
  highlights: true,
  /** Promote straight to a queen without asking. */
  autoQueen: false,
  /** Queue a move while the opponent is thinking. */
  premoves: true,
  /** After a puzzle is solved, the next one comes without a click. */
  puzzleNext: false,
  /** Show a collapsible Favorites dropdown at the top of the left menu and star buttons to pin items. */
  menuFavorites: true,
} as const;
export type PrefKey = keyof typeof DEFAULTS;

const listeners = new Set<() => void>();

export function getPref(key: PrefKey): boolean {
  try {
    const v = localStorage.getItem(`pref:${key}`);
    return v === null ? DEFAULTS[key] : v === "1";
  } catch {
    return DEFAULTS[key];
  }
}

export function setPref(key: PrefKey, value: boolean) {
  try {
    localStorage.setItem(`pref:${key}`, value ? "1" : "0");
  } catch {}
  listeners.forEach((l) => l());
}

function subscribe(fn: () => void) {
  listeners.add(fn);
  const onStorage = (e: StorageEvent) => (e.key?.startsWith("pref:") || e.key?.startsWith("choice:")) && fn();
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(fn);
    window.removeEventListener("storage", onStorage);
  };
}

export function usePref(key: PrefKey): [boolean, (v: boolean) => void] {
  const value = useSyncExternalStore(
    subscribe,
    () => getPref(key),
    () => DEFAULTS[key],
  );
  return [value, (v) => setPref(key, v)];
}

/**
 * Choices with more than two values. The ones CSS needs (board colours, piece
 * set, board size) are mirrored onto <html> as data attributes; an inline
 * script in the layout sets them before first paint.
 */
export const CHOICES = {
  board: ["green", "walnut", "slate", "marble", "plum", "tournament", "midnight", "wood", "clay", "sand", "ice", "newsprint", "contrast", "custom"],
  /** "custom" is the set in data/themes/pieces on this computer. */
  pieces: ["cburnett", "merida", "alpha", "staunty", "maestro", "chessnut", "mpchess", "pixel", "cardinal", "california", "gioco", "tatiana", "fresca", "dubrovny", "governor", "kosal", "fantasy", "celtic", "horsey", "caliente", "custom"],
  boardSize: ["fit", "large", "medium", "small", "custom"],
  coordinates: ["outside", "inside", "off"],
  animation: ["normal", "fast", "slow", "off"],
  /** "soft" is the default; "sfx" is a recorded set; "custom" plays the files in data/themes/sounds on this computer. */
  soundStyle: ["soft", "wood", "felt", "glass", "digital", "sfx", "custom"],
  notation: ["letters", "figurine"],
  /** The menu at the side: full, or a narrow rail of icons. "auto" is full on a wide window and narrow under 1280 pixels. */
  rail: ["auto", "narrow", "wide"],
  /** The menu's length: legacy key kept for compatibility; see `experience`. */
  tools: ["short", "all"],
  /** Two tailored experiences on the same data: "learner" (up to ~1200 ELO) and "advanced" (1200+ ELO). */
  experience: ["learner", "advanced"],
  /** The interface's colour family, in light and in dark. */
  tint: ["green", "slate", "graphite", "walnut", "plum"],
  /** The face the text is set in. Geist is the default; moves, clocks and evaluations are always in JetBrains Mono. */
  font: ["geist", "atkinson", "inter", "plex", "source", "system"],
  /** Headings and big numbers: the same face as the text (the default), or the serif the app began with. */
  headings: ["sans", "serif"],
  /** The size of text and spacing: "auto" is normal, and a little larger on a very wide screen. */
  scale: ["auto", "90", "100", "110", "125"],
} as const;
export type ChoiceKey = keyof typeof CHOICES;
export type Choice<K extends ChoiceKey> = (typeof CHOICES)[K][number];

export function getChoice<K extends ChoiceKey>(key: K): Choice<K> {
  try {
    const v = localStorage.getItem(`choice:${key}`);
    if (v && (CHOICES[key] as readonly string[]).includes(v)) return v as Choice<K>;
  } catch {}
  return CHOICES[key][0];
}

export function setChoice<K extends ChoiceKey>(key: K, value: Choice<K>) {
  try {
    localStorage.setItem(`choice:${key}`, value);
    document.documentElement.dataset[key] = value;
  } catch {}
  if (key === "tint" && typeof document !== "undefined") {
    requestAnimationFrame(() => {
      const color = getComputedStyle(document.documentElement).getPropertyValue("--paper").trim();
      if (!color) return;
      let meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]:not([media])');
      if (!meta) {
        meta = document.createElement("meta");
        meta.name = "theme-color";
        document.head.appendChild(meta);
      }
      meta.content = color;
    });
  }
  listeners.forEach((l) => l());
}

export function useChoice<K extends ChoiceKey>(key: K): [Choice<K>, (v: Choice<K>) => void] {
  const value = useSyncExternalStore(
    subscribe,
    () => getChoice(key),
    () => CHOICES[key][0] as Choice<K>,
  );
  return [value, (v) => setChoice(key, v)];
}

/** Current experience mode ("learner" for <1200 ELO, "advanced" for 1200+ ELO). */
export function useExperience() {
  const [mode, setMode] = useChoice("experience");
  return {
    mode,
    isLearner: mode === "learner",
    isAdvanced: mode === "advanced",
    setMode,
  };
}

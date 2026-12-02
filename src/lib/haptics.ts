"use client";

import { getPref } from "./prefs";

export type HapticKind = "tap" | "move" | "capture" | "check" | "solved" | "error";

const PATTERN: Record<HapticKind, number | number[]> = {
  tap: 6,
  move: 8,
  capture: 16,
  check: [14, 28, 16],
  solved: [10, 36, 18],
  error: [20, 28, 20],
};

/**
 * Subtle Material tactile haptics for mobile touch devices.
 * Respects the user's sound preference and silently no-ops where unsupported.
 */
export function haptic(kind: HapticKind) {
  if (typeof window === "undefined" || typeof navigator === "undefined") return;
  if (typeof navigator.vibrate !== "function") return;
  if (!getPref("sound")) return;
  // Only vibrate on coarse-pointer (touch) devices so desktop browsers ignore it.
  if (typeof window.matchMedia === "function" && !window.matchMedia("(pointer: coarse)").matches) return;
  try {
    navigator.vibrate(PATTERN[kind]);
  } catch {
    // Ignore blocked vibration before first user gesture.
  }
}

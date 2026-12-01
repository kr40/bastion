"use client";

/** App-wide overlays any button can open: the command palette and the shortcut sheet. */
export const OPEN_PALETTE = "outpost:palette";
export const OPEN_SHORTCUTS = "outpost:shortcuts";

export const openPalette = () => window.dispatchEvent(new Event(OPEN_PALETTE));
export const openShortcuts = () => window.dispatchEvent(new Event(OPEN_SHORTCUTS));

/** True when a key press belongs to a text field, so page shortcuts should leave it alone. */
export function typingInto(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
}

/** True when a key press belongs to a video/audio player or fullscreen media view. */
export function inMedia(target: EventTarget | null): boolean {
  if (typeof document !== "undefined" && document.fullscreenElement) return true;
  if (!(target instanceof HTMLElement)) return false;
  return target.tagName === "VIDEO" || target.tagName === "AUDIO" || Boolean(target.closest("video, audio"));
}

/** True while a dialog (palette, shortcut sheet, coach) is open, so board shortcuts pause. */
export function dialogOpen(): boolean {
  return !!document.querySelector('[aria-modal="true"]');
}

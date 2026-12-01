/**
 * Where you came from. The "back" link at the top of a screen follows one rule everywhere: it goes to
 * the page whose link brought you here, and says that page's name. A screen reached another way (the
 * menu, search, a shortcut, its address) has no such page, and its back link goes to the page that
 * lists it. Kept for this browser tab only (sessionStorage), keyed by the address arrived at.
 */

const KEY = "came-from";
const MAX = 40;
const listeners = new Set<() => void>();

function read(): Record<string, string> {
  try {
    return JSON.parse(sessionStorage.getItem(KEY) ?? "{}") as Record<string, string>;
  } catch {
    return {};
  }
}

function write(all: Record<string, string>) {
  try {
    // The oldest go first: an object keeps the order its keys were added in.
    const keys = Object.keys(all);
    for (const k of keys.slice(0, Math.max(0, keys.length - MAX))) delete all[k];
    sessionStorage.setItem(KEY, JSON.stringify(all));
  } catch {}
  listeners.forEach((l) => l());
}

/**
 * A link on `from` (an address with its question mark and what follows) was followed to the page `to`.
 * `title` is what that page calls itself, for a page the menu has no name for (a lesson, a game).
 */
export function noteCameFrom(to: string, from: string, title = "") {
  const all = read();
  delete all[to];
  all[to] = title ? `${from}\t${title}` : from;
  write(all);
}

/** The page was reached another way: it has no page to go back to. */
export function forgetCameFrom(to: string) {
  const all = read();
  if (!(to in all)) return;
  delete all[to];
  write(all);
}

/** The address a page was reached from, if a link brought you to it; after a tab character, that page's own title. */
export function cameFrom(pathname: string): string | null {
  return read()[pathname] ?? null;
}

const PENDING = "came-from:pending";

/** A link has just been followed to `to`: a page that loads afresh because of it is not a jump. */
export function expectArrival(to: string) {
  try {
    sessionStorage.setItem(PENDING, JSON.stringify({ to, at: Date.now() }));
  } catch {}
}

/** Whether the page now loading afresh was reached by a link followed a moment ago. */
export function arrivedByLink(pathname: string): boolean {
  try {
    const p = JSON.parse(sessionStorage.getItem(PENDING) ?? "null") as { to: string; at: number } | null;
    sessionStorage.removeItem(PENDING);
    return !!p && p.to === pathname && Date.now() - p.at < 15_000;
  } catch {
    return false;
  }
}

export function subscribeCameFrom(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export type Back = { href: string; label: string };

/**
 * Where "back" goes when a game was opened from another screen (the address says so with ?from=):
 * only the app's own Watch, analysis and database pages, never an address someone else could have
 * written into a link.
 */
export function backFrom(from: string | null | undefined): Back | undefined {
  if (!from || !/^\/(watch|analysis|games\/databases)([/?]|$)/.test(from) || from.includes("//")) return undefined;
  return { href: from, label: from.startsWith("/watch") ? "Back to the event" : from.startsWith("/analysis") ? "Analysis board" : "Back to the database" };
}

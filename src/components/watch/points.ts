import type { Color } from "@/lib/chess/types";

/**
 * The colours of a side's clock wherever an event's games are listed: light for White and dark for
 * Black, the same as the clocks on a game's own page. A clock is the one thing drawn in a side's
 * colour; a result is not (the owner tried it, 24 November 2026: the boxes were small and a draw hard
 * to read), so which side is which is said in words or by a small letter.
 */
export const SIDE: Record<Color, string> = {
  white: "bg-[#f4f1e8] text-[#1d211f]",
  black: "bg-[#1d211f] text-[#f4f1e8] ring-1 ring-line-strong",
};

export { resultPill } from "@/components/ui/result-pill";

/** The two points of a finished game by its result, White's first; nothing for a game not finished. */
export const POINTS: Record<string, [string, string] | undefined> = { "1-0": ["1", "0"], "0-1": ["0", "1"], "1/2-1/2": ["½", "½"], "½-½": ["½", "½"] };

import type { Color } from "@/lib/chess/types";

/** "1-0", "0-1" or "1/2-1/2" from the ways a result is written; null for a game not finished. */
export function resultCode(result: string | null | undefined): "1-0" | "0-1" | "1/2-1/2" | null {
  const r = (result ?? "").trim();
  if (r === "1-0" || r === "0-1") return r;
  if (r === "1/2-1/2" || r === "\u00bd-\u00bd" || r === "draw") return "1/2-1/2";
  return null;
}

/**
 * How a finished game is said over its board: the score and who won. For a game of your own, "You won";
 * for anyone else's, the winner's name (family name first as broadcasts give it, cut at the comma).
 */
export function resultOverlay(result: string | null | undefined, names: { white: string; black: string }, you?: Color | null, how?: string | null): { score: string; words: string } | null {
  const code = resultCode(result);
  if (!code) return null;
  const tail = how ? `, ${how.charAt(0).toLowerCase()}${how.slice(1).replace(/\.$/, "")}` : "";
  if (code === "1/2-1/2") return { score: "\u00bd\u2013\u00bd", words: `Draw${tail}` };
  const winner: Color = code === "1-0" ? "white" : "black";
  const short = (n: string) => n.split(",")[0].trim() || (winner === "white" ? "White" : "Black");
  const words = you ? (you === winner ? "You won" : "You lost") : `${short(names[winner])} won`;
  return { score: code === "1-0" ? "1\u20130" : "0\u20131", words: `${words}${tail}` };
}

/** The title of every game screen: "White vs Black". */
export const vsTitle = (white: string | null | undefined, black: string | null | undefined) => `${white || "White"} vs ${black || "Black"}`;

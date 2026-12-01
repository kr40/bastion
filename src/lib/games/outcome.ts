import type { Color } from "@/lib/chess/types";

export type Outcome = "win" | "loss" | "draw";

/**
 * How a game went for you, from its PGN result. Null when the game has no
 * result ("*": unfinished or abandoned) or you weren't one of the players, so
 * it's never counted as a win or a loss.
 */
export function outcomeOf(result: string, you: Color | null | undefined): Outcome | null {
  if (!you) return null;
  if (result === "1/2-1/2") return "draw";
  if (result === "1-0") return you === "white" ? "win" : "loss";
  if (result === "0-1") return you === "black" ? "win" : "loss";
  return null;
}

export const DAY_MS = 86_400_000;

/**
 * How many calendar days ago a date was, in local time: 0 for today, 1 for
 * yesterday. A game from late last night is "yesterday" at 1am, however few
 * hours have passed.
 */
export function calendarDaysAgo(d: Date, now = new Date()): number {
  const day = (x: Date) => Date.UTC(x.getFullYear(), x.getMonth(), x.getDate());
  return Math.round((day(now) - day(d)) / DAY_MS);
}

/** Friendly relative day label ("Today", "Yesterday", weekday, or "Nov 28"). */
export function formatDayLabel(d: Date | string | null | undefined, { longMonth = false }: { longMonth?: boolean } = {}): string {
  if (!d) return "";
  const date = typeof d === "string" ? new Date(d) : d;
  if (Number.isNaN(date.getTime())) return "";
  const days = calendarDaysAgo(date);
  if (days < 1) return "Today";
  if (days < 2) return "Yesterday";
  if (days < 7) return date.toLocaleDateString("en-US", { weekday: "long" });
  return date.toLocaleDateString("en-US", {
    month: longMonth ? "long" : "short",
    day: "numeric",
    year: days > 300 ? "numeric" : undefined,
  });
}

/** "3 games", "1 loss". */
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

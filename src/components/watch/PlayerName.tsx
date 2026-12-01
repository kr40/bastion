import { flagOf } from "@/lib/flags";

/** A federation's flag, small; an empty place of the same width when there is none, so names in a column stay in line. */
export function Flag({ fed, size = "small" }: { fed: string | null | undefined; size?: "small" | "medium" }) {
  const src = flagOf(fed ?? null);
  const box = size === "medium" ? "h-3.5 w-5" : "h-3 w-[1.125rem]";
  // eslint-disable-next-line @next/next/no-img-element -- a small local flag
  return src ? <img src={src} alt={fed ?? ""} title={fed ?? ""} className={`${box} shrink-0 rounded-[2px] object-cover ring-1 ring-line`} /> : <span className={`${box.split(" ")[1]} shrink-0`} />;
}

/**
 * A player's name with the title before it (GM, IM, FM, WGM...) in the accent colour, as on a game's
 * own board. One component for every list of an event (the boards, the pairings, the results, the
 * standings, the crosstable, the tree), so a title is never coloured in one and plain or missing in
 * another.
 */
export function PlayerName({ name, title, strong = false, className = "" }: { name: string; title?: string | null; strong?: boolean; className?: string }) {
  return (
    <span className={`min-w-0 truncate ${strong ? "font-bold text-ink" : ""} ${className}`}>
      {title && <span className="mr-1 font-semibold text-brass-text">{title}</span>}
      {name}
    </span>
  );
}

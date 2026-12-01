import type { GameFact } from "@/lib/games/facts";

const PILL = {
  good: "bg-good-wash text-good",
  bad: "bg-blunder-wash text-blunder",
  draw: "bg-surface-sunk text-ink",
} as const;

/**
 * The facts of a game under its title (who won and how, when and where, the time control, each
 * player's rating), each one set apart by a hairline, with the result as a small coloured tag and the
 * ratings in bold. As one sentence ("You drew. Friday on Chess.com, Blitz 3+0. You played White (650)
 * against 613. Draw by repetition.") they could not be picked out at a glance.
 */
export function GameFacts({ facts }: { facts: GameFact[] }) {
  return (
    // Every fact has a hairline at its left, and the row is pulled left by that much inside a box that
    // cuts it off: so the first fact of each line has no line before it, also when the row wraps.
    <span className="block overflow-hidden">
      <span className="-ml-[calc(0.75rem+1px)] flex flex-wrap items-center gap-y-1.5">
      {facts.map((f, i) => (
        <span key={i} className="inline-flex items-center gap-1.5 whitespace-nowrap border-l border-line-strong pl-3 pr-3">
          {f.pill && <span className={`rounded-full px-2 py-0.5 text-caption font-semibold ${PILL[f.tone ?? "draw"]}`}>{f.pill}</span>}
          {f.text && <span>{f.text}</span>}
          {f.strong && <span className="chess-mono font-semibold text-ink">{f.strong}</span>}
        </span>
      ))}
      </span>
    </span>
  );
}

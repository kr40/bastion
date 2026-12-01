/**
 * What an event is, under its name: each fact with a small word saying what it is (Dates, Place,
 * Format, Time control, Rounds, Top players), set apart by hairlines like the facts of a game. As a
 * bare run of values ("20 November to 26 November, Marbella, Spain, 90 min / 40 moves + 30 min") it
 * was left to the reader to work out which was which.
 */
export function EventFacts({ facts }: { facts: { label: string; value: string | null | undefined; title?: string }[] }) {
  const shown = facts.filter((f) => f.value);
  if (shown.length === 0) return null;
  return (
    // Every fact has a hairline at its left, and the row is pulled left by that much inside a box that
    // cuts it off: the first fact of each line has no line before it, also when the row wraps.
    <dl className="mt-2 overflow-hidden text-small">
      <div className="-ml-[calc(0.75rem+1px)] flex flex-wrap items-baseline gap-y-1.5">
        {shown.map((f) => (
          <div key={f.label} title={f.title} className="flex max-w-full items-baseline gap-1.5 border-l border-line-strong pl-3 pr-3">
            <dt className="shrink-0 text-caption text-ink-soft">{f.label}</dt>
            <dd className="min-w-0 font-semibold text-ink">{f.value}</dd>
          </div>
        ))}
      </div>
    </dl>
  );
}

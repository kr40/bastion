/**
 * The line above a rating chart (Insights, Progress): the rating now, the best, and which games both
 * are counted over. The chart under it is drawn from the same games, so its highest point is the best
 * named here.
 */
export function RatingLine({ r }: { r: { now: number; peak: number; peakDate: string; skipped: number } }) {
  return (
    <>
      <span className="tabular font-display text-h3 leading-tight text-ink">{r.now}</span> now, best <span className="tabular font-semibold text-ink">{r.peak}</span> in{" "}
      {new Date(r.peakDate).toLocaleDateString("en-GB", { month: "long", year: "numeric" })}
      <span className="mt-0.5 block text-caption">
        All time
        {r.skipped > 0 ? `, after your first ${r.skipped} games: those start from the site's set rating, so they are in neither the best nor the chart` : ""}.
      </span>
    </>
  );
}

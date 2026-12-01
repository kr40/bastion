/**
 * Each side's accuracy on one line under the engine's lines: White's at the left beside a white
 * square, Black's at the right beside a black one. The same line on every game screen: a game being
 * watched shows it over the moves scored so far, a reviewed game shows the review's own numbers.
 */
export function AccuracyRow({
  white,
  black,
  label = "Accuracy",
  digits = 1,
  title,
}: {
  white: number | null;
  black: number | null;
  /** "Accuracy so far" while the game is being played. */
  label?: string;
  /** Decimal places: a review's accuracy is a whole number. */
  digits?: number;
  title?: string;
}) {
  const value = { white, black };
  return (
    <div className="mt-2 grid grid-cols-[1fr_auto_1fr] items-center gap-2 border-t border-line pt-2" title={title}>
      {(["white", "black"] as const).map((c) => (
        <span key={c} className={`flex items-baseline gap-2 ${c === "black" ? "order-3 justify-end" : ""}`}>
          <span
            aria-hidden
            className="size-2.5 shrink-0 self-center rounded-[2px] border border-line-strong"
            style={{ background: c === "white" ? "var(--eval-white)" : "var(--eval-black)" }}
          />
          <span className="tabular text-body font-semibold">{value[c] === null ? "–" : value[c]!.toFixed(digits)}</span>
          <span className="sr-only">{c === "white" ? "White's" : "Black's"} accuracy</span>
        </span>
      ))}
      <span className="order-2 text-caption text-ink-soft">{label}</span>
    </div>
  );
}

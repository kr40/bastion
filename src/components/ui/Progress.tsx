import type { ReactNode } from "react";

/**
 * Numbers drawn instead of written (PLAN-5 part B). Every one takes a `label`: the sentence a screen
 * reader hears ("3 of 5 done"), since the picture alone says nothing to it. Colour is never the only
 * signal: a finished mark is filled and one still to do is hollow.
 */

/**
 * `brass` is progress (the accent); `ink` is a plain count that is neither good nor bad, so that a
 * bar of mistakes doesn't wear the colour of the links beside it; the rest say how good or bad.
 */
type Tone = "brass" | "ink" | "good" | "inaccuracy" | "mistake" | "bad";
const FILL: Record<Tone, string> = { brass: "bg-brass", ink: "bg-ink-soft", good: "bg-good", inaccuracy: "bg-inaccuracy", mistake: "bg-mistake", bad: "bg-blunder" };
const STROKE: Record<Tone, string> = { brass: "var(--brass)", ink: "var(--ink-soft)", good: "var(--good)", inaccuracy: "var(--inaccuracy)", mistake: "var(--mistake)", bad: "var(--blunder)" };

/**
 * A few things to do, as dots: filled when done, hollow when not, ringed for the one you are on.
 * `results` colours finished dots as right or wrong (a round of questions). More than ten becomes a bar.
 */
export function ProgressDots({
  done,
  total,
  results,
  current,
  label,
  className = "",
}: {
  done: number;
  total: number;
  /** The outcome of each finished item, in order: true right, false wrong. */
  results?: boolean[];
  /** The item in progress (0-based), ringed. */
  current?: number;
  label: string;
  className?: string;
}) {
  if (total > 10) return <ProgressBar done={done} total={total} label={label} className={className} />;
  return (
    <span role="img" aria-label={label} title={label} className={`inline-flex shrink-0 items-center gap-1 ${className}`}>
      {Array.from({ length: Math.max(0, total) }, (_, i) => {
        const finished = i < done;
        const outcome = results?.[i];
        const colour = finished ? (outcome === undefined ? STROKE.brass : outcome ? STROKE.good : STROKE.bad) : i === current ? STROKE.brass : "var(--line-strong)";
        // Drawn as a circle, not a box with a rounded border: a hairline border on a few pixels has ragged edges when the page is scaled.
        return (
          <svg key={i} aria-hidden viewBox="0 0 12 12" className="size-[0.625rem] shrink-0">
            <circle cx="6" cy="6" r={finished ? 5.25 : 4.5} fill={finished ? colour : "none"} stroke={colour} strokeWidth={finished ? 0 : i === current ? 2.25 : 1.5} />
          </svg>
        );
      })}
    </span>
  );
}

/** A thin bar for progress through many things, with the count at its end when asked for. */
export function ProgressBar({
  done,
  total,
  label,
  count = false,
  tone = "brass",
  className = "",
}: {
  done: number;
  total: number;
  label: string;
  /** Write "3/20" after the bar. */
  count?: boolean;
  tone?: Tone;
  className?: string;
}) {
  const share = total > 0 ? Math.min(1, Math.max(0, done / total)) : 0;
  return (
    <span className={`inline-flex min-w-0 items-center gap-2 ${className}`}>
      {/* No clipping: the track and the fill each have their own round ends, which stay smooth where a clipped corner doesn't. */}
      <span role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={total} aria-valuenow={Math.min(done, total)} title={label} className="block h-[0.4375rem] min-w-12 flex-1 rounded-full bg-line">
        {/* A started bar always shows a sliver, so one of two hundred doesn't look like none. */}
        <span className={`block h-full rounded-full ${FILL[tone]}`} style={{ width: share === 0 ? 0 : `max(4px, ${share * 100}%)` }} />
      </span>
      {count && (
        <span aria-hidden className="tabular min-w-[2.75rem] shrink-0 whitespace-nowrap text-right text-caption text-ink-soft">
          {done}/{total}
        </span>
      )}
    </span>
  );
}

/** A small ring with the percentage inside: a milestone's checklist, a course on a card. */
export function ProgressRing({ percent, label, size = 44, tone = "brass", children }: { percent: number; label: string; size?: number; tone?: Tone; children?: ReactNode }) {
  const p = Math.min(100, Math.max(0, percent));
  const stroke = 4;
  const r = (size - stroke) / 2;
  const around = 2 * Math.PI * r;
  return (
    <span role="img" aria-label={label} title={label} className="relative inline-grid shrink-0 place-items-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--line)" strokeWidth={stroke} />
        {p > 0 && <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={STROKE[tone]} strokeWidth={stroke} strokeLinecap="round" strokeDasharray={`${(p / 100) * around} ${around}`} />}
      </svg>
      <span aria-hidden className="tabular absolute text-[0.6875rem] font-semibold leading-none text-ink">
        {children ?? `${Math.round(p)}%`}
      </span>
    </span>
  );
}

/** A handful of things that are each passed or not: "1 of 3 skill tests passed". */
export function Pips({ on, total, label, className = "" }: { on: number; total: number; label: string; className?: string }) {
  return (
    <span role="img" aria-label={label} title={label} className={`inline-flex shrink-0 items-center gap-1 ${className}`}>
      {Array.from({ length: Math.max(0, total) }, (_, i) => (
        <svg key={i} aria-hidden viewBox="0 0 12 12" className="size-3 shrink-0">
          <rect x="2.4" y="2.4" width="7.2" height="7.2" rx="1.2" transform="rotate(45 6 6)" fill={i < on ? "var(--good)" : "none"} stroke={i < on ? "var(--good)" : "var(--line-strong)"} strokeWidth="1.5" />
        </svg>
      ))}
    </span>
  );
}

/**
 * One bar with a part of it filled: a share of a whole ("501 of 1,541 mistakes"), or a score out of 100.
 * With `count` the two numbers are written after it ("501/1,541"): a bar by itself doesn't say what it measures.
 */
export function ShareBar({ part, whole, label, tone = "brass", count = false, className = "" }: { part: number; whole: number; label: string; tone?: Tone; count?: boolean; className?: string }) {
  const share = whole > 0 ? Math.min(1, Math.max(0, part / whole)) : 0;
  const bar = (
    <span role="img" aria-label={label} title={label} className={`block h-[0.4375rem] rounded-full bg-line ${count ? "min-w-12 flex-1" : className}`}>
      <span aria-hidden className={`block h-full rounded-full ${FILL[tone]}`} style={{ width: share === 0 ? 0 : `max(4px, ${share * 100}%)` }} />
    </span>
  );
  if (!count) return bar;
  return (
    <span className={`flex items-center gap-2 ${className}`}>
      {bar}
      {/* As wide as the largest count it can show, so the bars of a column of rows all end at the same place. */}
      <span aria-hidden className="tabular shrink-0 text-right text-caption text-ink-soft" style={{ minWidth: `${2 * whole.toLocaleString("en-GB").length + 1}ch` }}>
        {part.toLocaleString("en-GB")}/{whole.toLocaleString("en-GB")}
      </span>
    </span>
  );
}

import { CheckCircle2, Circle } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { ButtonLink } from "./Button";
import { Why } from "./More";
import { ProgressBar } from "./Progress";

/**
 * The parts of a list page (PLAN-5 part B): a group of things to open, and one row of it.
 * Every list of lessons, exercises or chapters is built from these, so a row is the same
 * everywhere: a mark for its state, its name, and its progress or kind at the right. The
 * sentence about a row is its tooltip (and what a screen reader hears after the name); the
 * sentence about a group opens from the "?" beside its heading.
 */
export function ListSection({
  id,
  title,
  done,
  total,
  about,
  aside,
  className = "",
  children,
}: {
  id: string;
  title: ReactNode;
  /** How many of the group are finished, drawn with the count beside it. Left out when there is nothing to count. */
  done?: number;
  total?: number;
  /** What the group is: opens from the "?" after the heading. */
  about?: ReactNode;
  /** A few words after the heading ("your milestone now"). */
  aside?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={id} className={className}>
      <div className="flex items-start justify-between gap-x-6">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2.5 gap-y-1">
          <h2 id={id} className="scroll-mt-6 text-h3">
            {title}
          </h2>
          {aside && <span className="text-small text-ink-soft">{aside}</span>}
          {about && <Why label="About this group">{about}</Why>}
        </div>
        {total !== undefined && total > 0 && (
          <ProgressBar done={done ?? 0} total={total} count tone={done === total ? "good" : "brass"} label={`${done ?? 0} of ${total} done`} className="mt-2 flex w-28 shrink-0 sm:w-44" />
        )}
      </div>
      {children}
    </section>
  );
}

/**
 * The top of every list of lessons (PLAN-6, item 11): the one button that carries on where you
 * stopped, and how much of the whole list is done. The same on Openings, Checkmates and tactics,
 * Middlegame and strategy and the Endgame course, so the four read as one kind of page.
 */
export function ListTop({
  next,
  done,
  total,
  unit = "lessons",
  children,
}: {
  /** What to open next: the first thing not finished. Left out when everything is done. */
  next?: { href: string; label: string; title?: string } | null;
  done: number;
  total: number;
  /** What is counted, for the bar's description ("lessons", "exercises"). */
  unit?: string;
  /** A link or two after the bar. */
  children?: ReactNode;
}) {
  return (
    <section aria-label="Where you are" className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-3">
      {next && (
        <ButtonLink href={next.href} variant="primary" title={next.title} className="max-w-full">
          <span className="truncate">{next.label}</span>
        </ButtonLink>
      )}
      <ProgressBar done={done} total={total} count tone={done === total && total > 0 ? "good" : "brass"} label={`${done} of ${total} ${unit} done`} className="flex min-w-40 max-w-xs flex-1" />
      {children}
    </section>
  );
}

/** A row's time, in minutes: under five is shown as it is, above that to the nearest five. */
export const roundMinutes = (m: number) => (m <= 5 ? Math.max(1, Math.round(m)) : Math.round(m / 5) * 5);

/** The rows of a group: a cohesive elevated Bastion panel with clean hairlines (M3 rounded-2xl on mobile). */
export function ListRows({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <ol className={`mt-3 divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface sm:rounded-panel ${className}`}>{children}</ol>;
}

export type RowState = "done" | "started" | "new";

/** The mark at the start of a row: finished, started, or not yet. Shape and colour both change. */
export function StateMark({ state }: { state: RowState }) {
  return state === "done" ? (
    <CheckCircle2 aria-label="Finished" className="size-4.5 shrink-0 text-good" />
  ) : (
    <Circle aria-label={state === "started" ? "Started" : "Not started"} className={`size-4.5 shrink-0 ${state === "started" ? "text-brass" : "text-ink-faint"}`} />
  );
}

export function ListRow({
  href,
  state,
  lead,
  title,
  tag,
  meta,
  minutes,
  right,
  about,
  wrap = false,
}: {
  href: string;
  /** Left out for a row that has no state of its own (a link to something else). */
  state?: RowState;
  /** Something in place of the state mark (a side's pawn). */
  lead?: ReactNode;
  title: ReactNode;
  /** A short label after the name ("For your games"). */
  tag?: ReactNode;
  /** One or two words about the row in their own column, coloured when the colour says something ("Light theory"). Hidden on a phone. */
  meta?: ReactNode;
  /** About how long it takes. Every list shows it in the same place. */
  minutes?: number;
  /** The row's progress: a bar with its count. */
  right?: ReactNode;
  /** The sentence about the row: its tooltip, and its description for a screen reader. It is on the row's own page too. */
  about?: string;
  /** Let long titles wrap cleanly instead of truncating on desktop (used inside narrow side-by-side panels). */
  wrap?: boolean;
}) {
  return (
    <li>
      {/* On a wide screen one line: mark, name, tags, then the columns. On a phone M3 56px touch row. */}
      <Link href={href} title={about} className="m3-press flex min-h-[56px] flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 transition-colors hover:bg-surface-sunk sm:min-h-0 sm:flex-nowrap sm:px-3.5 sm:py-2.5">
        {/* At least the width of a mark or a pawn; a lead that is a word or two ("As White") takes the room it needs. */}
        <span className="grid min-w-7 shrink-0 place-items-center">{lead ?? (state && <StateMark state={state} />)}</span>
        <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1 sm:flex-nowrap">
          <span className={`text-body font-semibold leading-snug ${wrap ? "" : "sm:truncate"}`}>{title}</span>
          {tag}
        </span>
        {(meta || minutes !== undefined || right) && (
          <span className="flex w-full shrink-0 items-center gap-3 pl-10 sm:w-auto sm:pl-0">
            {/* One line always: "What can you take?" is wider than the column was, and broke in two. */}
            {meta && <span className="hidden min-w-28 shrink-0 whitespace-nowrap text-right text-small text-ink-soft sm:block">{meta}</span>}
            {minutes !== undefined && (
              <span className="tabular shrink-0 whitespace-nowrap text-small text-ink-soft sm:w-16 sm:text-right" title="About how long it takes">
                {minutes} min
              </span>
            )}
            {right && <span className="tabular flex shrink-0 items-center text-small text-ink-soft">{right}</span>}
          </span>
        )}
      </Link>
    </li>
  );
}

/** A short label on a row. */
export function RowTag({ children, tone = "brass", title }: { children: ReactNode; tone?: "brass" | "good" | "warn" | "bad" | "plain"; title?: string }) {
  const style = { brass: "bg-brass text-brass-ink", good: "bg-good-wash text-good", warn: "bg-inaccuracy-wash text-inaccuracy", bad: "bg-blunder-wash text-blunder", plain: "border border-line-strong text-ink-soft" }[tone];
  return (
    <span title={title} className={`shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 text-caption font-semibold ${style}`}>
      {children}
    </span>
  );
}

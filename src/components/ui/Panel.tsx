import { Children, type ReactNode } from "react";
import { Why } from "./More";

/**
 * One block of a dashboard (Insights, Habits, Progress): a quiet surface with its name, the
 * explanation behind a "?" when there is one, a link on the right, and one subject inside.
 * Blocks sit in a grid, so a page of numbers reads as a few things and not as a column of tables.
 */
export function Panel({
  id,
  title,
  about,
  aside,
  children,
  className = "",
}: {
  id: string;
  title: ReactNode;
  /** What the block counts, behind a "?" beside its name. */
  about?: ReactNode;
  /** A link or a small control at the right of the name. */
  aside?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section aria-labelledby={`${id}-heading`} className={`min-w-0 rounded-panel border border-line bg-surface p-4 sm:p-5 ${className}`}>
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
        <h2 id={`${id}-heading`} className="min-w-0 flex-1 text-body font-semibold">
          {title}
        </h2>
        {aside && <span className="shrink-0 text-small">{aside}</span>}
        {about && <Why label={typeof title === "string" ? `About: ${title}` : "About this"}>{about}</Why>}
      </div>
      <div className="mt-3">{children}</div>
    </section>
  );
}

/** One number with its name, and a small picture of it underneath when there is one. */
export function Figure({ label, value, picture, title }: { label: ReactNode; value: ReactNode; picture?: ReactNode; title?: string }) {
  return (
    <div title={title} className="min-w-0">
      <dt className="text-caption text-ink-soft">{label}</dt>
      <dd className="tabular break-words font-display text-h3 leading-tight">{value}</dd>
      {picture && <dd className="mt-1.5">{picture}</dd>}
    </div>
  );
}

const FIT: Record<number, string> = { 3: "sm:grid-cols-3", 4: "sm:grid-cols-4", 5: "sm:grid-cols-3 lg:grid-cols-5" };

/**
 * A row of figures inside a panel, or on its own as the strip at the top of a dashboard.
 *
 * With `fit` the columns follow the number of figures: four across (eight make two full rows), three
 * when that divides evenly (nine make three rows of three), five for five or ten. A figure's words
 * ("Middlegame", "Balanced") then have room, and none is left by itself on a last row.
 */
export function Figures({ children, className, fit = false }: { children: ReactNode; className?: string; fit?: boolean }) {
  const n = Children.toArray(children).length;
  const cols = n <= 5 ? Math.max(3, n) : n % 4 === 0 ? 4 : n % 3 === 0 ? 3 : n % 5 === 0 ? 5 : 4;
  return <dl className={`grid gap-x-8 gap-y-5 ${fit ? `grid-cols-2 ${FIT[cols]}` : (className ?? "grid-cols-2 sm:grid-cols-4")}`}>{children}</dl>;
}

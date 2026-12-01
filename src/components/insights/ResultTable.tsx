import type { ReactNode } from "react";
import { WdlBar } from "@/components/ui/OutcomeBar";

export { WdlBar };

export interface Counted {
  label: string;
  games: number;
  wins: number;
  draws: number;
  losses: number;
  score: number;
}

/**
 * One way of cutting your results (by colour, by time control, by weekday...): a row for each
 * group with its games, the won-drawn-lost bar, and the score. The same table on every panel of
 * the Results tab, so the columns are always in the same place.
 */
export function ResultTable({ rows, first, extra }: { rows: Counted[]; first: string; extra?: { head: string; cell: (r: Counted) => ReactNode } }) {
  if (rows.length === 0) return <p className="text-small text-ink-soft">No games to count yet.</p>;
  const h = "py-1.5 font-normal";
  return (
    <table className="w-full table-fixed text-small">
      <colgroup>
        <col />
        <col className="w-14" />
        {extra && <col className="w-16" />}
        <col className="w-[28%]" />
        <col className="w-12" />
      </colgroup>
      <thead>
        <tr className="text-caption text-ink-soft">
          <th scope="col" className={`${h} text-left`}>
            {first}
          </th>
          <th scope="col" className={`${h} text-right`}>
            Games
          </th>
          {extra && (
            <th scope="col" className={`${h} text-right`}>
              {extra.head}
            </th>
          )}
          <th scope="col" className={`${h} pl-4 text-left`}>
            Won, drawn, lost
          </th>
          <th scope="col" className={`${h} text-right`}>
            Score
          </th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.label} className="border-t border-line">
            <th scope="row" className="truncate py-1.5 text-left font-semibold" title={r.label}>
              {r.label}
            </th>
            <td className="tabular py-1.5 pl-3 text-right sm:whitespace-nowrap sm:pl-4">{r.games.toLocaleString("en-GB")}</td>
            {extra && <td className="tabular py-1.5 pl-3 text-right sm:whitespace-nowrap sm:pl-4">{extra.cell(r)}</td>}
            <td className="py-1.5 pl-4">
              <WdlBar wins={r.wins} draws={r.draws} losses={r.losses} />
            </td>
            <td className="tabular py-1.5 pl-3 text-right sm:whitespace-nowrap sm:pl-4 font-semibold">{r.score}%</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** A short list of things with a count each and its share drawn. */
export function CountList({ items, total, tone = "brass" }: { items: { label: string; n: number }[]; total: number; tone?: "brass" | "good" | "bad" }) {
  if (items.length === 0) return <p className="text-small text-ink-soft">None yet.</p>;
  const fill = { brass: "bg-brass", good: "bg-good", bad: "bg-blunder" }[tone];
  return (
    <ul className="flex flex-col gap-2 text-small">
      {items.map((x) => (
        <li key={x.label} className="flex items-center gap-3">
          <span className="w-36 shrink-0 truncate" title={x.label}>
            {x.label}
          </span>
          <span aria-hidden className="block h-[0.4375rem] min-w-0 flex-1 rounded-full bg-line">
            <span className={`block h-full rounded-full ${fill}`} style={{ width: total ? `max(4px, ${(x.n / total) * 100}%)` : 0 }} />
          </span>
          <span className="tabular w-16 shrink-0 text-right text-ink-soft">
            {x.n} <span className="text-caption">({total ? Math.round((x.n / total) * 100) : 0}%)</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

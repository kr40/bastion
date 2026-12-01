import Link from "next/link";
import { themeLabel } from "@/lib/training/takeaway";
import type { PuzzleStats } from "@/server/puzzles";

/** Your puzzle rating on each theme, weakest first, each linking to puzzles of that theme. */
export function PuzzleThemes({ stats }: { stats: PuzzleStats }) {
  const themes = [...stats.themes].sort((x, y) => x.rating - y.rating);
  if (themes.length === 0) {
    return stats.available > 0 ? <p className="mt-3 text-small text-ink-soft">Solve a few puzzles and your rating on each theme (forks, pins, mates and so on) shows here.</p> : null;
  }
  return (
    <table className="mt-3 w-full max-w-2xl text-small">
      <caption className="pb-1 text-left text-caption text-ink-soft">
        Overall {stats.rating}
        {stats.provisional ? " (settling)" : ""}, weakest theme first
      </caption>
      <thead>
        <tr className="text-caption text-ink-soft">
          <th scope="col" className="py-1.5 text-left font-normal">
            Theme
          </th>
          <th scope="col" className="py-1.5 text-right font-normal">
            Rating
          </th>
          <th scope="col" className="py-1.5 text-right font-normal">
            Against overall
          </th>
          <th scope="col" className="py-1.5 text-right font-normal">
            Puzzles
          </th>
        </tr>
      </thead>
      <tbody>
        {themes.map((t) => (
          <tr key={t.key} className="border-t border-line">
            <th scope="row" className="py-1.5 text-left font-normal">
              <Link href={`/train/puzzles?theme=${t.key}`} className="font-semibold underline-offset-2 hover:underline">
                {themeLabel(t.key)}
              </Link>
            </th>
            <td className="tabular py-1.5 text-right font-semibold">{t.rating}</td>
            <td className="tabular py-1.5 text-right text-ink-soft">
              {t.rating - stats.rating > 0 ? "+" : ""}
              {t.rating - stats.rating}
            </td>
            <td className="tabular py-1.5 text-right">{t.games}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

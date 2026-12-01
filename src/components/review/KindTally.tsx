"use client";

import { MoveIcon } from "@/components/ui/MoveIcon";
import { KIND } from "@/lib/chess/move-kinds";
import { type Color, MOVE_KINDS, type MoveKind } from "@/lib/chess/types";

export interface TallySide {
  side: Color;
  name: string;
  /** Left out where it is not known yet (a game that has only had the quick look). */
  accuracy?: number | null;
  piecesLost?: number | null;
  counts: Record<MoveKind, number>;
}

/** The kinds of move each side played, counted from the signs of the moves. */
export function tallyOf(kinds: (MoveKind | undefined)[], moverOf: (i: number) => Color): Record<Color, Record<MoveKind, number>> {
  const blank = () => Object.fromEntries(MOVE_KINDS.map((k) => [k, 0])) as Record<MoveKind, number>;
  const out = { white: blank(), black: blank() };
  kinds.forEach((k, i) => {
    if (k) out[moverOf(i)][k]++;
  });
  return out;
}

/**
 * The kinds of move each side played, set out the way players know it: a count either side of the
 * sign. Choosing a count goes to that side's first move of the kind; again, to the next one. The same
 * table in a full review and in the quick look a game gets before it.
 */
export function KindTally({ sides, onPick }: { sides: [TallySide, TallySide]; onPick: (side: Color, kind: MoveKind) => void }) {
  const count = (t: TallySide, k: MoveKind, align: string) =>
    t.counts[k] ? (
      <button
        type="button"
        onClick={() => onPick(t.side, k)}
        title={`Go to ${t.name === "You" ? "your" : `${t.name}'s`} ${t.counts[k] === 1 ? KIND[k].label.toLowerCase() : `${KIND[k].plural.toLowerCase()}, one after another`}`}
        className={`tabular -my-0.5 inline-flex min-h-6 min-w-8 items-center rounded-control px-1.5 font-semibold underline decoration-line-strong underline-offset-4 hover:bg-surface-sunk hover:decoration-brass ${align}`}
      >
        {t.counts[k]}
      </button>
    ) : (
      <span className="tabular px-1.5 text-ink-faint">0</span>
    );
  const [a, b] = sides;
  const known = (n: number | null | undefined): n is number => n !== null && n !== undefined;
  return (
    <div className="w-full max-w-md overflow-hidden rounded-panel border border-line bg-surface">
      <table className="w-full text-small">
        <thead>
          <tr className="border-b border-line bg-surface-sunk/60 text-caption text-ink-soft">
            <td className="pl-3" />
            <th scope="col" className="max-w-[9rem] truncate py-2 text-right font-semibold text-ink">
              {a.name}
            </th>
            <td className="w-12" />
            <th scope="col" className="max-w-[9rem] truncate py-2 pr-3 text-left font-semibold text-ink">
              {b.name}
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {known(a.accuracy) && known(b.accuracy) && (
            <tr>
              <th scope="row" className="py-1.5 pl-3 text-left font-normal">
                Accuracy
              </th>
              <td className="tabular py-1.5 text-right font-semibold">{a.accuracy}%</td>
              <td />
              <td className="tabular py-1.5 pr-3 text-left font-semibold">{b.accuracy}%</td>
            </tr>
          )}
          {MOVE_KINDS.map((k) => (
            <tr key={k} className="transition-colors hover:bg-surface-sunk">
              <th scope="row" className="py-1 pl-3 text-left font-normal">
                {KIND[k].label}
              </th>
              <td className="py-1 text-right">{count(a, k, "justify-end")}</td>
              <td className="py-1">
                <MoveIcon kind={k} size={20} decorative className="mx-auto" />
              </td>
              <td className="py-1 pr-3 text-left">{count(b, k, "justify-start")}</td>
            </tr>
          ))}
          {known(a.piecesLost) && known(b.piecesLost) && (
            <tr title="Times a piece or more was lost that the engine's move kept">
              <th scope="row" className="py-1.5 pl-3 text-left font-normal">
                Pieces lost
              </th>
              <td className={`tabular py-1.5 text-right ${a.piecesLost ? "font-semibold text-blunder" : "text-ink-faint"}`}>{a.piecesLost}</td>
              <td />
              <td className={`tabular py-1.5 pr-3 text-left ${b.piecesLost ? "font-semibold text-blunder" : "text-ink-faint"}`}>{b.piecesLost}</td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

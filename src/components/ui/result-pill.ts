/**
 * A point scored in a game ("1", "½", "0"), in a box big enough to read at a glance, the same on every
 * screen that shows one (a game's player strips, an event's pairings, results, crosstable and tree):
 * green for a win, red for a loss, grey for a draw or a game not finished. All three are filled boxes of
 * one size with the same light figure inside: a draw's box was once dark with an outline, which made it
 * look smaller than the other two and like a different kind of thing. Set in the text face, whose
 * half sign is larger than the mono face's. `small` is for a tight list.
 */
/** The three fills, for a box that is not a single point (a match's score in a knockout). */
export const RESULT_FILL = { won: "bg-good", lost: "bg-blunder", drawn: "bg-draw" } as const;

export function resultPill(point: string | number | null | undefined, small = false): string {
  const won = point === "1" || point === 1;
  const lost = point === "0" || point === 0;
  // The half sign is drawn small in every face (it is two little figures and a bar), so it is set a size up to
  // weigh as much as the 1 and the 0 in the boxes beside it.
  const half = point === "½" || point === 0.5;
  const text = small ? (half ? "text-[0.9375rem] leading-none" : "text-caption") : half ? "text-[1.125rem] leading-none" : "text-small";
  return `tabular grid shrink-0 place-items-center rounded-[4px] font-bold text-paper ${small ? "size-5" : "size-6"} ${text} ${RESULT_FILL[won ? "won" : lost ? "lost" : "drawn"]}`;
}

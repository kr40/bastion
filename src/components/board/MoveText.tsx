import type { Color } from "@/lib/chess/types";

const ROLE: Record<string, string> = { K: "king", Q: "queen", R: "rook", B: "bishop", N: "knight" };

/** A single piece drawn inline, using the same piece set as the board. */
export function Figurine({ role, color }: { role: string; color: Color }) {
  return <span aria-hidden className={`figurine fig-${role}-${color}`} />;
}

/**
 * A move in the notation chosen in Settings: letters ("Nxd5", the default) or
 * figurines (a knight silhouette followed by "xd5", like a printed chess
 * book). Both are rendered and CSS shows one, so this works in server
 * components too.
 *
 * The move itself is ordinary text on the page: nothing is hidden from a screen reader or from a
 * tool that reads the page's text. Only the figurine picture is hidden from them, and in figurine
 * notation the piece's letter is clipped out of sight (not removed), so it is still read aloud.
 * `color` is kept for callers that want to style moves by side later.
 */
export function MoveText({ san, className = "" }: { san: string; color?: Color; className?: string }) {
  const role = ROLE[san[0]];
  return (
    // `relative` keeps the clipped letter (figurine notation) inside this span, so a move cut off by a
    // truncated line can't stretch the page sideways.
    <span className={`chess-mono relative whitespace-nowrap ${className}`}>
      {role && <span aria-hidden className={`san-fig figurine-text figmask-${role}`} />}
      {role ? (
        <>
          <span className="san-letter">{san[0]}</span>
          {san.slice(1)}
        </>
      ) : (
        san
      )}
    </span>
  );
}

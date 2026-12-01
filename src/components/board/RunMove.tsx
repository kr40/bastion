import { MoveText } from "./MoveText";

/**
 * One move in a run of moves ("1.e4 e5 2.Nf3"): its number when it has one, then the move, then a
 * real space. The move and its number never split, but the space lets a run wrap between moves, and
 * lets a line that is cut short end in "…" at a move. (An inline-block here stops the "…" appearing:
 * the line is then cut through the middle of a move.)
 */
export function RunMove({ label, san, className }: { label?: string | false; san: string; className?: string }) {
  return (
    <>
      <span className="chess-mono inline whitespace-nowrap align-baseline">
        {label && <span className="text-ink-faint">{label}</span>}
        <MoveText san={san} className={className} />
      </span>{" "}
    </>
  );
}

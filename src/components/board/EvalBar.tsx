import type { Color } from "@/lib/chess/types";

/** White's winning chances as pawns, the way the engine's score is written: "1.3"; "M" once it is as good as mate. */
function pawns(whiteWin: number): string {
  const w = Math.min(99.9, Math.max(0.1, whiteWin));
  const p = Math.abs(-Math.log(100 / w - 1) / 0.00368208) / 100;
  return p >= 15 ? "M" : p >= 9.95 ? String(Math.round(p)) : p.toFixed(1);
}

/**
 * The evaluation bar on the frame's edge. The light share is White's winning chances; it grows from
 * the bottom when White is at the bottom of the board. The number is the advantage in pawns, written
 * at the end of the side that is ahead (the engine's own score when the screen has it: "2.4", "M3").
 *
 * `small` is the same bar beside a small board (the boards of a round being watched). It is drawn with
 * inline elements, so it can sit inside a button.
 */
export function EvalBar({
  whiteWin,
  orientation,
  text,
  small = false,
  alignOutsideCoords = true,
  horizontal = false,
  className = "",
}: {
  whiteWin: number;
  orientation: Color;
  text?: string | null;
  small?: boolean;
  alignOutsideCoords?: boolean;
  /** Sleek 6px horizontal M3 advantage strip along the top edge of the board on phones (< sm). */
  horizontal?: boolean;
  className?: string;
}) {
  const white = Math.min(100, Math.max(0, whiteWin));
  const ahead: Color = white >= 50 ? "white" : "black";
  // Without its sign: where the number sits says who is ahead. Compact >= 10 pawns to integer so it never clips in the narrow bar.
  const rawShown = (text ?? pawns(white)).replace(/^[-+\u2212]/, "").replace(/^#/, "M");
  const numeric = /^\d+\.\d+$/.test(rawShown) ? Number(rawShown) : null;
  const shown = numeric !== null && numeric >= 9.95 ? String(Math.round(numeric)) : rawShown;
  const atBottom = ahead === orientation;

  if (horizontal) {
    return (
      <span
        className={`relative block h-1.5 w-full overflow-hidden ${className}`}
        style={{ background: "var(--eval-black)" }}
        role="meter"
        aria-label="White's winning chances"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(white)}
        title={`${ahead === "white" ? "White" : "Black"} is ahead by ${rawShown === "M" ? "a forced mate" : rawShown}`}
      >
        <span
          className="absolute inset-y-0 block transition-[width] duration-300 ease-out"
          style={{
            width: `${white}%`,
            background: "var(--eval-white)",
            [orientation === "white" ? "left" : "right"]: 0,
          }}
        />
        <span className="absolute inset-y-0 left-1/2 block w-[1.5px] bg-[var(--brass)] opacity-80" />
      </span>
    );
  }

  return (
    <span
      className={`relative block overflow-hidden rounded-[3px] ${small ? "w-6 shrink-0 sm:w-7" : `${alignOutsideCoords ? "mb-[3.4%]" : ""} w-[4.4%] min-w-[26px]`} ${className}`}
      style={{ background: "var(--eval-black)" }}
      role="meter"
      aria-label="White's winning chances"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(white)}
      title={`${ahead === "white" ? "White" : "Black"} is ahead by ${rawShown === "M" ? "a forced mate" : rawShown}`}
    >
      <span
        className="absolute inset-x-0 block transition-[height] duration-300 ease-out"
        style={{
          height: `${white}%`,
          background: "var(--eval-white)",
          [orientation === "white" ? "bottom" : "top"]: 0,
        }}
      />
      <span className="absolute inset-x-0 top-1/2 block h-px bg-[var(--brass)] opacity-70" />
      <span
        aria-hidden
        className={`chess-mono absolute inset-x-0 text-center ${
          small ? "text-[10px]" : shown.length >= 4 ? "text-[9.5px]" : "text-[clamp(9.5px,2.1cqw,11.5px)]"
        } font-bold leading-none ${atBottom ? "bottom-1" : "top-1"}`}
        style={{ color: ahead === "white" ? "var(--eval-black)" : "var(--eval-white)" }}
      >
        {shown}
      </span>
    </span>
  );
}

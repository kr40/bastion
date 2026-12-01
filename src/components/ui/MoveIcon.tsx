import { KIND } from "@/lib/chess/move-kinds";
import type { MoveKind } from "@/lib/chess/types";

/**
 * The sign for a kind of move (brilliant, best, mistake…): a coloured disc with its mark. The same
 * drawing is used in the move list, on the board, in the summary and in badges. It names itself for
 * a screen reader unless `decorative` (when the word is written beside it).
 */
export function MoveIcon({ kind, size = 18, decorative = false, className = "" }: { kind: MoveKind; size?: number; decorative?: boolean; className?: string }) {
  const k = KIND[kind];
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} className={`shrink-0 ${className}`} role={decorative ? undefined : "img"} aria-hidden={decorative || undefined} aria-label={decorative ? undefined : k.label}>
      {!decorative && <title>{k.label}</title>}
      <circle cx="12" cy="12" r="12" fill={k.colour} />
      <g dangerouslySetInnerHTML={{ __html: k.glyph }} />
    </svg>
  );
}

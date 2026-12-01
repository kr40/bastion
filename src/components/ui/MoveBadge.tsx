import { KIND } from "@/lib/chess/move-kinds";
import type { MoveKind } from "@/lib/chess/types";
import { MoveIcon } from "./MoveIcon";

/** Move-quality label: the kind's sign and its name. Never colour alone. */
export function MoveBadge({ kind, compact = false }: { kind: MoveKind; compact?: boolean }) {
  return (
    <span className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap font-semibold text-ink ${compact ? "text-caption" : "text-small"}`}>
      <MoveIcon kind={kind} size={compact ? 16 : 18} decorative />
      {KIND[kind].label}
    </span>
  );
}

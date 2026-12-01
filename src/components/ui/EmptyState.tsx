import type { ReactNode } from "react";

/**
 * An empty screen is an invitation to act: say what goes here and the one
 * thing to do next. The small board-square motif ties it to the app.
 */
export function EmptyState({
  title,
  body,
  action,
  note,
}: {
  title: string;
  body: string;
  action?: ReactNode;
  note?: string;
}) {
  return (
    <div className="flex max-w-xl flex-col items-start rounded-panel border border-dashed border-line-strong px-6 py-8 sm:px-8">
      <div aria-hidden className="grid grid-cols-2 overflow-hidden rounded-[2px]">
        <span className="size-4" style={{ background: "var(--square-light)" }} />
        <span className="size-4" style={{ background: "var(--square-dark)" }} />
        <span className="size-4" style={{ background: "var(--square-dark)" }} />
        <span className="size-4" style={{ background: "var(--square-light)" }} />
      </div>
      <h2 className="mt-5 text-h3">{title}</h2>
      <p className="mt-2 max-w-[52ch] text-body text-ink-soft">{body}</p>
      {action && <div className="mt-5">{action}</div>}
      {note && <p className="mt-4 text-caption text-ink-faint">{note}</p>}
    </div>
  );
}

import { BoardSkeleton } from "./BoardSkeleton";

/** Loading layout for board screens. Matches the workspace so nothing jumps when the page arrives. */
/**
 * `title` and `back` are the page's own heading and the link above it, where the page knows them
 * before its data has come: the screen then opens with its name on it and only the rest is grey, and
 * is never an empty page for a moment.
 */
export function BoardPageSkeleton({ title, back }: { title?: string; back?: string } = {}) {
  return (
    <div className="workspace" aria-busy aria-label={title ? `Loading ${title}` : "Loading"}>
      <div className="workspace-board">
        <div className="board-box">
          <BoardSkeleton />
        </div>
      </div>
      <div className="workspace-panel gap-3">
        {back ? <p className="min-h-6 text-small text-ink-soft">{back}</p> : <div className="skeleton h-4 w-24" />}
        {title ? <p className="font-display text-[1.75rem] leading-[1.15] sm:text-h2">{title}</p> : <div className="skeleton h-10 w-3/4" />}
        <div className="skeleton h-4 w-1/2" />
        <div className="skeleton mt-4 h-24 w-full" />
        <div className="skeleton mt-4 h-8 w-1/2" />
        <div className="skeleton h-9 w-full" />
        <div className="skeleton h-9 w-full" />
        <div className="skeleton h-9 w-full" />
      </div>
    </div>
  );
}

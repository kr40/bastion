"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Board } from "@/components/board/Board";
import { Workspace } from "@/components/workspace/Workspace";
import { ButtonLink } from "@/components/ui/Button";
import { PUZZLE_MODES, type PuzzleMode } from "@/lib/training/modes";

/**
 * The ways to solve, as one row of tabs above the title of every solving screen: the same six, in the
 * same order and the same place, with the one you are in marked. `current` is null on a screen that is
 * none of them (the puzzles of one theme or one opening). Where the panel is too narrow for the row it
 * is one list to choose from; it never wraps.
 */
export function PuzzleModes({ current }: { current: PuzzleMode | null }) {
  const router = useRouter();
  return (
    <nav aria-label="Ways to solve puzzles" className="@container">
      {/* Mobile (< lg): single-row horizontally scrollable M3 Filter Chips */}
      <ul className="no-scrollbar -mx-4 flex flex-nowrap items-center gap-1.5 overflow-x-auto px-4 py-1 sm:-mx-0 sm:px-0 lg:hidden">
        {PUZZLE_MODES.map((m) => {
          const active = m.id === current;
          return (
            <li key={m.id} className="shrink-0">
              <Link
                href={m.href}
                data-tab
                title={m.about}
                aria-current={active ? "page" : undefined}
                className={`inline-flex h-8 items-center whitespace-nowrap rounded-full border px-3.5 text-caption font-semibold transition-colors active:scale-95 ${
                  active ? "border-brass/60 bg-brass-wash text-ink" : "border-line bg-surface text-ink-soft"
                }`}
              >
                {m.label}
              </Link>
            </li>
          );
        })}
      </ul>
      {/* Desktop (lg+): unchanged compact segmented switcher */}
      <div className="hidden lg:block">
        <label className="@[21rem]:hidden">
          <span className="sr-only">Way to solve</span>
          <select
            value={current ?? ""}
            onChange={(e) => {
              const m = PUZZLE_MODES.find((x) => x.id === e.target.value);
              if (m) router.push(m.href);
            }}
            className="h-9 max-w-full rounded-control border border-line-strong bg-paper px-3 text-small font-semibold text-ink outline-none focus:border-brass"
          >
            {current === null && <option value="">One theme</option>}
            {PUZZLE_MODES.map((m) => (
              <option key={m.id} value={m.id}>
                {m.long}
              </option>
            ))}
          </select>
        </label>
        <ul className="hidden max-w-full flex-nowrap rounded-control border border-line bg-surface-sunk p-0.5 @[21rem]:inline-flex">
          {PUZZLE_MODES.map((m) => (
            <li key={m.id}>
              <Link
                href={m.href}
                data-tab
                title={m.about}
                aria-current={m.id === current ? "page" : undefined}
                className={`inline-flex h-9 items-center whitespace-nowrap rounded-[5px] px-2 text-caption font-semibold transition-colors @[28rem]:px-2.5 @[28rem]:text-small ${m.id === current ? "border border-line-strong/80 bg-surface text-ink shadow-[var(--shadow-xs)]" : "border border-transparent text-ink-soft hover:text-ink"}`}
              >
                {m.label}
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </nav>
  );
}

/** The same six as buttons, for the pages that list the themes and the openings. */
export function PuzzleModeButtons() {
  return (
    <div className="mt-5 flex flex-wrap items-center gap-2">
      {PUZZLE_MODES.map((m, i) => (
        <ButtonLink key={m.id} href={m.href} variant={i === 0 ? "primary" : "secondary"} title={m.about}>
          {m.long}
        </ButtonLink>
      ))}
    </div>
  );
}

/** What each way of solving calls its screen. */
const MODE_TITLE: Record<PuzzleMode, string> = { mix: "Puzzles", endless: "Endless puzzles", daily: "Daily puzzle", streak: "Puzzle streak", timed3: "3 minutes", timed5: "5 minutes" };

/** The board before the puzzle arrives: the two kings on their own squares and nothing else, so the frame stays and only the pieces change. */
const EMPTY_BOARD = "4k3/8/8/8/8/8/8/4K3 w - - 0 1";

/**
 * A solving screen while its puzzle is on the way. It is the screen itself, with the row of ways to
 * solve, the title and the board in their places and no pieces yet, so that changing from one way to
 * another never swaps the whole page for a grey one.
 */
export function PuzzleWaiting({ current, title }: { current: PuzzleMode | null; title?: string }) {
  return (
    <Workspace
      back={{ href: "/train/puzzles/themes", label: "Puzzle themes" }}
      eyebrow={<PuzzleModes current={current} />}
      title={title ?? (current ? MODE_TITLE[current] : "Puzzles")}
      board={<Board fen={EMPTY_BOARD} orientation="white" interactive={false} label="The board, waiting for the puzzle." />}
    >
      <div className="skeleton h-28 w-full" aria-busy aria-label="Finding a puzzle" />
    </Workspace>
  );
}

/** The same, for the moment before the page knows more than its address. */
export function PuzzleWaitingByAddress() {
  const q = useSearchParams();
  const mode = q.get("mode");
  const current: PuzzleMode | null =
    mode === "mix" ? "mix" : mode === "streak" ? "streak" : mode === "timed" ? (q.get("min") === "5" ? "timed5" : "timed3") : q.get("theme") || q.get("opening") || q.get("like") ? null : "endless";
  return <PuzzleWaiting current={current} />;
}

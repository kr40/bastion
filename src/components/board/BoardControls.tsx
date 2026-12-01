"use client";

import { Check, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, ClipboardCopy, EyeOff, FileText, FlipVertical2, Image as ImageIcon, Maximize2, Microscope, MoreHorizontal, Undo2 } from "lucide-react";
import Link from "next/link";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { downloadBoardImage } from "@/lib/chess/board-image";
import type { Color } from "@/lib/chess/types";
import { useExperience } from "@/lib/prefs";

export function IconButton({ label, onClick, disabled, children, pressed }: { label: string; onClick: () => void; disabled?: boolean; children: ReactNode; pressed?: boolean }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={pressed}
      onClick={onClick}
      disabled={disabled}
      className="grid size-10 place-items-center rounded-control text-ink-soft transition-colors hover:bg-surface-sunk hover:text-ink disabled:opacity-35 disabled:hover:bg-transparent"
    >
      {children}
    </button>
  );
}

/**
 * Stepping through a list of positions, following the newest one unless you've stepped back.
 * A new `key` (the next puzzle, a new game) starts following the newest position again.
 */
export function useBrowse(count: number, key: string | number = 0) {
  const [state, setState] = useState<{ view: number | null; key: string | number }>({ view: null, key });
  const view = state.key === key ? state.view : null;
  const setView = (v: number | null) => setState({ view: v, key });
  const last = Math.max(0, count - 1);
  const index = view === null ? last : Math.min(view, last);
  const go = (i: number) => setView(i >= last ? null : Math.max(0, i));
  return {
    index,
    live: index === last,
    canPrev: index > 0,
    canNext: index < last,
    first: () => go(0),
    prev: () => go(index - 1),
    next: () => go(index + 1),
    last: () => setView(null),
    go,
  };
}

export function toggleFocusMode() {
  document.documentElement.classList.toggle("focus-mode");
}

/** Blindfold practice: the pieces are hidden on every board until it is chosen again; moves, highlights and arrows stay. */
export function toggleBlindfold() {
  document.documentElement.classList.toggle("blindfold");
}

/**
 * The row under every board: flip and the board tools on the left, anything
 * the screen adds, and the four step buttons on the right. When you've stepped
 * back during a game, "Back to the game" brings you to the current position.
 */
export function BoardControls({
  fen,
  orientation,
  onFlip,
  nav,
  pgn,
  extra,
  backToLive,
  analysisHref,
}: {
  fen: string;
  orientation: Color;
  onFlip?: () => void;
  nav?: { first: () => void; prev: () => void; next: () => void; last: () => void; canPrev: boolean; canNext: boolean };
  /** The game so far as PGN, for "Copy the PGN". */
  pgn?: () => string;
  extra?: ReactNode;
  /** Shown while browsing an earlier position of a game in progress. */
  backToLive?: () => void;
  /** Where "Open on the analysis board" goes. A screen that has the moves passes a link that carries them, so you can step back there; without it only the position goes. */
  analysisHref?: string;
}) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const { isAdvanced } = useExperience();
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !box.current?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener("mousedown", close);
    window.addEventListener("keydown", close);
    return () => {
      window.removeEventListener("mousedown", close);
      window.removeEventListener("keydown", close);
    };
  }, [open]);

  const copy = async (what: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(what);
      setTimeout(() => setCopied(null), 1500);
    } catch {}
    setOpen(false);
  };

  const item = "flex w-full items-center gap-2.5 rounded-control px-3 py-2 text-left text-small hover:bg-surface-sunk";

  return (
    <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
      <div className="flex items-center" role="group" aria-label="Board">
        {onFlip && (
          <IconButton label="Flip the board (F)" onClick={onFlip}>
            <FlipVertical2 className="size-5" />
          </IconButton>
        )}
        <div ref={box} className="relative">
          <IconButton label={copied ? `Copied the ${copied}` : "Board tools"} onClick={() => setOpen((o) => !o)}>
            {copied ? <Check className="size-5" /> : <MoreHorizontal className="size-5" />}
          </IconButton>
          {open && (
            <div role="menu" className="animate-pop absolute bottom-11 left-0 z-30 w-64 rounded-panel border border-line-strong bg-surface p-1 shadow-[var(--shadow-popover)]">
              {isAdvanced && (
                <button role="menuitem" type="button" className={item} onClick={() => void copy("FEN", fen)}>
                  <ClipboardCopy aria-hidden className="size-4 text-ink-soft" />
                  Copy the position (FEN)
                </button>
              )}
              {pgn && (
                <button role="menuitem" type="button" className={item} onClick={() => void copy("PGN", pgn())}>
                  <ClipboardCopy aria-hidden className="size-4 text-ink-soft" />
                  Copy the moves (PGN)
                </button>
              )}
              <Link role="menuitem" href={analysisHref ?? `/analysis?fen=${encodeURIComponent(fen)}`} className={item} onClick={() => setOpen(false)}>
                <Microscope aria-hidden className="size-4 text-ink-soft" />
                Open on the analysis board
              </Link>
              {isAdvanced && (
                <Link role="menuitem" href={`/games/databases/report?fen=${encodeURIComponent(fen)}`} className={item} onClick={() => setOpen(false)}>
                  <FileText aria-hidden className="size-4 text-ink-soft" />
                  Opening report for this position
                </Link>
              )}
              <button
                role="menuitem"
                type="button"
                className={item}
                onClick={() => {
                  setOpen(false);
                  void downloadBoardImage(fen, orientation);
                }}
              >
                <ImageIcon aria-hidden className="size-4 text-ink-soft" />
                Save as an image
              </button>
              <button
                role="menuitem"
                type="button"
                className={item}
                onClick={() => {
                  setOpen(false);
                  toggleFocusMode();
                }}
              >
                <Maximize2 aria-hidden className="size-4 text-ink-soft" />
                Focus mode (Z)
              </button>
              {isAdvanced && (
                <button
                  role="menuitem"
                  type="button"
                  className={item}
                  onClick={() => {
                    setOpen(false);
                    toggleBlindfold();
                  }}
                >
                  <EyeOff aria-hidden className="size-4 text-ink-soft" />
                  Blindfold: hide the pieces
                </button>
              )}
            </div>
          )}
        </div>
        {extra}
      </div>
      <div className="flex items-center" role="group" aria-label="Step through moves">
        {backToLive && (
          <button type="button" onClick={backToLive} className="mr-1 inline-flex h-9 items-center gap-1.5 rounded-control bg-brass px-3 text-small font-semibold text-brass-ink">
            <Undo2 aria-hidden className="size-4 -scale-x-100" />
            Back to the game
          </button>
        )}
        {nav && (
          <>
            <IconButton label="Start (↑)" onClick={nav.first} disabled={!nav.canPrev}>
              <ChevronsLeft className="size-5" />
            </IconButton>
            <IconButton label="Previous move (←)" onClick={nav.prev} disabled={!nav.canPrev}>
              <ChevronLeft className="size-5" />
            </IconButton>
            <IconButton label="Next move (→)" onClick={nav.next} disabled={!nav.canNext}>
              <ChevronRight className="size-5" />
            </IconButton>
            <IconButton label="Last move (↓)" onClick={nav.last} disabled={!nav.canNext}>
              <ChevronsRight className="size-5" />
            </IconButton>
          </>
        )}
      </div>
    </div>
  );
}

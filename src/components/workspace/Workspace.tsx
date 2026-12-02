"use client";

import { ArrowLeft, Info } from "lucide-react";
import Link from "next/link";
import { BackLink } from "@/components/ui/BackLink";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { AskCoachHeaderButton } from "@/components/coach/AskCoach";
import { type ReactNode, useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { haptic } from "@/lib/haptics";
import { setChoice } from "@/lib/prefs";
import { dialogOpen, typingInto } from "@/components/shell/events";
import { registerWorkspace } from "./workspace-chrome";

export interface WorkspaceTab {
  id: string;
  label: string;
  content: ReactNode;
  /** A small count or note after the label. */
  badge?: string | number;
}

const noop = () => () => {};

/** The tab last open on this kind of screen, read on the client only so the first render matches the server's. */
function useSavedTab(key: string | undefined): string | null {
  return useSyncExternalStore(
    noop,
    () => {
      if (!key) return null;
      try {
        return localStorage.getItem(`tab:${key}`);
      } catch {
        return null;
      }
    },
    () => null,
  );
}

/**
 * Every screen built around a board: the board on the left at the size chosen
 * in Settings, and one panel on the right that fills the window's height and
 * scrolls inside itself, so the board never moves. The panel has a header,
 * an optional fixed strip, optional tabs (switched with 1, 2, 3 and
 * remembered per screen), the body, and an optional footer for the main action.
 */
/** A handle at the board's bottom-right corner: drag it to make the board any size; it's remembered. */
function ResizeHandle() {
  const start = useRef<{ x: number; w: number; last: number } | null>(null);
  return (
    <span
      role="separator"
      aria-label="Drag to resize the board"
      title="Drag to resize the board"
      className="absolute -bottom-1 -right-1 hidden size-4 cursor-nwse-resize rounded-br-[6px] border-b-2 border-r-2 border-ink-faint opacity-40 hover:opacity-100 lg:block"
      onPointerDown={(e) => {
        const box = (e.currentTarget.parentElement as HTMLElement).getBoundingClientRect();
        start.current = { x: e.clientX, w: box.width, last: Math.round(box.width) };
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        if (!start.current) return;
        const w = Math.round(Math.max(320, Math.min(1200, start.current.w + (e.clientX - start.current.x))));
        start.current.last = w;
        document.documentElement.style.setProperty("--board-user", `${w}px`);
        if (document.documentElement.dataset.boardSize !== "custom") setChoice("boardSize", "custom");
      }}
      onPointerUp={() => {
        if (start.current) {
          try {
            localStorage.setItem("board:px", String(start.current.last));
          } catch {}
        }
        start.current = null;
      }}
    />
  );
}

export function Workspace({
  board,
  underBoard,
  mobileRibbon,
  boardTop,
  boardBottom,
  back: backTo,
  eyebrow,
  title,
  meta,
  actions,
  top,
  tabs,
  storageKey,
  startTab,
  footer,
  children,
  live = false,
  reading = false,
}: {
  board: ReactNode;
  /** Controls right under the board (move buttons, flip). Keep it to one row. */
  underBoard?: ReactNode;
  /** Mobile-only (< lg) compact horizontal move ribbon rendered directly beneath BoardControls. */
  mobileRibbon?: ReactNode;
  /** Strips right above and below the board, e.g. the players with their captured pieces. */
  boardTop?: ReactNode;
  boardBottom?: ReactNode;
  /**
   * The page that lists this one: where "back" goes when no link brought you here. When a link did
   * (see came-from.ts), "back" goes to that page instead and says its name, on every screen alike.
   * `remember` names a list (see RememberList): "back" returns to it as it was left, filter and all.
   */
  back?: { href?: string; onClick?: () => void; label: string; remember?: string };
  eyebrow?: ReactNode;
  title: ReactNode;
  meta?: ReactNode;
  actions?: ReactNode;
  /** Always visible above the tabs: the thing you watch while working (engine score, the move in focus). */
  top?: ReactNode;
  tabs?: WorkspaceTab[];
  /** Remembers the open tab for this kind of screen. */
  storageKey?: string;
  /** The tab this page opens on, whatever was open last time: a game of your own opens on its review. A tab you pick yourself wins. */
  startTab?: string;
  footer?: ReactNode;
  children?: ReactNode;
  /** Announce changes in the body to screen readers. */
  live?: boolean;
  /** The panel holds long text or printed pages: it keeps a readable width and the board gives way. */
  reading?: boolean;
}) {
  const id = useId();
  const saved = useSavedTab(storageKey);
  const [picked, setPicked] = useState<string | null>(null);
  const tab = picked ?? (startTab && tabs?.some((t) => t.id === startTab) ? startTab : saved && tabs?.some((t) => t.id === saved) ? saved : (tabs?.[0]?.id ?? ""));

  const choose = (next: string) => {
    setPicked(next);
    if (storageKey) {
      try {
        localStorage.setItem(`tab:${storageKey}`, next);
      } catch {}
    }
  };

  const chooseRef = useRef(choose);
  useEffect(() => {
    chooseRef.current = choose;
  });

  useEffect(() => {
    if (!tabs || tabs.length < 2) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || typingInto(e.target) || dialogOpen()) return;
      const n = Number(e.key);
      if (Number.isInteger(n) && n >= 1 && n <= tabs.length) {
        e.preventDefault();
        chooseRef.current(tabs[n - 1].id);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [tabs]);

  const active = tabs?.find((t) => t.id === tab) ?? tabs?.[0];
  const [detailsOpen, setDetailsOpen] = useState(false);

  // Hand off mobile top/bottom chrome while this Workspace is mounted, restoring immediately on navigation back.
  useEffect(() => registerWorkspace(), []);

  return (
    <div className={`workspace ${boardTop || boardBottom ? "has-bars" : ""} ${reading ? "reading" : ""}`}>
      {/* Mobile (< lg) Material Design 3 Small Top App Bar: replaces redundant global MobileHeader + tall header block */}
      <header className="sticky top-0 z-40 -mx-4 flex min-h-14 items-center gap-1 border-b border-line/60 bg-paper/92 px-1.5 pt-[env(safe-area-inset-top)] backdrop-blur-md sm:-mx-6 sm:px-3 lg:hidden">
        {backTo?.onClick ? (
          <button
            type="button"
            onClick={() => {
              haptic("tap");
              backTo.onClick?.();
            }}
            aria-label={`Back to ${backTo.label}`}
            className="grid size-11 shrink-0 place-items-center rounded-full text-ink transition-colors active:scale-95 active:bg-surface-sunk"
          >
            <ArrowLeft aria-hidden className="size-5" />
          </button>
        ) : (
          <Link
            href={backTo?.href ?? "/"}
            onClick={() => haptic("tap")}
            aria-label={backTo ? `Back to ${backTo.label}` : "Back to Today"}
            className="grid size-11 shrink-0 place-items-center rounded-full text-ink transition-colors active:scale-95 active:bg-surface-sunk"
          >
            <ArrowLeft aria-hidden className="size-5" />
          </Link>
        )}
        <h1 className="min-w-0 flex-1 truncate font-display text-[1.0625rem] font-semibold leading-tight text-ink">{title}</h1>
        <div className="flex shrink-0 items-center gap-0.5">
          <AskCoachHeaderButton className="grid size-11 place-items-center rounded-full text-ink-soft transition-colors active:scale-95 active:bg-surface-sunk" />
          {(meta || actions) && (
            <button
              type="button"
              onClick={() => {
                haptic("tap");
                setDetailsOpen(true);
              }}
              aria-label="Details and actions"
              className="grid size-11 place-items-center rounded-full text-ink-soft transition-colors active:scale-95 active:bg-surface-sunk"
            >
              <Info aria-hidden className="size-5" />
            </button>
          )}
        </div>
      </header>

      {/* Mobile (< lg) eyebrow strip (e.g., PuzzleModes scrollable chips) sits cleanly above the board */}
      {eyebrow && <div className="-mb-1 lg:hidden">{eyebrow}</div>}

      <div className="workspace-board">
        <div className="board-box">
          {boardTop && <div className="mb-0.5 lg:mb-1">{boardTop}</div>}
          <div className="relative -mx-4 sm:mx-0">
            {board}
            <ResizeHandle />
          </div>
          {boardBottom && <div className="mt-0.5 lg:mt-1">{boardBottom}</div>}
          {underBoard && <div className="mt-0.5 lg:mt-1">{underBoard}</div>}
        </div>
      </div>

      {/* Mobile (< lg) horizontal SAN move ribbon right under the board controls */}
      {mobileRibbon}

      <section className="workspace-panel" aria-labelledby={`${id}-title`}>
        {/* Desktop (lg+) header: 100% unchanged */}
        <header className="hidden shrink-0 lg:block">
          {backTo && <BackLink href={backTo.href} onClick={backTo.onClick} label={backTo.label} remember={backTo.remember} />}
          {eyebrow && <div className="mt-2 text-small text-ink-soft">{eyebrow}</div>}
          <div className={`flex flex-wrap items-start justify-between gap-x-4 gap-y-2 ${backTo && !eyebrow ? "mt-2" : eyebrow ? "mt-0.5" : ""}`}>
            <h1 id={`${id}-title`} className="min-w-0 text-[1.75rem] leading-[1.15] sm:text-h2">
              {title}
            </h1>
            {actions && <div className="flex max-w-full shrink-0 items-center gap-1">{actions}</div>}
          </div>
          {meta && <div className="mt-1 text-small text-ink-soft">{meta}</div>}
        </header>

        {top && <div className="mt-0 shrink-0 lg:mt-4">{top}</div>}

        {tabs && tabs.length > 0 && (
          <div role="tablist" aria-label="Panels" className="no-scrollbar mt-2 flex shrink-0 overflow-x-auto overflow-y-hidden shadow-[inset_0_-1px_0_var(--line)] [container-type:inline-size] lg:mt-4">
            {tabs.map((t, i) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                id={`${id}-tab-${t.id}`}
                aria-selected={t.id === active?.id}
                aria-controls={`${id}-panel-${t.id}`}
                onClick={() => {
                  haptic("tap");
                  choose(t.id);
                }}
                // No arrow keys here: left and right always step through the moves, whichever tab was clicked last. The number keys switch tabs.
                title={`${t.label} (${i + 1})`}
                // The letters shrink a little with the panel (never under 12 pixels), so "Reference", the fifth of five, is whole on a panel 340 pixels wide.
                className={`min-h-[44px] shrink-0 grow whitespace-nowrap border-b-2 px-2 pb-2 pt-1 text-[clamp(0.75rem,3.6cqw,0.875rem)] font-semibold transition-colors lg:min-h-0 lg:px-1.5 ${
                  t.id === active?.id ? "border-brass text-ink" : "border-transparent text-ink-soft hover:text-ink"
                }`}
              >
                {t.label}
                {t.badge !== undefined && <span className="tabular ml-1.5 font-normal text-ink-soft">{t.badge}</span>}
              </button>
            ))}
          </div>
        )}

        {/* A little air under the heading (or the strip above), the same on every screen. */}
        <div className={`workspace-body ${tabs ? "" : "mt-1 lg:mt-3"}`} aria-live={live ? "polite" : undefined}>
          {tabs
            ? tabs.map((t) => (
                <div key={t.id} role="tabpanel" id={`${id}-panel-${t.id}`} aria-labelledby={`${id}-tab-${t.id}`} hidden={t.id !== active?.id} className="pt-3">
                  {t.content}
                </div>
              ))
            : children}
        </div>

        {footer && <div className="workspace-footer">{footer}</div>}
      </section>

      {/* Mobile (< lg) M3 Bottom Sheet for full screen metadata, rating/streak details, and secondary actions */}
      {(meta || actions) && (
        <BottomSheet open={detailsOpen} onClose={() => setDetailsOpen(false)} label="Details and actions" title={title}>
          <div className="flex flex-col gap-4 pb-3">
            {meta && <div className="text-small text-ink-soft">{meta}</div>}
            {actions && (
              <div className="flex flex-wrap items-center gap-2 border-t border-line pt-3">
                {actions}
              </div>
            )}
          </div>
        </BottomSheet>
      )}
    </div>
  );
}

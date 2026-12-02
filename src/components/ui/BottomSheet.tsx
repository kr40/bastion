"use client";

import { type ReactNode, useEffect, useRef, useState } from "react";
import { haptic } from "@/lib/haptics";

/**
 * Material Design 3 (M3) Modal Bottom Sheet for mobile (< lg):
 * - Canonical 28px top corner radius (`rounded-t-[28px]`)
 * - Centered 32×4px drag handle with live finger-tracking swipe-down-to-dismiss
 * - Body scroll lock, overscroll containment, backdrop pointer-down close, Escape support
 */
export function BottomSheet({
  open,
  onClose,
  label,
  title,
  aboveTabBar = false,
  children,
}: {
  open: boolean;
  onClose: () => void;
  label: string;
  title?: ReactNode;
  /** Keep the bottom M3 Navigation Bar visible underneath (used by tab launcher sheets). */
  aboveTabBar?: boolean;
  children: ReactNode;
}) {
  const sheetRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  const dragRef = useRef<{ startY: number; startTime: number; active: boolean } | null>(null);
  const [dragY, setDragY] = useState(0);
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  // Lock background page scroll and manage Escape / focus cleanly while open.
  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    sheetRef.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onCloseRef.current();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  if (!open) return null;

  const onHandlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    dragRef.current = { startY: e.clientY, startTime: performance.now(), active: true };
    setDragging(true);
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const onHandlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current?.active) return;
    const delta = Math.max(0, e.clientY - dragRef.current.startY);
    setDragY(delta);
  };

  const onHandlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current?.active) return;
    const delta = Math.max(0, e.clientY - dragRef.current.startY);
    const elapsed = Math.max(1, performance.now() - dragRef.current.startTime);
    const velocity = delta / elapsed;
    dragRef.current = null;
    setDragging(false);
    setDragY(0);
    if (delta > 72 || velocity > 0.45) {
      haptic("tap");
      onClose();
    }
  };

  return (
    <div
      className={`animate-fade fixed inset-x-0 top-0 z-[60] bg-[var(--scrim)] lg:hidden ${
        aboveTabBar ? "bottom-[calc(4.75rem+env(safe-area-inset-bottom))]" : "bottom-0"
      }`}
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) {
          haptic("tap");
          onClose();
        }
      }}
    >
      <div
        ref={sheetRef}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        tabIndex={-1}
        style={dragY > 0 ? { transform: `translateY(${dragY}px)` } : undefined}
        className={`animate-sheet-up absolute inset-x-0 bottom-0 flex max-h-[82dvh] flex-col rounded-t-[28px] border-t border-line-strong/80 bg-surface shadow-[var(--shadow-dialog)] outline-none ${
          dragging ? "transition-none" : "transition-transform duration-200 ease-[var(--m3-decel)]"
        } ${aboveTabBar ? "pb-3" : "pb-[calc(1rem+env(safe-area-inset-bottom))]"}`}
      >
        {/* M3 32x4px Drag Handle with generous 36px touch hit area */}
        <div
          onPointerDown={onHandlePointerDown}
          onPointerMove={onHandlePointerMove}
          onPointerUp={onHandlePointerUp}
          onPointerCancel={onHandlePointerUp}
          className="flex shrink-0 cursor-grab touch-none flex-col items-center pt-3 pb-2 active:cursor-grabbing"
          aria-hidden
        >
          <span className="h-1 w-8 rounded-full bg-ink-soft/40" />
        </div>
        {title && (
          <div className="shrink-0 px-5 pb-2.5">
            <h2 className="font-display text-[1.25rem] font-semibold leading-tight text-ink">{title}</h2>
          </div>
        )}
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-2">{children}</div>
      </div>
    </div>
  );
}

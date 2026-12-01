"use client";

import { X } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";

/**
 * A modal dialog: dims the page, keeps focus inside, closes on Escape or a
 * click outside, and gives focus back to whatever had it when it closes.
 */
export function Dialog({
  label,
  onClose,
  children,
  width = "max-w-xl",
  position = "center",
  showClose = true,
}: {
  label: string;
  onClose: () => void;
  children: ReactNode;
  width?: string;
  /** "top" sits a little below the top of the screen, like a search box. */
  position?: "center" | "top";
  showClose?: boolean;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const first =
      panel.current?.querySelector<HTMLElement>("[data-autofocus]") ??
      panel.current?.querySelector<HTMLElement>("input, textarea, select, button:not([aria-label='Close']), [href], button, [tabindex]:not([tabindex='-1'])");
    first?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        onCloseRef.current();
        return;
      }
      if (e.key !== "Tab" || !panel.current) return;
      const items = [...panel.current.querySelectorAll<HTMLElement>("input, button, [href], select, textarea, [tabindex]:not([tabindex='-1'])")].filter(
        (el) => !el.hasAttribute("disabled") && el.offsetParent !== null,
      );
      if (items.length === 0) return;
      const [a, z] = [items[0], items[items.length - 1]];
      if (e.shiftKey && document.activeElement === a) {
        e.preventDefault();
        z.focus();
      } else if (!e.shiftKey && document.activeElement === z) {
        e.preventDefault();
        a.focus();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      before?.focus?.();
    };
  }, []);

  return (
    <div className={`animate-fade fixed inset-0 z-[60] flex justify-center bg-[var(--scrim)] px-4 ${position === "top" ? "items-start pt-[12vh]" : "items-center"}`} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={panel} role="dialog" aria-modal="true" aria-label={label} className={`animate-dialog-in relative w-full ${width} overflow-hidden rounded-panel border border-line-strong bg-surface shadow-[var(--shadow-dialog)]`}>
        {showClose && (
          <button type="button" onClick={onClose} aria-label="Close" className="absolute right-2 top-2 z-10 grid size-8 place-items-center rounded-control text-ink-soft transition-colors hover:bg-surface-sunk hover:text-ink">
            <X aria-hidden className="size-4" />
          </button>
        )}
        {children}
      </div>
    </div>
  );
}

/** Calm in-app confirmation modal replacing browser-native window.confirm(). */
export function ConfirmDialog({
  title,
  body,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  tone = "default",
  onConfirm,
  onClose,
}: {
  title: string;
  body: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: "default" | "danger";
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <Dialog label={title} onClose={onClose} width="max-w-md">
      <div className="p-5">
        <h2 className="pr-7 text-h3">{title}</h2>
        <p className="mt-2 text-small text-ink-soft">{body}</p>
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <button type="button" onClick={onClose} className="inline-flex h-10 items-center justify-center rounded-control border border-line-strong px-4 text-small font-semibold text-ink transition-colors hover:bg-surface-sunk">
            {cancelLabel}
          </button>
          <button
            type="button"
            data-autofocus
            onClick={() => {
              onConfirm();
              onClose();
            }}
            className={`inline-flex h-10 items-center justify-center rounded-control px-4 text-small font-semibold transition-colors ${
              tone === "danger" ? "bg-blunder text-paper hover:brightness-110" : "bg-brass text-brass-ink hover:brightness-105"
            }`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </Dialog>
  );
}

/** Calm in-app text prompt modal replacing browser-native window.prompt(). */
export function PromptDialog({
  title,
  label,
  defaultValue = "",
  placeholder,
  confirmLabel = "Save",
  onSubmit,
  onClose,
}: {
  title: string;
  label: string;
  defaultValue?: string;
  placeholder?: string;
  confirmLabel?: string;
  onSubmit: (value: string) => void;
  onClose: () => void;
}) {
  const [value, setValue] = useState(defaultValue);
  return (
    <Dialog label={title} onClose={onClose} width="max-w-md">
      <form
        className="p-5"
        onSubmit={(e) => {
          e.preventDefault();
          const trimmed = value.trim();
          if (!trimmed) return;
          onSubmit(trimmed);
          onClose();
        }}
      >
        <h2 className="pr-7 text-h3">{title}</h2>
        <label className="mt-3 block text-small text-ink-soft">
          {label}
          <input
            type="text"
            data-autofocus
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder={placeholder}
            className="mt-1.5 h-10 w-full rounded-control border border-line-strong bg-paper px-3 text-small text-ink outline-none placeholder:text-ink-faint focus:border-brass"
          />
        </label>
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <button type="button" onClick={onClose} className="inline-flex h-10 items-center justify-center rounded-control border border-line-strong px-4 text-small font-semibold text-ink transition-colors hover:bg-surface-sunk">
            Cancel
          </button>
          <button type="submit" disabled={!value.trim()} className="inline-flex h-10 items-center justify-center rounded-control bg-brass px-4 text-small font-semibold text-brass-ink transition-colors hover:brightness-105 disabled:opacity-40">
            {confirmLabel}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

/** A key as it appears on the keyboard. */
export function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="tabular inline-grid h-6 min-w-6 place-items-center rounded-[4px] border border-line-strong bg-surface px-1.5 font-sans text-caption font-semibold text-ink shadow-[0_1px_0_var(--line-strong)]">{children}</kbd>;
}

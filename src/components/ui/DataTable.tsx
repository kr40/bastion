"use client";

import { ArrowDown, ArrowUp, Columns3 } from "lucide-react";
import { useRouter } from "next/navigation";
import { type ReactNode, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";

export interface Column<T> {
  id: string;
  header: string;
  cell: (row: T) => ReactNode;
  /** Makes the column sortable. Nulls sort last either way. */
  sortValue?: (row: T) => string | number | null | undefined;
  align?: "left" | "right";
  /** Classes for the cells: width, truncation, colour. */
  className?: string;
  /**
   * Classes for the heading and the cells alike, for a column that gives way when the table is narrow:
   * "@max-[900px]:hidden" hides it while the table is under 900 pixels wide (the table's own width, so
   * it is right whether the menu at the side is wide or narrow).
   */
  responsive?: string;
  /** Offered in the column chooser. */
  hideable?: boolean;
  hiddenByDefault?: boolean;
  /** The header is read out but not shown (for an icon column). */
  srOnlyHeader?: boolean;
}

export type Sort = { id: string; dir: "asc" | "desc" } | null;
interface Saved {
  sort?: Sort;
  hidden?: string[];
}

const noop = () => () => {};

function useSaved(key: string | undefined): Saved | null {
  const raw = useSyncExternalStore(
    noop,
    () => {
      if (!key) return null;
      try {
        return localStorage.getItem(`table:${key}`);
      } catch {
        return null;
      }
    },
    () => null,
  );
  return useMemo(() => {
    try {
      return raw ? (JSON.parse(raw) as Saved) : null;
    } catch {
      return null;
    }
  }, [raw]);
}

/**
 * The one table for lists of games and positions: click a header to sort,
 * choose which columns show, arrow keys to move between rows and Enter to
 * open one. Sort and columns are remembered per table.
 */
export function DataTable<T>({
  rows,
  columns,
  rowKey,
  rowHref,
  storageKey,
  initialSort = null,
  maxHeight,
  caption,
  minWidth = "640px",
  rowClassName,
  sort: controlledSort,
  onSortChange,
  toolbarLeft,
}: {
  rows: T[];
  columns: Column<T>[];
  rowKey: (row: T) => string | number;
  /** Where a row leads. Rows without one can't be opened. */
  rowHref?: (row: T) => string | null;
  storageKey?: string;
  initialSort?: Sort;
  /** Scroll inside the table with the header kept in view, e.g. "calc(100dvh - 18rem)". */
  maxHeight?: string;
  caption?: string;
  minWidth?: string;
  rowClassName?: (row: T) => string;
  /** Sorting done elsewhere (by the server, across pages): the table shows this sort and reports clicks instead of sorting the rows itself. */
  sort?: Sort;
  onSortChange?: (sort: Sort) => void;
  /** Optional controls rendered on the left opposite the Columns chooser, keeping both cleanly aligned on mobile. */
  toolbarLeft?: ReactNode;
}) {
  const router = useRouter();
  const saved = useSaved(storageKey);
  const [override, setOverride] = useState<Saved | null>(null);
  const state: Saved = override ?? saved ?? {};
  const sort = onSortChange ? (controlledSort ?? null) : state.sort !== undefined ? state.sort : initialSort;
  const hidden = new Set(state.hidden ?? columns.filter((c) => c.hiddenByDefault).map((c) => c.id));
  const visible = columns.filter((c) => !hidden.has(c.id));
  const [active, setActive] = useState(0);
  const [chooser, setChooser] = useState(false);
  const chooserRef = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLTableSectionElement>(null);

  const save = (next: Saved) => {
    setOverride(next);
    if (storageKey) {
      try {
        localStorage.setItem(`table:${storageKey}`, JSON.stringify(next));
      } catch {}
    }
  };

  const sorted = useMemo(() => {
    const col = sort && columns.find((c) => c.id === sort.id);
    if (onSortChange || !col?.sortValue) return rows;
    const get = col.sortValue;
    const dir = sort!.dir === "asc" ? 1 : -1;
    return [...rows].sort((a, b) => {
      const x = get(a);
      const y = get(b);
      if (x === y) return 0;
      if (x === null || x === undefined) return 1;
      if (y === null || y === undefined) return -1;
      return (typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y))) * dir;
    });
  }, [rows, columns, sort, onSortChange]);

  useEffect(() => {
    if (!chooser) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !chooserRef.current?.contains(e.target as Node)) setChooser(false);
    };
    window.addEventListener("mousedown", close);
    window.addEventListener("keydown", close);
    return () => {
      window.removeEventListener("mousedown", close);
      window.removeEventListener("keydown", close);
    };
  }, [chooser]);

  const toggleSort = (c: Column<T>) => {
    if (!c.sortValue) return;
    // Numbers start high-to-low, words A to Z; a second click reverses.
    const first = typeof c.sortValue(rows[0] ?? ({} as T)) === "number" ? "desc" : "asc";
    const next: Sort = sort?.id === c.id ? { id: c.id, dir: sort.dir === "asc" ? "desc" : "asc" } : { id: c.id, dir: first };
    if (onSortChange) onSortChange(next);
    else save({ ...state, sort: next });
  };

  const focusRow = (i: number) => {
    const n = Math.max(0, Math.min(sorted.length - 1, i));
    setActive(n);
    (body.current?.children[n] as HTMLElement | undefined)?.focus();
  };
  const open = (row: T) => {
    const href = rowHref?.(row);
    if (href) router.push(href);
  };

  const hideable = columns.filter((c) => c.hideable);
  const current = Math.min(active, Math.max(0, sorted.length - 1));

  return (
    <div className="@container relative">
      {(hideable.length > 0 || toolbarLeft) && (
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          {toolbarLeft && <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-small">{toolbarLeft}</div>}
          {hideable.length > 0 && (
            <div ref={chooserRef} className="relative z-10 ml-auto">
              <button
                type="button"
                onClick={() => setChooser((c) => !c)}
                aria-expanded={chooser}
                className="inline-flex h-8 items-center gap-1.5 rounded-control px-2 text-small text-ink-soft transition-colors hover:bg-surface-sunk hover:text-ink"
              >
                <Columns3 aria-hidden className="size-4" />
                Columns
              </button>
              {chooser && (
                <fieldset className="animate-pop absolute right-0 mt-1 w-56 rounded-panel border border-line-strong bg-surface p-2 shadow-[var(--shadow-popover)]">
                  <legend className="sr-only">Columns to show</legend>
                  {hideable.map((c) => (
                    <label key={c.id} className="flex cursor-pointer items-center gap-2 rounded-control px-2 py-1.5 text-small transition-colors hover:bg-surface-sunk">
                      <input
                        type="checkbox"
                        checked={!hidden.has(c.id)}
                        onChange={() => {
                          const next = new Set(hidden);
                          if (next.has(c.id)) next.delete(c.id);
                          else next.add(c.id);
                          save({ ...state, hidden: [...next] });
                        }}
                        className="accent-[var(--brass)]"
                      />
                      {c.header}
                    </label>
                  ))}
                </fieldset>
              )}
            </div>
          )}
        </div>
      )}
      {/* Desktop (lg+) respects maxHeight inside the table; mobile (< lg) scrolls naturally with the page without nested vertical scroll traps. */}
      <div
        className={`overflow-x-auto rounded-2xl border border-line bg-surface sm:rounded-panel ${maxHeight ? "lg:max-h-[var(--dt-max-h)] lg:overflow-y-auto" : ""}`}
        style={maxHeight ? ({ "--dt-max-h": maxHeight } as React.CSSProperties) : undefined}
      >
        <table className="w-full text-small" style={{ minWidth }}>
          {caption && <caption className="sr-only">{caption}</caption>}
          <thead>
            <tr>
              {visible.map((c) => {
                const sorted = sort?.id === c.id;
                return (
                  <th
                    key={c.id}
                    scope="col"
                    aria-sort={sorted ? (sort!.dir === "asc" ? "ascending" : "descending") : c.sortValue ? "none" : undefined}
                    className={`sticky top-0 z-[1] whitespace-nowrap border-b border-line bg-surface px-3 py-2 font-normal text-caption text-ink-soft ${c.align === "right" ? "text-right" : "text-left"} ${c.responsive ?? ""}`}
                  >
                    {c.sortValue ? (
                      <button type="button" onClick={() => toggleSort(c)} className={`inline-flex min-h-6 min-w-6 items-center gap-1 hover:text-ink ${sorted ? "font-semibold text-ink" : ""} ${c.align === "right" ? "flex-row-reverse" : ""}`}>
                        <span className={c.srOnlyHeader ? "sr-only" : ""}>{c.header}</span>
                        {sorted && (sort!.dir === "asc" ? <ArrowUp aria-hidden className="size-3" /> : <ArrowDown aria-hidden className="size-3" />)}
                      </button>
                    ) : (
                      <span className={c.srOnlyHeader ? "sr-only" : ""}>{c.header}</span>
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody ref={body}>
            {sorted.map((row, i) => {
              const href = rowHref?.(row);
              return (
                <tr
                  key={rowKey(row)}
                  tabIndex={i === current ? 0 : -1}
                  onFocus={() => setActive(i)}
                  onClick={(e) => {
                    // Links and buttons inside a row do their own thing.
                    if ((e.target as HTMLElement).closest("a, button, input, select")) return;
                    open(row);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "ArrowDown") {
                      e.preventDefault();
                      focusRow(i + 1);
                    } else if (e.key === "ArrowUp") {
                      e.preventDefault();
                      focusRow(i - 1);
                    } else if (e.key === "Home") {
                      e.preventDefault();
                      focusRow(0);
                    } else if (e.key === "End") {
                      e.preventDefault();
                      focusRow(sorted.length - 1);
                    } else if (e.key === "Enter" && e.target === e.currentTarget) {
                      e.preventDefault();
                      open(row);
                    }
                  }}
                  className={`border-b border-line transition-colors last:border-b-0 outline-none focus-visible:bg-brass-wash ${href ? "cursor-pointer hover:bg-surface-sunk" : ""} ${rowClassName?.(row) ?? ""}`}
                >
                  {visible.map((c) => (
                    <td key={c.id} className={`px-3 py-2 align-middle ${c.align === "right" ? "tabular text-right" : ""} ${c.className ?? ""} ${c.responsive ?? ""}`}>
                      {c.cell(row)}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

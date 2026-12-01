"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { isActive, tabsOf } from "@/components/shell/nav";

/**
 * The parts of a page, as a row of links under its title (PLAN-6 part A). Several screens that used
 * to have a menu entry each are now one page with tabs: Insights with Mistakes, Habits and Progress,
 * for instance. Each tab keeps its own address, so a link to it still opens it. `of` is the address
 * of the menu entry the tabs belong to; the list itself is in the menu's map (`nav.ts`).
 *
 * `fit` is for a narrow place (the panel beside a board): where the row of tabs has room it is the
 * row, and where it would break onto a second and third line it is one list to choose from instead.
 * The row never wraps there: it is one line or it is the list.
 *
 * `others` leaves out the entry's own tab ("All five" on a drill): inside one of the parts, only the
 * parts are worth a tab, and the way back to the whole is the link above the title.
 */
export function SectionTabs({ of, className = "", fit = false, others = false }: { of: string; className?: string; fit?: boolean; others?: boolean }) {
  const pathname = usePathname();
  const router = useRouter();
  const tabs = tabsOf(of).slice(others ? 1 : 0);
  if (tabs.length === 0) return null;
  // The tab you are on: the one whose address holds this page most closely (the first tab's address
  // is often the start of the others').
  const current = tabs.filter((t) => isActive(pathname, t.href)).sort((a, b) => b.href.length - a.href.length)[0]?.href;
  return (
    <nav aria-label="Parts of this page" className={`${fit ? "@container" : ""} ${className}`}>
      {fit && (
        <label className="@[35rem]:hidden">
          <span className="sr-only">Go to</span>
          <select value={current ?? ""} onChange={(e) => router.push(e.target.value)} className="h-9 max-w-full rounded-control border border-line-strong bg-paper px-3 text-small font-semibold text-ink outline-none focus:border-brass">
            {tabs.map((t) => (
              <option key={t.href} value={t.href}>
                {t.label}
              </option>
            ))}
          </select>
        </label>
      )}
      <ul className={`max-w-full rounded-control border border-line bg-surface-sunk p-0.5 ${fit ? "hidden flex-nowrap @[35rem]:inline-flex" : "inline-flex flex-wrap"}`}>
        {tabs.map((t) => (
          <li key={t.href}>
            <Link
              href={t.href}
              data-tab
              aria-current={t.href === current ? "page" : undefined}
              className={`inline-flex h-9 items-center whitespace-nowrap rounded-[5px] transition-colors ${fit ? "px-2 text-caption" : "px-2 text-caption xl:px-2.5 xl:text-small"} font-semibold ${t.href === current ? "border border-line-strong/80 bg-surface text-ink shadow-[var(--shadow-xs)]" : "border border-transparent text-ink-soft hover:text-ink"}`}
            >
              {t.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { isActive, tabsOf } from "@/components/shell/nav";
import { haptic } from "@/lib/haptics";

export function SectionTabs({ of, className = "", fit = false, others = false }: { of: string; className?: string; fit?: boolean; others?: boolean }) {
  const pathname = usePathname();
  const router = useRouter();
  const activeRef = useRef<HTMLAnchorElement>(null);
  const [accountQuery, setAccountQuery] = useState<string | null>(null);
  const tabs = tabsOf(of).slice(others ? 1 : 0);
  const current = tabs.filter((t) => isActive(pathname, t.href)).sort((a, b) => b.href.length - a.href.length)[0]?.href;

  useEffect(() => {
    activeRef.current?.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
  }, [current]);

  const keepAccount = of === "/games/insights" || of === "/games/openings";

  // Preserve ?account=... when switching between Insights / Openings tabs without opting out of static prerender.
  useEffect(() => {
    if (!keepAccount) return;
    const sync = () => {
      setAccountQuery(new URLSearchParams(window.location.search).get("account"));
    };
    const onFilter = (e: Event) => setAccountQuery((e as CustomEvent<string>).detail ?? null);
    const t = setTimeout(sync, 0);
    window.addEventListener("popstate", sync);
    window.addEventListener("bastion:account-filter", onFilter);
    return () => {
      clearTimeout(t);
      window.removeEventListener("popstate", sync);
      window.removeEventListener("bastion:account-filter", onFilter);
    };
  }, [keepAccount, pathname]);

  const tabHref = (href: string) => {
    if (!keepAccount || !accountQuery) return href;
    const sep = href.includes("?") ? "&" : "?";
    return `${href}${sep}account=${encodeURIComponent(accountQuery)}`;
  };

  if (tabs.length === 0) return null;

  return (
    <nav aria-label="Parts of this page" className={`${fit ? "@container" : ""} max-w-full ${className}`}>
      {fit && (
        <label className="@[35rem]:hidden">
          <span className="sr-only">Go to</span>
          <select value={current ?? ""} onChange={(e) => router.push(tabHref(e.target.value))} className="h-9 max-w-full rounded-control border border-line-strong bg-paper px-3 text-small font-semibold text-ink outline-none focus:border-brass">
            {tabs.map((t) => (
              <option key={t.href} value={t.href}>
                {t.label}
              </option>
            ))}
          </select>
        </label>
      )}
      {/* Mobile (< sm): single-row horizontally scrollable M3 Filter Chips (never wraps into brick stacks). Desktop (sm+): unified segmented bar. */}
      <ul
        className={`no-scrollbar max-w-full overflow-x-auto ${
          fit
            ? "hidden flex-nowrap rounded-control border border-line bg-surface-sunk p-0.5 @[35rem]:inline-flex"
            : "-mx-4 flex flex-nowrap gap-1.5 px-4 py-0.5 sm:mx-0 sm:inline-flex sm:flex-wrap sm:gap-0 sm:rounded-control sm:border sm:border-line sm:bg-surface-sunk sm:p-0.5"
        }`}
      >
        {tabs.map((t) => {
          const active = t.href === current;
          return (
            <li key={t.href} className="shrink-0">
              <Link
                ref={active ? activeRef : undefined}
                href={tabHref(t.href)}
                data-tab
                onClick={() => haptic("tap")}
                aria-current={active ? "page" : undefined}
                className={`inline-flex h-9 items-center whitespace-nowrap font-semibold transition-colors ${
                  fit
                    ? `rounded-[5px] px-2 text-caption ${active ? "border border-line-strong/80 bg-surface text-ink shadow-[var(--shadow-xs)]" : "border border-transparent text-ink-soft hover:text-ink"}`
                    : `rounded-full px-3.5 text-small sm:rounded-[5px] sm:px-2 sm:text-caption xl:px-2.5 xl:text-small ${
                        active
                          ? "border border-brass/60 bg-brass-wash text-ink sm:border-line-strong/80 sm:bg-surface sm:shadow-[var(--shadow-xs)]"
                          : "border border-line bg-surface text-ink-soft sm:border-transparent sm:bg-transparent sm:hover:text-ink"
                      }`
                }`}
              >
                {t.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

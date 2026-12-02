"use client";

import { ChevronDown } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";

/** The four parts of Settings, in the order of the page. The bar at the top and the page itself both read this list. */
export const SETTINGS_GROUPS = [
  { id: "general", title: "General and board" },
  { id: "accounts", title: "Accounts and sync" },
  { id: "updates", title: "Updates" },
  { id: "coach", title: "AI coach" },
  { id: "advanced", title: "Advanced" },
] as const;

/** The bar under the page's title: one link to each part, staying in view as the page scrolls. */
export function SettingsNav() {
  const [at, setAt] = useState<string>(SETTINGS_GROUPS[0].id);
  const activeLinkRef = useRef<HTMLAnchorElement>(null);
  // Track the active section accurately on scroll (including short/folded bottom sections).
  useEffect(() => {
    let raf = 0;
    const update = () => {
      raf = 0;
      const parts = SETTINGS_GROUPS.map((g) => document.getElementById(g.id)).filter((x): x is HTMLElement => !!x);
      if (parts.length === 0) return;
      const nearBottom = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 8;
      if (nearBottom) {
        setAt(parts[parts.length - 1].id);
        return;
      }
      const line = 180;
      const now = parts.filter((p) => p.getBoundingClientRect().top <= line).at(-1) ?? parts[0];
      if (now) setAt(now.id);
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    const onHash = () => {
      const h = window.location.hash.slice(1);
      if (SETTINGS_GROUPS.some((g) => g.id === h)) setAt(h);
      else onScroll();
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll, { passive: true });
    window.addEventListener("hashchange", onHash);
    return () => {
      if (raf) cancelAnimationFrame(raf);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      window.removeEventListener("hashchange", onHash);
    };
  }, []);

  useEffect(() => {
    activeLinkRef.current?.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
  }, [at]);

  return (
    <nav aria-label="Parts of Settings" className="sticky top-14 z-20 -mx-4 mt-4 border-b border-line bg-paper/95 px-4 py-2 backdrop-blur-sm sm:-mx-1 sm:px-1 lg:top-0 lg:bg-paper">
      <ul className="no-scrollbar flex flex-nowrap gap-1.5 overflow-x-auto sm:inline-flex sm:max-w-full sm:flex-wrap sm:gap-0 sm:rounded-control sm:border sm:border-line sm:bg-surface-sunk sm:p-0.5">
        {SETTINGS_GROUPS.map((g) => {
          const active = at === g.id;
          return (
            <li key={g.id} className="shrink-0">
              <a
                ref={active ? activeLinkRef : undefined}
                href={`#${g.id}`}
                onClick={() => setAt(g.id)}
                aria-current={active ? "location" : undefined}
                className={`inline-flex h-9 items-center whitespace-nowrap rounded-full px-3.5 text-small font-semibold transition-colors sm:rounded-[5px] sm:px-3 ${
                  active
                    ? "border border-brass/60 bg-brass-wash text-ink sm:border-line-strong/80 sm:bg-surface sm:shadow-[var(--shadow-xs)]"
                    : "border border-line bg-surface text-ink-soft sm:border-transparent sm:bg-transparent sm:hover:text-ink"
                }`}
              >
                {g.title}
              </a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/**
 * One part of Settings: its name, a line on what is in it, and its sections.
 *
 * `fold` is for the part most people never need (engines on another computer, tablebases, opening
 * books, importing a course, the keys for Twitch and YouTube): it is closed until you open it, the
 * choice is remembered on this device, and a link from elsewhere to something inside it opens it.
 */
export function SettingsGroup({ id, about, fold = false, children }: { id: (typeof SETTINGS_GROUPS)[number]["id"]; about: string; fold?: boolean; children: ReactNode }) {
  const title = SETTINGS_GROUPS.find((g) => g.id === id)!.title;
  const [open, setOpen] = useState(!fold);
  const body = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!fold) return;
    const reveal = () => {
      const hash = decodeURIComponent(window.location.hash.slice(1));
      const target = hash ? document.getElementById(hash) : null;
      const inside = !!target && (target.id === id || !!body.current?.contains(target));
      let saved = false;
      try {
        saved = localStorage.getItem(`settings:open:${id}`) === "1";
      } catch {}
      if (inside || saved) setOpen(true);
      // Once it is open, the thing the link named is brought into view.
      // (Its section, which keeps clear of the bar at the top; the heading itself would end up under it.)
      if (inside && target.id !== id) setTimeout(() => (target.closest("section[aria-labelledby]") ?? target).scrollIntoView({ block: "start" }), 60);
    };
    const t = setTimeout(reveal, 0);
    window.addEventListener("hashchange", reveal);
    return () => {
      clearTimeout(t);
      window.removeEventListener("hashchange", reveal);
    };
  }, [fold, id]);
  const toggle = () => {
    const next = !open;
    setOpen(next);
    try {
      localStorage.setItem(`settings:open:${id}`, next ? "1" : "0");
    } catch {}
  };
  return (
    <section id={id} aria-labelledby={`${id}-group`} className="scroll-mt-32 lg:scroll-mt-16">
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2 border-b-2 border-line-strong pb-2">
        <div className="min-w-0">
          <h2 id={`${id}-group`} className="text-h2">
            {title}
          </h2>
          <p className="mt-0.5 hidden max-w-[70ch] text-small text-ink-soft sm:block">{about}</p>
        </div>
        {fold && (
          <button type="button" onClick={toggle} aria-expanded={open} aria-controls={`${id}-body`} className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-control border border-line-strong px-3 text-small font-semibold hover:border-ink-soft">
            {open ? "Hide" : "Show"}
            <ChevronDown aria-hidden className={`size-4 transition-transform ${open ? "rotate-180" : ""}`} />
          </button>
        )}
      </div>
      <div id={`${id}-body`} ref={body} hidden={!open} className="mt-6 flex flex-col gap-8">
        {children}
      </div>
    </section>
  );
}

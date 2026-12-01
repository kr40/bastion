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
      const line = 160;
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
  return (
    <nav aria-label="Parts of Settings" className="sticky top-0 z-20 -mx-1 mt-4 border-b border-line bg-paper px-1 py-2">
      <ul className="inline-flex max-w-full flex-wrap rounded-control border border-line bg-surface-sunk p-0.5">
        {SETTINGS_GROUPS.map((g) => (
          <li key={g.id}>
            <a
              href={`#${g.id}`}
              onClick={() => setAt(g.id)}
              aria-current={at === g.id ? "location" : undefined}
              className={`inline-flex h-9 items-center whitespace-nowrap rounded-[5px] px-3 text-small font-semibold transition-colors ${at === g.id ? "border border-line-strong/80 bg-surface text-ink shadow-[var(--shadow-xs)]" : "border border-transparent text-ink-soft hover:text-ink"}`}
            >
              {g.title}
            </a>
          </li>
        ))}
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
    <section id={id} aria-labelledby={`${id}-group`} className="scroll-mt-16">
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2 border-b-2 border-line-strong pb-2">
        <div className="min-w-0">
          <h2 id={`${id}-group`} className="text-h2">
            {title}
          </h2>
          <p className="mt-0.5 max-w-[70ch] text-small text-ink-soft">{about}</p>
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

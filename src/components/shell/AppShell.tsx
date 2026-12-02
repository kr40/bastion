"use client";

import { TrailKeeper } from "./TrailKeeper";
import { Check, ChevronRight, Crosshair, GraduationCap, House, Keyboard, LifeBuoy, type LucideIcon, Menu, MessageCircleQuestion, Monitor, Moon, PanelLeftClose, PanelLeftOpen, Search, Settings, SlidersHorizontal, Star, Sun, Swords, Volume2, VolumeX } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { type ReactNode, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { toggleMenuFavorite, useMenuFavorites } from "@/lib/favorites";
import { haptic } from "@/lib/haptics";
import { useExperience, usePref } from "@/lib/prefs";
import { playMoveSound } from "@/lib/sound";
import { useCoachAvailable } from "@/lib/coach/screen";
import { Figurine } from "@/components/board/MoveText";
import { AskCoach, AskCoachHeaderButton, AskCoachRailButton } from "@/components/coach/AskCoach";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { SoundToggle } from "@/components/ui/SoundToggle";
import { ThemeToggle, useTheme } from "@/components/ui/ThemeToggle";
import { useHasWorkspace } from "@/components/workspace/workspace-chrome";
import { CommandPalette } from "./CommandPalette";
import { AutoSync } from "./AutoSync";
import { GlobalKeys } from "./GlobalKeys";
import { openPalette, openShortcuts } from "./events";
import { FOOTER_ITEMS, MENU, type MenuGroup, type MenuItem, TODAY, activeGroup, activeHref, pinnableByHref, shownItems } from "./nav";

function Wordmark() {
  return (
    <Link href="/" className="inline-flex items-center gap-2.5 rounded-control" aria-label="Bastion, go to Home">
      <span aria-hidden className="grid size-8 place-items-center rounded-[3px] text-[22px] leading-none" style={{ background: "var(--frame)" }}>
        <Figurine role="knight" color="white" />
      </span>
      <span className="rail-wide-inline font-display text-[1.375rem] leading-none tracking-[-0.01em]">Bastion</span>
    </Link>
  );
}

const iconButton = "grid size-9 place-items-center rounded-control text-ink-soft transition-colors hover:bg-surface-sunk hover:text-ink";

const CLOSED_KEY = "outpost.menu.closed";
const EMPTY_CLOSED: readonly string[] = [];
const closedListeners = new Set<() => void>();
let cachedClosedRaw: string | null = null;
let cachedClosedVal: readonly string[] = EMPTY_CLOSED;

function readClosed(): readonly string[] {
  try {
    const raw = localStorage.getItem(CLOSED_KEY);
    if (raw === cachedClosedRaw) return cachedClosedVal;
    cachedClosedRaw = raw;
    if (!raw) {
      cachedClosedVal = EMPTY_CLOSED;
      return cachedClosedVal;
    }
    const parsed = JSON.parse(raw);
    cachedClosedVal = Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === "string") : EMPTY_CLOSED;
    return cachedClosedVal;
  } catch {
    return EMPTY_CLOSED;
  }
}

function subscribeClosed(fn: () => void) {
  closedListeners.add(fn);
  const onStorage = (e: StorageEvent) => e.key === CLOSED_KEY && fn();
  window.addEventListener("storage", onStorage);
  return () => {
    closedListeners.delete(fn);
    window.removeEventListener("storage", onStorage);
  };
}

function useOpenGroups(activeId: string | null) {
  // Synchronous read via useSyncExternalStore eliminates post-paint snap-shut flashes.
  const closedList = useSyncExternalStore(subscribeClosed, readClosed, () => EMPTY_CLOSED);
  const closed = new Set(closedList);
  const toggle = (id: string) => {
    const next = new Set(readClosed());
    if (next.has(id)) next.delete(id);
    else next.add(id);
    try {
      const raw = JSON.stringify([...next]);
      localStorage.setItem(CLOSED_KEY, raw);
      cachedClosedRaw = raw;
      cachedClosedVal = [...next];
    } catch {}
    closedListeners.forEach((l) => l());
  };
  return { isOpen: (id: string) => !closed.has(id) || id === activeId, toggle };
}

function MenuLink({
  item,
  active,
  Icon,
  indent = true,
  pinned,
  onTogglePin,
}: {
  item: Pick<MenuItem, "href" | "label">;
  active: boolean;
  Icon?: LucideIcon;
  indent?: boolean;
  pinned?: boolean;
  onTogglePin?: () => void;
}) {
  const link = (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      // With an icon, the label is hidden when the menu is a narrow rail: the title names it then.
      title={Icon ? item.label : undefined}
      className={`rail-row relative flex min-h-8 items-center gap-3 rounded-control py-1 text-small leading-tight transition-colors ${onTogglePin ? "min-w-0 flex-1" : ""} ${indent ? (onTogglePin ? "pl-9 pr-8" : "pl-9 pr-2") : "min-h-10 px-3 text-body"} ${
        active ? "border border-line/80 bg-surface font-semibold text-ink shadow-[var(--shadow-xs)]" : "border border-transparent text-ink-soft hover:bg-surface-sunk hover:text-ink"
      }`}
    >
      {active && <span aria-hidden className="absolute bottom-1.5 left-[calc(var(--rail-px)*-1)] top-1.5 w-[3px] rounded-r bg-brass" />}
      {Icon && <Icon aria-hidden className={`size-[18px] shrink-0 ${active ? "text-brass-text" : ""}`} strokeWidth={2} />}
      <span className={`${Icon ? "rail-wide-inline" : ""} ${!indent && onTogglePin ? "pr-5" : ""} truncate`}>{item.label}</span>
    </Link>
  );
  if (!onTogglePin) return link;
  return (
    <div className="group/item relative flex items-center">
      {link}
      <button
        type="button"
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          onTogglePin();
        }}
        aria-label={pinned ? `Remove ${item.label} from Favorites` : `Pin ${item.label} to Favorites`}
        title={pinned ? "Remove from Favorites" : "Pin to Favorites"}
        className={`rail-wide absolute right-1 size-6 items-center justify-center rounded-[4px] transition-opacity ${
          pinned
            ? "text-brass-text opacity-85 hover:bg-surface-sunk hover:opacity-100"
            : "text-ink-faint opacity-0 hover:bg-surface-sunk hover:text-brass-text focus-visible:opacity-100 group-hover/item:opacity-100"
        }`}
      >
        <Star aria-hidden className={`size-3.5 ${pinned ? "fill-current" : ""}`} strokeWidth={2} />
      </button>
    </div>
  );
}

function Rail() {
  const pathname = usePathname();
  const current = activeHref(pathname);
  const [showFavorites] = usePref("menuFavorites");
  const favorites = useMenuFavorites();
  const favoriteSet = new Set(favorites);
  const favoriteItems = showFavorites ? favorites.map((h) => pinnableByHref(h)).filter((x): x is NonNullable<typeof x> => Boolean(x)) : [];
  const inFavorites = favoriteItems.some((i) => i.href === current);
  // If the current page is pinned in Favorites, keep Favorites active without force-expanding its original group below.
  const { isOpen, toggle } = useOpenGroups(inFavorites ? "favorites" : (activeGroup(pathname)?.id ?? null));
  // The page you're on stays in view when the menu is longer than the window.
  useEffect(() => {
    document.querySelector('nav[aria-label="Main"] a[aria-current="page"]')?.scrollIntoView({ block: "nearest" });
  }, [pathname]);
  const aside = useRef<HTMLElement>(null);
  // Learner (<1200 ELO) vs Advanced (1200+ ELO): synced pre-paint across the whole app.
  const { isAdvanced, setMode } = useExperience();
  const coachAvailable = useCoachAvailable();
  const all = isAdvanced;
  // The narrow rail (under 1280 pixels, or chosen): a group's screens open beside its icon.
  const [flyout, setFlyout] = useState<{ id: string; top: number } | null>(null);
  const [flyoutFor, setFlyoutFor] = useState(pathname);
  if (flyoutFor !== pathname) {
    setFlyoutFor(pathname);
    setFlyout(null);
  }
  const narrow = () => (aside.current?.offsetWidth ?? 240) < 120;
  useEffect(() => {
    if (!flyout) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !(e.target as Element).closest?.("[data-rail-flyout], [data-rail-group]")) setFlyout(null);
    };
    window.addEventListener("mousedown", close);
    window.addEventListener("keydown", close);
    return () => {
      window.removeEventListener("mousedown", close);
      window.removeEventListener("keydown", close);
    };
  }, [flyout]);
  return (
    // z-30: a sticky element is its own layer, so without this a group opened from the narrow rail would sit under the board.
    <>
    {/* Keeps the page where it is while the full menu is open over it on a narrow window. */}
    <div aria-hidden className="app-rail-spacer" />
    <div aria-hidden className="app-rail-scrim" />
    <aside ref={aside} className="app-rail sticky top-0 z-30 hidden h-dvh shrink-0 flex-col border-r border-line/60 py-6 lg:flex">
      <div className="rail-row flex px-1">
        <Wordmark />
      </div>
      <button
        type="button"
        onClick={openPalette}
        aria-label="Search"
        title="Search (Ctrl K)"
        className="rail-row mt-5 flex h-10 shrink-0 items-center gap-2.5 rounded-control border border-line bg-surface px-3 text-small text-ink-soft transition-colors hover:border-line-strong hover:text-ink"
      >
        <Search aria-hidden className="size-4 shrink-0" />
        <span className="rail-wide-inline flex-1 text-left">Search</span>
        <kbd className="rail-wide-inline font-sans text-caption text-ink-faint">Ctrl K</kbd>
      </button>
      <nav aria-label="Main" className="-mr-2 mt-3 flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto pb-4 pr-2 [scrollbar-width:thin]">
        <MenuLink item={TODAY} active={current === TODAY.href} Icon={TODAY.Icon} indent={false} />
        {favoriteItems.length > 0 && (() => {
          const favOpen = isOpen("favorites");
          const favHere = favoriteItems.some((i) => i.href === current);
          return (
            <div className="mt-1 border-b border-line/70 pb-1.5">
              <button
                type="button"
                data-rail-group
                aria-expanded={favOpen || flyout?.id === "favorites"}
                aria-controls="menu-favorites"
                title="Favorites"
                onClick={(e) => {
                  if (!narrow()) return toggle("favorites");
                  const top = Math.min(e.currentTarget.getBoundingClientRect().top, window.innerHeight - 40 * (favoriteItems.length + 2));
                  setFlyout(flyout?.id === "favorites" ? null : { id: "favorites", top: Math.max(8, top) });
                }}
                className={`rail-row relative flex h-10 w-full items-center gap-3 rounded-control px-3 text-left text-body transition-colors hover:bg-surface-sunk hover:text-ink ${favHere ? "text-ink" : "text-ink-soft"} ${flyout?.id === "favorites" ? "bg-surface-sunk" : ""}`}
              >
                {favHere && <span aria-hidden className="rail-narrow absolute bottom-1.5 left-[calc(var(--rail-px)*-1)] top-1.5 w-[3px] rounded-r bg-brass" />}
                <Star aria-hidden className={`size-[18px] shrink-0 text-brass-text ${favHere ? "fill-current" : ""}`} strokeWidth={2} />
                <span className={`rail-wide-inline flex-1 ${favHere ? "font-semibold" : ""}`}>Favorites</span>
                <ChevronRight aria-hidden className={`rail-wide-inline size-4 shrink-0 text-ink-faint transition-transform duration-150 ${favOpen ? "rotate-90" : ""}`} />
              </button>
              {flyout?.id === "favorites" && (
                <div
                  data-rail-flyout
                  role="group"
                  aria-label="Favorites"
                  style={{ top: flyout.top }}
                  className="rail-narrow animate-pop fixed left-[4.25rem] z-[70] max-h-[calc(100dvh-1rem)] w-60 flex-col overflow-y-auto rounded-panel border border-line-strong bg-paper p-2 shadow-[var(--shadow-popover)]"
                >
                  <p className="px-2 pb-1 pt-0.5 font-display text-h3">Favorites</p>
                  <ul className="flex flex-col gap-px">
                    {favoriteItems.map((i) => (
                      <li key={i.href} className="group/item flex items-center gap-1">
                        <Link href={i.href} aria-current={current === i.href ? "page" : undefined} className={`flex min-h-9 flex-1 items-center rounded-control px-2 text-small transition-colors ${current === i.href ? "bg-surface font-semibold text-ink" : "text-ink-soft hover:bg-surface-sunk hover:text-ink"}`}>
                          {i.label}
                        </Link>
                        <button
                          type="button"
                          onClick={() => toggleMenuFavorite(i.href)}
                          aria-label={`Remove ${i.label} from Favorites`}
                          title="Remove from Favorites"
                          className="grid size-7 shrink-0 place-items-center rounded-[4px] text-brass-text hover:bg-surface-sunk"
                        >
                          <Star aria-hidden className="size-3.5 fill-current" />
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {favOpen && (
                <ul id="menu-favorites" className="rail-wide flex-col gap-px pb-0.5">
                  {favoriteItems.map((i) => (
                    <li key={i.href}>
                      <MenuLink item={i} active={current === i.href} pinned onTogglePin={() => toggleMenuFavorite(i.href)} />
                    </li>
                  ))}
                </ul>
              )}
            </div>
          );
        })()}
        {MENU.map((g) => {
          const open = isOpen(g.id);
          const here = !inFavorites && g.items.some((i) => i.href === current);
          const items = shownItems(g, all, current);
          if (items.length === 0) return null;
          // A group with a single top-level page (like Watch, whose sub-pages live in SectionTabs) renders directly as one clean link.
          if (g.items.length === 1) {
            return (
              <div key={g.id} className="mt-1">
                <MenuLink
                  item={{ ...items[0], label: g.label }}
                  active={current === items[0].href}
                  Icon={g.Icon}
                  indent={false}
                  pinned={showFavorites ? favoriteSet.has(items[0].href) : undefined}
                  onTogglePin={showFavorites ? () => toggleMenuFavorite(items[0].href) : undefined}
                />
              </div>
            );
          }
          return (
            <div key={g.id} className="mt-1">
              <button
                type="button"
                data-rail-group
                aria-expanded={open || flyout?.id === g.id}
                aria-controls={`menu-${g.id}`}
                title={g.label}
                onClick={(e) => {
                  if (!narrow()) return toggle(g.id);
                  const top = Math.min(e.currentTarget.getBoundingClientRect().top, window.innerHeight - 40 * (items.length + 2));
                  setFlyout(flyout?.id === g.id ? null : { id: g.id, top: Math.max(8, top) });
                }}
                className={`rail-row relative flex h-10 w-full items-center gap-3 rounded-control px-3 text-left text-body transition-colors hover:bg-surface-sunk hover:text-ink ${here ? "text-ink" : "text-ink-soft"} ${flyout?.id === g.id ? "bg-surface-sunk" : ""}`}
              >
                {here && <span aria-hidden className="rail-narrow absolute bottom-1.5 left-[calc(var(--rail-px)*-1)] top-1.5 w-[3px] rounded-r bg-brass" />}
                <g.Icon aria-hidden className={`size-[18px] shrink-0 ${here ? "text-brass-text" : ""}`} strokeWidth={2} />
                <span className={`rail-wide-inline flex-1 ${here ? "font-semibold" : ""}`}>{g.label}</span>
                <ChevronRight aria-hidden className={`rail-wide-inline size-4 shrink-0 text-ink-faint transition-transform duration-150 ${open ? "rotate-90" : ""}`} />
              </button>
              {flyout?.id === g.id && (
                <div
                  data-rail-flyout
                  role="group"
                  aria-label={g.label}
                  style={{ top: flyout.top }}
                  className="rail-narrow animate-pop fixed left-[4.25rem] z-[70] max-h-[calc(100dvh-1rem)] w-60 flex-col overflow-y-auto rounded-panel border border-line-strong bg-paper p-2 shadow-[var(--shadow-popover)]"
                >
                  <p className="px-2 pb-1 pt-0.5 font-display text-h3">{g.label}</p>
                  <ul className="flex flex-col gap-px">
                    {items.map((i) => {
                      const pinned = favoriteSet.has(i.href);
                      return (
                        <li key={i.href} className="group/item flex items-center gap-1">
                          <Link href={i.href} aria-current={current === i.href ? "page" : undefined} className={`flex min-h-9 flex-1 items-center rounded-control px-2 text-small transition-colors ${current === i.href ? "bg-surface font-semibold text-ink" : "text-ink-soft hover:bg-surface-sunk hover:text-ink"}`}>
                            {i.label}
                          </Link>
                          {showFavorites && (
                            <button
                              type="button"
                              onClick={() => toggleMenuFavorite(i.href)}
                              aria-label={pinned ? `Remove ${i.label} from Favorites` : `Pin ${i.label} to Favorites`}
                              title={pinned ? "Remove from Favorites" : "Pin to Favorites"}
                              className={`grid size-7 shrink-0 place-items-center rounded-[4px] transition-opacity hover:bg-surface-sunk ${pinned ? "text-brass-text" : "text-ink-faint opacity-0 hover:text-brass-text focus-visible:opacity-100 group-hover/item:opacity-100"}`}
                            >
                              <Star aria-hidden className={`size-3.5 ${pinned ? "fill-current" : ""}`} />
                            </button>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}
              {open && (
                <ul id={`menu-${g.id}`} className="rail-wide flex-col gap-px pb-1">
                  {items.map((i) => (
                    <li key={i.href}>
                      <MenuLink
                        item={i}
                        active={current === i.href}
                        pinned={showFavorites ? favoriteSet.has(i.href) : undefined}
                        onTogglePin={showFavorites ? () => toggleMenuFavorite(i.href) : undefined}
                      />
                    </li>
                  ))}
                </ul>
              )}
            </div>
          );
        })}
        <div className="mt-2 border-t border-line pt-2">
          {FOOTER_ITEMS.filter((i) => i.href !== "/settings" && (i.href !== "/coach" || !coachAvailable)).map((i) => (
            <MenuLink key={i.href} item={i} active={current === i.href} Icon={i.href === "/coach" ? MessageCircleQuestion : LifeBuoy} indent={false} />
          ))}
        </div>
      </nav>

      <div className="mt-3 flex shrink-0 flex-col gap-2.5">
        {/* Experience mode switcher: Learner (<1200 ELO) vs Advanced (1200+ ELO). */}
        <div className="rail-wide flex-col gap-1" role="group" aria-label="Experience mode">
          <div className="grid grid-cols-2 rounded-control border border-line bg-surface-sunk p-0.5">
            <button
              type="button"
              aria-pressed={!isAdvanced}
              onClick={() => {
                setFlyout(null);
                setMode("learner");
              }}
              title="Learner mode (up to 1200 ELO): calm menus, plain-English reviews, core training"
              className={`h-7 rounded-[5px] text-caption font-semibold transition-colors ${!isAdvanced ? "border border-line-strong/80 bg-surface text-ink shadow-[var(--shadow-xs)]" : "border border-transparent text-ink-soft hover:text-ink"}`}
            >
              Learner
            </button>
            <button
              type="button"
              aria-pressed={isAdvanced}
              onClick={() => {
                setFlyout(null);
                setMode("advanced");
              }}
              title="Advanced mode (1200+ ELO): full repertoire, databases, deep analysis and all tools"
              className={`h-7 rounded-[5px] text-caption font-semibold transition-colors ${isAdvanced ? "border border-line-strong/80 bg-surface text-ink shadow-[var(--shadow-xs)]" : "border border-transparent text-ink-soft hover:text-ink"}`}
            >
              1200+
            </button>
          </div>
        </div>
        <button
          type="button"
          aria-pressed={isAdvanced}
          onClick={() => {
            setFlyout(null);
            setMode(isAdvanced ? "learner" : "advanced");
          }}
          aria-label={isAdvanced ? "Switch to Learner mode (under 1200)" : "Switch to Advanced mode (1200+)"}
          title={isAdvanced ? "Advanced (1200+) — click for Learner mode" : "Learner (<1200) — click for Advanced (1200+) tools"}
          className="rail-narrow mx-auto size-9 items-center justify-center rounded-control text-ink-soft transition-colors hover:bg-surface-sunk hover:text-ink"
        >
          <SlidersHorizontal aria-hidden className={`size-4 ${isAdvanced ? "text-brass-text" : ""}`} />
        </button>
        <AskCoachRailButton />
        <div className="rail-row flex flex-wrap items-center gap-0.5">
          <ThemeToggle />
          <span className="rail-wide flex-1" />
          <span className="rail-wide items-center gap-0.5">
            <SoundToggle />
            <button type="button" onClick={openShortcuts} aria-label="Keyboard shortcuts" title="Keyboard shortcuts (?)" className={iconButton}>
              <Keyboard aria-hidden className="size-4" />
            </button>
          </span>
          <Link href="/settings" aria-label="Settings" title="Settings" aria-current={pathname === "/settings" ? "page" : undefined} className={`${iconButton} ${pathname === "/settings" ? "bg-surface text-ink" : ""}`}>
            <Settings aria-hidden className="size-4" />
          </Link>
          {/* Narrow or full: remembered on this device. Both icons are drawn; the stylesheet shows the one that applies. */}
          {/* The switch itself is made by the small script in the layout (data-rail-toggle), so the first press works while the page is still loading. */}
          <button
            type="button"
            data-rail-toggle
            onClick={() => setFlyout(null)}
            aria-label="Make the menu narrower or wider"
            title="Narrow or full menu"
            className={iconButton}
          >
            <PanelLeftClose aria-hidden className="rail-wide size-4" />
            <PanelLeftOpen aria-hidden className="rail-narrow size-4" />
          </button>
        </div>
      </div>
    </aside>
    </>
  );
}

const CLOSE_SHEETS_EVENT = "bastion:close-mobile-sheets";
const mobileIconBtn = "grid size-11 place-items-center rounded-full text-ink-soft transition-colors active:scale-95 active:bg-surface-sunk hover:bg-surface-sunk hover:text-ink";

function MobileHeader() {
  return (
    <header className="app-mobile-header sticky top-0 z-40 border-b border-line/60 bg-paper/92 pt-[env(safe-area-inset-top)] backdrop-blur-md lg:hidden">
      <div className="flex h-14 items-center justify-between px-3">
        <div
          onClick={() => {
            haptic("tap");
            window.dispatchEvent(new Event(CLOSE_SHEETS_EVENT));
          }}
        >
          <Wordmark />
        </div>
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={() => {
              haptic("tap");
              window.dispatchEvent(new Event(CLOSE_SHEETS_EVENT));
              openPalette();
            }}
            aria-label="Search"
            className={mobileIconBtn}
          >
            <Search aria-hidden className="size-5" strokeWidth={2} />
          </button>
          <AskCoachHeaderButton className={mobileIconBtn} />
          <Link
            href="/settings"
            onClick={() => {
              haptic("tap");
              window.dispatchEvent(new Event(CLOSE_SHEETS_EVENT));
            }}
            aria-label="Settings"
            className={mobileIconBtn}
          >
            <Settings aria-hidden className="size-5" strokeWidth={2} />
          </Link>
        </div>
      </div>
    </header>
  );
}

/**
 * Material Design 3 (M3) Navigation Bar: Today, Learn, My games, Train, and More — fixed across both
 * Learner and Advanced modes so muscle memory never shifts. Active destination uses the canonical
 * 64×32px M3 stadium pill indicator; launcher menus use M3 Modal Bottom Sheets with drag-to-dismiss.
 */
interface Tab {
  id: string;
  label: string;
  Icon: LucideIcon;
  groups: MenuGroup[];
  extra?: MenuItem[];
}
const group = (...ids: MenuGroup["id"][]) => MENU.filter((g) => ids.includes(g.id));
const TABS: Tab[] = [
  { id: "learn", label: "Learn", Icon: GraduationCap, groups: group("learn") },
  { id: "games", label: "My games", Icon: Swords, groups: group("games") },
  { id: "play", label: "Train", Icon: Crosshair, groups: group("play") },
  { id: "more", label: "More", Icon: Menu, groups: group("watch", "repertoire", "reference"), extra: FOOTER_ITEMS.filter((i) => i.href !== "/settings" && i.href !== "/coach") },
];

const THEME_ORDER = ["system", "light", "dark"] as const;
const THEME_LABEL = { system: "Auto theme", light: "Light", dark: "Dark" } as const;

function MobileMoreQuickControls() {
  const [theme, setTheme] = useTheme();
  const [soundOn, setSoundOn] = usePref("sound");
  const { isAdvanced, setMode } = useExperience();
  const nextTheme = THEME_ORDER[(THEME_ORDER.indexOf(theme) + 1) % THEME_ORDER.length];
  const ThemeIcon = theme === "light" ? Sun : theme === "dark" ? Moon : Monitor;

  return (
    <div className="mb-3 flex flex-col gap-2.5">
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => {
            haptic("tap");
            setTheme(nextTheme);
          }}
          className="m3-press flex h-11 items-center justify-center gap-2 rounded-full border border-line bg-surface-sunk/70 px-3.5 text-small font-semibold text-ink"
        >
          <ThemeIcon aria-hidden className="size-4 text-brass-text" />
          <span>{THEME_LABEL[theme]}</span>
        </button>
        <button
          type="button"
          aria-pressed={soundOn}
          onClick={() => {
            const next = !soundOn;
            setSoundOn(next);
            if (next) setTimeout(() => playMoveSound("move"), 0);
          }}
          className={`m3-press flex h-11 items-center justify-center gap-2 rounded-full border px-3.5 text-small font-semibold transition-colors ${
            soundOn ? "border-brass/40 bg-brass-wash text-ink" : "border-line bg-surface-sunk/70 text-ink-soft"
          }`}
        >
          {soundOn ? <Volume2 aria-hidden className="size-4 text-brass-text" /> : <VolumeX aria-hidden className="size-4" />}
          <span>{soundOn ? "Sound on" : "Sound off"}</span>
        </button>
      </div>
      {/* M3 Segmented Button for Learner / Advanced (1200+) */}
      <div role="group" aria-label="Experience mode" className="grid grid-cols-2 overflow-hidden rounded-full border border-line-strong bg-surface-sunk/60 p-0.5">
        <button
          type="button"
          aria-pressed={!isAdvanced}
          onClick={() => {
            haptic("tap");
            setMode("learner");
          }}
          className={`flex h-10 items-center justify-center gap-1.5 rounded-full text-small font-semibold transition-colors ${
            !isAdvanced ? "bg-brass-wash text-ink shadow-[var(--shadow-xs)]" : "text-ink-soft"
          }`}
        >
          {!isAdvanced && <Check aria-hidden className="size-3.5 text-brass-text" strokeWidth={2.5} />}
          Learner (&lt;1200)
        </button>
        <button
          type="button"
          aria-pressed={isAdvanced}
          onClick={() => {
            haptic("tap");
            setMode("advanced");
          }}
          className={`flex h-10 items-center justify-center gap-1.5 rounded-full text-small font-semibold transition-colors ${
            isAdvanced ? "bg-brass-wash text-ink shadow-[var(--shadow-xs)]" : "text-ink-soft"
          }`}
        >
          {isAdvanced && <Check aria-hidden className="size-3.5 text-brass-text" strokeWidth={2.5} />}
          Advanced (1200+)
        </button>
      </div>
    </div>
  );
}

function TabBar() {
  const pathname = usePathname();
  const current = activeHref(pathname);
  const [sheet, setSheet] = useState<string | null>(null);
  const [shownFor, setShownFor] = useState(pathname);
  if (shownFor !== pathname) {
    setShownFor(pathname);
    setSheet(null);
  }

  useEffect(() => {
    const close = () => setSheet(null);
    window.addEventListener(CLOSE_SHEETS_EVENT, close);
    return () => window.removeEventListener(CLOSE_SHEETS_EVENT, close);
  }, []);

  const { isAdvanced } = useExperience();
  const [favoritesEnabled] = usePref("menuFavorites");
  const favorites = useMenuFavorites();
  const all = isAdvanced;
  const here = activeGroup(pathname);
  const activeTab = current === "/" ? "today" : (TABS.find((t) => (here && t.groups.includes(here)) || t.extra?.some((i) => i.href === current))?.id ?? null);
  const open = TABS.find((t) => t.id === sheet) ?? null;

  const pinnedItems = favoritesEnabled
    ? favorites
        .map((href) => pinnableByHref(href))
        .filter((x): x is NonNullable<typeof x> => !!x)
    : [];

  return (
    <>
      <BottomSheet open={!!open} onClose={() => setSheet(null)} label={open?.label ?? "Menu"} title={open?.label} aboveTabBar>
        {open && open.id === "more" ? (
          <div className="flex flex-col gap-3 pb-2">
            <MobileMoreQuickControls />

            {pinnedItems.length > 0 && (
              <section aria-label="Favorites">
                <h3 className="mb-2 flex items-center gap-1.5 px-1 text-caption font-semibold uppercase tracking-[0.06em] text-ink-soft">
                  <Star aria-hidden className="size-3.5 fill-brass text-brass" />
                  Favorites
                </h3>
                <div className="flex flex-wrap gap-2">
                  {pinnedItems.map((item) => {
                    const isHere = current === item.href;
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        onClick={() => {
                          haptic("tap");
                          setSheet(null);
                        }}
                        aria-current={isHere ? "page" : undefined}
                        className={`m3-press inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-small font-semibold transition-colors ${
                          isHere ? "border-brass/60 bg-brass-wash text-ink" : "border-line bg-surface-sunk/60 text-ink"
                        }`}
                      >
                        {item.label}
                      </Link>
                    );
                  })}
                </div>
              </section>
            )}

            {/* Organized 2-column M3 tonal launcher cards for Watch, Repertoire, Reference, Help */}
            {open.groups.map((g) => {
              const items = shownItems(g, all, current);
              if (items.length === 0) return null;
              return (
                <section key={g.id} aria-label={g.label}>
                  <h3 className="mb-2 px-1 text-caption font-semibold uppercase tracking-[0.06em] text-ink-soft">{g.label}</h3>
                  <ul className="grid grid-cols-2 gap-2">
                    {items.map((i) => {
                      const isHere = current === i.href;
                      return (
                        <li key={i.href}>
                          <Link
                            href={i.href}
                            onClick={() => {
                              haptic("tap");
                              setSheet(null);
                            }}
                            aria-current={isHere ? "page" : undefined}
                            className={`m3-press flex min-h-[54px] items-center gap-2.5 rounded-2xl border px-3 py-2.5 text-small font-semibold transition-colors ${
                              isHere ? "border-brass/60 bg-brass-wash text-ink" : "border-line/80 bg-surface-sunk/55 text-ink"
                            }`}
                          >
                            <span className={`grid size-8 shrink-0 place-items-center rounded-full ${isHere ? "bg-surface text-brass-text" : "bg-surface text-ink-soft"}`}>
                              <g.Icon aria-hidden className="size-4" />
                            </span>
                            <span className="min-w-0 truncate">{g.items.length === 1 ? g.label : i.label}</span>
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              );
            })}

            {open.extra && open.extra.length > 0 && (
              <div className="border-t border-line pt-2.5">
                <ul className="grid grid-cols-2 gap-2">
                  {open.extra.map((i) => {
                    const isHere = current === i.href;
                    return (
                      <li key={i.href}>
                        <Link
                          href={i.href}
                          onClick={() => {
                            haptic("tap");
                            setSheet(null);
                          }}
                          aria-current={isHere ? "page" : undefined}
                          className={`m3-press flex min-h-[48px] items-center gap-2.5 rounded-2xl border px-3 py-2 text-small font-semibold transition-colors ${
                            isHere ? "border-brass/60 bg-brass-wash text-ink" : "border-line/80 bg-surface-sunk/55 text-ink"
                          }`}
                        >
                          <span className="grid size-8 shrink-0 place-items-center rounded-full bg-surface text-ink-soft">
                            <LifeBuoy aria-hidden className="size-4" />
                          </span>
                          <span className="truncate">{i.label}</span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </div>
        ) : open ? (
          <div className="flex flex-col gap-1.5 pb-2">
            {open.groups.map((g) => {
              const items = shownItems(g, all, current);
              if (items.length === 0) return null;
              return (
                <ul key={g.id} className="flex flex-col gap-1.5">
                  {items.map((i) => {
                    const isHere = current === i.href;
                    return (
                      <li key={i.href}>
                        <Link
                          href={i.href}
                          onClick={() => {
                            haptic("tap");
                            setSheet(null);
                          }}
                          aria-current={isHere ? "page" : undefined}
                          className={`m3-press flex min-h-[56px] items-center gap-3.5 rounded-2xl border px-3.5 py-2.5 transition-colors ${
                            isHere ? "border-brass/50 bg-brass-wash text-ink" : "border-transparent bg-surface-sunk/45 text-ink active:bg-surface-sunk"
                          }`}
                        >
                          <span className={`grid size-10 shrink-0 place-items-center rounded-full ${isHere ? "bg-surface text-brass-text shadow-[var(--shadow-xs)]" : "bg-surface text-ink-soft"}`}>
                            <g.Icon aria-hidden className="size-5" />
                          </span>
                          <span className="min-w-0 flex-1 text-body font-semibold">{g.items.length === 1 ? g.label : i.label}</span>
                          {isHere ? (
                            <Check aria-hidden className="size-4 shrink-0 text-brass-text" strokeWidth={2.5} />
                          ) : (
                            <ChevronRight aria-hidden className="size-4 shrink-0 text-ink-faint" />
                          )}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              );
            })}
          </div>
        ) : null}
      </BottomSheet>

      <nav aria-label="Main" className="app-tab-bar fixed inset-x-0 bottom-0 z-50 border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md lg:hidden">
        <ul className="mx-auto grid max-w-lg grid-cols-5 px-1">
          <li>
            <Link
              href="/"
              onClick={() => {
                haptic("tap");
                setSheet(null);
              }}
              aria-current={activeTab === "today" ? "page" : undefined}
              className="group flex h-[76px] flex-col items-center justify-center gap-1"
            >
              <span
                className={`grid h-8 w-16 place-items-center rounded-full transition-all duration-200 group-active:scale-95 ${
                  activeTab === "today" && !sheet ? "bg-brass-wash text-brass-text" : "text-ink-soft"
                }`}
              >
                <House aria-hidden className="size-[22px]" strokeWidth={activeTab === "today" && !sheet ? 2.25 : 1.75} />
              </span>
              <span className={`text-[12px] leading-none tracking-[0.01em] ${activeTab === "today" && !sheet ? "font-semibold text-ink" : "font-medium text-ink-soft"}`}>
                Today
              </span>
            </Link>
          </li>
          {TABS.map((t) => {
            const isOpen = sheet === t.id;
            const isCurrent = activeTab === t.id && !sheet;
            const lit = isOpen || isCurrent;
            return (
              <li key={t.id}>
                <button
                  type="button"
                  aria-expanded={isOpen}
                  aria-haspopup="dialog"
                  onClick={() => {
                    haptic("tap");
                    setSheet(isOpen ? null : t.id);
                  }}
                  className="group flex h-[76px] w-full flex-col items-center justify-center gap-1"
                >
                  <span
                    className={`grid h-8 w-16 place-items-center rounded-full transition-all duration-200 group-active:scale-95 ${
                      lit ? "bg-brass-wash text-brass-text" : "text-ink-soft"
                    }`}
                  >
                    <t.Icon aria-hidden className="size-[22px]" strokeWidth={lit ? 2.25 : 1.75} />
                  </span>
                  <span className={`text-[12px] leading-none tracking-[0.01em] ${lit ? "font-semibold text-ink" : "font-medium text-ink-soft"}`}>
                    {t.label}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </nav>
    </>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const inWorkspace = useHasWorkspace();
  // First-launch setup and the second-screen glance view get the whole screen.
  if (pathname.startsWith("/welcome") || pathname.startsWith("/glance")) return <main>{children}</main>;
  return (
    <div className="flex min-h-dvh">
      <Rail />
      <div className="flex min-w-0 flex-1 flex-col">
        {!inWorkspace && <MobileHeader />}
        <main
          className={`app-main min-w-0 flex-1 px-4 sm:px-6 lg:px-8 lg:pb-8 lg:pt-6 ${
            inWorkspace ? "pb-[calc(1rem+env(safe-area-inset-bottom))] pt-0" : "pb-[calc(5.75rem+env(safe-area-inset-bottom))] pt-4"
          }`}
        >
          {children}
        </main>
      </div>
      {!inWorkspace && <TabBar />}
      <AskCoach />
      <CommandPalette />
      <GlobalKeys />
      <TrailKeeper />
      <AutoSync />
    </div>
  );
}

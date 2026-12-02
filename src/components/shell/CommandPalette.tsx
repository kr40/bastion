"use client";

import { ArrowRight, BookOpen, CornerDownLeft, Microscope, Search, Settings2, Swords } from "lucide-react";
import { useRouter } from "next/navigation";
import { type ReactNode, useEffect, useMemo, useState } from "react";
import { Dialog, Kbd } from "@/components/ui/Dialog";
import { applyTheme } from "@/components/ui/ThemeToggle";
import { validateFen } from "@/lib/chess/position";
import { getPref, setChoice, setPref } from "@/lib/prefs";
import { DESTINATIONS } from "./nav";
import { OPEN_PALETTE, openShortcuts } from "./events";
import { fold } from "@/lib/text/fold";

export interface PaletteOpening {
  slug: string;
  name: string;
  side: "white" | "black";
}

interface Item {
  id: string;
  group: "Go to" | "Openings" | "Lessons" | "Your games" | "Actions";
  label: string;
  hint?: string;
  keywords?: string;
  icon: ReactNode;
  run: () => void;
}

interface GameRow {
  id: string;
  white: string;
  black: string;
  result: string;
  playerColor: "white" | "black" | null;
  openingName: string | null;
  eco: string | null;
  playedAt: string | null;
}

let gamesCache: GameRow[] | null = null;
let indexCache: { openings: PaletteOpening[]; lessons: PaletteLesson[] } | null = null;

/** Every query word must appear somewhere; earlier and whole-word matches rank higher. Accents do not count: "polgar" finds Polgár. */
function score(text: string, words: string[]): number {
  if (words.length === 0) return 1;
  const t = fold(text);
  let s = 0;
  for (const w of words) {
    const at = t.indexOf(w);
    if (at < 0) return 0;
    s += at === 0 ? 3 : t[at - 1] === " " ? 2 : 1;
  }
  return s;
}

/**
 * Ctrl+K: jump anywhere, open an opening or one of your games, or change a
 * setting, by typing a few letters. A FEN pasted here opens on the analysis board.
 */
/** A lesson that is not an opening: a checkmate, a tactic, a middlegame lesson, an ending or a famous game. */
export interface PaletteLesson {
  name: string;
  href: string;
  subject: string;
}

export function CommandPalette({ openings: initialOpenings, lessons: initialLessons }: { openings?: PaletteOpening[]; lessons?: PaletteLesson[] } = {}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [games, setGames] = useState<GameRow[] | null>(gamesCache);
  const [catalog, setCatalog] = useState<{ openings: PaletteOpening[]; lessons: PaletteLesson[] } | null>(
    initialOpenings ? { openings: initialOpenings, lessons: initialLessons ?? [] } : indexCache,
  );
  const openings = catalog?.openings ?? [];
  const lessons = catalog?.lessons ?? [];

  useEffect(() => {
    const show = () => {
      setQuery("");
      setActive(0);
      setOpen(true);
    };
    window.addEventListener(OPEN_PALETTE, show);
    return () => window.removeEventListener(OPEN_PALETTE, show);
  }, []);

  // Games and the openings/lessons search index are fetched lazily the first time the palette opens.
  useEffect(() => {
    if (!open) return;
    if (!gamesCache) {
      fetch("/api/games")
        .then((r) => r.json() as Promise<{ games: GameRow[] }>)
        .then((d) => {
          gamesCache = d.games;
          setGames(d.games);
        })
        .catch(() => {});
    }
    if (!indexCache && !initialOpenings) {
      fetch("/api/search-index")
        .then((r) => r.json() as Promise<{ openings: PaletteOpening[]; lessons: PaletteLesson[] }>)
        .then((d) => {
          indexCache = d;
          setCatalog(d);
        })
        .catch(() => {});
    }
  }, [open, initialOpenings]);

  const close = () => setOpen(false);
  const go = (href: string) => () => {
    close();
    router.push(href);
  };
  const act = (fn: () => void) => () => {
    close();
    fn();
  };

  const items = useMemo<Item[]>(() => {
    const q = query.trim();
    const words = fold(q).split(/\s+/).filter(Boolean);
    const out: (Item & { s: number })[] = [];
    const push = (item: Item, weight = 0) => {
      const s = score(`${item.label} ${item.hint ?? ""} ${item.keywords ?? ""}`, words);
      if (s > 0) out.push({ ...item, s: s + weight });
    };

    // A pasted position goes straight to the analysis board.
    if (q.split("/").length === 8) {
      const v = validateFen(q);
      if ("fen" in v) {
        out.push({ id: "fen", group: "Actions", label: "Analyze this position", hint: "FEN", icon: <Microscope className="size-4" />, run: go(`/analysis?fen=${encodeURIComponent(v.fen)}`), s: 100 });
      }
    }

    for (const d of DESTINATIONS) {
      push({ id: `go:${d.href}`, group: "Go to", label: d.label, hint: d.area === d.label ? undefined : d.area, keywords: d.keywords, icon: <ArrowRight className="size-4" />, run: go(d.href) }, words.length ? 1 : 0);
    }

    const actions: { label: string; keywords: string; fn: () => void }[] = [
      { label: "Theme: light", keywords: "appearance color colour mode", fn: () => applyTheme("light") },
      { label: "Theme: dark", keywords: "appearance color colour mode night", fn: () => applyTheme("dark") },
      { label: "Theme: match device", keywords: "appearance color colour mode system", fn: () => applyTheme("system") },
      { label: getPref("sound") ? "Turn move sounds off" : "Turn move sounds on", keywords: "audio mute", fn: () => setPref("sound", !getPref("sound")) },
      { label: "Notation: letters (Nc6)", keywords: "san moves figurine", fn: () => setChoice("notation", "letters") },
      { label: "Notation: figurines", keywords: "san moves icons pieces", fn: () => setChoice("notation", "figurine") },
      { label: "Board size: fit the window", keywords: "bigger large", fn: () => setChoice("boardSize", "fit") },
      { label: "Board size: medium", keywords: "smaller", fn: () => setChoice("boardSize", "medium") },
      { label: "Keyboard shortcuts", keywords: "keys help ?", fn: () => openShortcuts() },
    ];
    for (const a of actions) {
      if (words.length) push({ id: `act:${a.label}`, group: "Actions", label: a.label, keywords: a.keywords, icon: <Settings2 className="size-4" />, run: act(a.fn) });
    }

    if (words.length) {
      for (const o of openings) {
        push({ id: `op:${o.slug}`, group: "Openings", label: o.name, hint: o.side === "white" ? "as White" : "as Black", keywords: "opening lesson", icon: <BookOpen className="size-4" />, run: go(`/learn/${o.slug}`) });
      }
      for (const l of lessons) {
        push({ id: `lesson:${l.href}`, group: "Lessons", label: l.name, hint: l.subject, keywords: "lesson", icon: <BookOpen className="size-4" />, run: go(l.href) });
      }
      for (const g of games ?? []) {
        const opp = g.playerColor === "white" ? g.black : g.playerColor === "black" ? g.white : `${g.white} vs ${g.black}`;
        push({
          id: `game:${g.id}`,
          group: "Your games",
          label: `${opp}${g.openingName ? `, ${g.openingName}` : ""}`,
          hint: [g.result, g.playedAt?.slice(0, 10)].filter(Boolean).join("  "),
          keywords: `${g.eco ?? ""} game`,
          icon: <Swords className="size-4" />,
          run: go(`/games/${g.id}`),
        });
      }
    }

    const order: Item["group"][] = ["Go to", "Openings", "Lessons", "Your games", "Actions"];
    // Best matches first within each group, a few per group, groups in a fixed order.
    const grouped = order.flatMap((group) =>
      out
        .filter((i) => i.group === group)
        .sort((a, b) => b.s - a.s)
        .slice(0, group === "Go to" && !words.length ? DESTINATIONS.length : group === "Your games" ? 6 : 5),
    );
    if (out[0]?.id === "fen") grouped.unshift(out[0]);
    return grouped.filter((item, i, all) => all.findIndex((x) => x.id === item.id) === i);
    // `go` and `act` only close over stable values.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, openings, games]);

  if (!open) return null;
  const current = Math.min(active, Math.max(0, items.length - 1));

  return (
    <Dialog label="Command palette" onClose={close} position="top" width="max-w-2xl" showClose={false}>
      <div className="flex items-center gap-3 border-b border-line px-4">
        <Search aria-hidden className="size-5 shrink-0 text-ink-soft" />
        <input
          data-autofocus
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(0);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setActive((a) => Math.min(items.length - 1, a + 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setActive((a) => Math.max(0, a - 1));
            } else if (e.key === "Enter") {
              e.preventDefault();
              items[current]?.run();
            }
          }}
          placeholder="Go to a screen, an opening or a game, or paste a FEN"
          aria-label="Search commands"
          aria-controls="palette-results"
          aria-activedescendant={items[current] ? `palette-${current}` : undefined}
          className="h-14 w-full bg-transparent text-body outline-none placeholder:text-ink-faint"
        />
        <span className="hidden sm:inline-flex">
          <Kbd>Esc</Kbd>
        </span>
        <button
          type="button"
          onClick={close}
          className="inline-flex h-9 shrink-0 items-center rounded-full px-3 text-small font-semibold text-brass-text active:bg-surface-sunk sm:hidden"
        >
          Cancel
        </button>
      </div>
      <ul id="palette-results" role="listbox" aria-label="Results" className="max-h-[55dvh] overflow-y-auto overscroll-contain py-2 sm:max-h-[60vh]">
        {items.length === 0 && <li className="px-4 py-6 text-center text-small text-ink-soft">Nothing matches &quot;{query}&quot;.</li>}
        {items.map((item, i) => (
          <li key={item.id} role="presentation">
            {(i === 0 || items[i - 1].group !== item.group) && <p className="px-4 pb-1 pt-2 text-caption font-semibold text-ink-soft">{item.group}</p>}
            <button
              type="button"
              id={`palette-${i}`}
              role="option"
              aria-selected={i === current}
              onMouseMove={() => setActive(i)}
              onClick={item.run}
              className={`flex min-h-[48px] w-full items-center gap-3 px-4 py-2 text-left text-small sm:min-h-0 ${i === current ? "bg-surface-sunk text-ink" : "text-ink"}`}
            >
              <span aria-hidden className="text-ink-soft">
                {item.icon}
              </span>
              <span className="min-w-0 flex-1 truncate font-semibold">{item.label}</span>
              {item.hint && <span className="shrink-0 truncate text-caption text-ink-soft">{item.hint}</span>}
              {i === current && <CornerDownLeft aria-hidden className="hidden size-3.5 shrink-0 text-ink-soft sm:block" />}
            </button>
          </li>
        ))}
      </ul>
      <p className="hidden flex-wrap items-center gap-x-4 gap-y-1 border-t border-line px-4 py-2 text-caption text-ink-soft sm:flex">
        <span className="inline-flex items-center gap-1">
          <Kbd>↑</Kbd>
          <Kbd>↓</Kbd> choose
        </span>
        <span className="inline-flex items-center gap-1">
          <Kbd>Enter</Kbd> open
        </span>
        <span className="inline-flex items-center gap-1">
          <Kbd>?</Kbd> all shortcuts
        </span>
      </p>
    </Dialog>
  );
}

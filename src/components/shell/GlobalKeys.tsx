"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Dialog, Kbd } from "@/components/ui/Dialog";
import { DESTINATIONS } from "./nav";
import { OPEN_SHORTCUTS, dialogOpen, inMedia, openPalette, typingInto } from "./events";

const BOARD: [string[], string][] = [
  [["←", "→"], "Previous and next move"],
  [["↑", "↓"], "Start, and end of the line"],
  [["F"], "Flip the board"],
  [["E"], "Engine on or off"],
  [["Z"], "Focus mode: hide everything but the board and its panel"],
  [["Wheel"], "Scroll over the board to step through moves"],
  [["Right-drag"], "Draw an arrow (Shift red, Alt blue, Shift+Alt yellow); right-click circles a square"],
  [["1", "2", "3"], "Switch the panel beside the board"],
];
const GENERAL: [string[], string][] = [
  [["Ctrl", "K"], "Command palette: go anywhere, open a game or an opening"],
  [["/"], "Command palette"],
  [["?"], "This list"],
  [["Esc"], "Close a dialog or panel"],
];
const TABLES: [string[], string][] = [
  [["↑", "↓"], "Move between rows"],
  [["Enter"], "Open the row"],
];

/**
 * Keys that work on every screen: Ctrl+K and / for the palette, ? for the
 * shortcut list, and "G then a letter" to jump straight to a screen.
 */
export function GlobalKeys() {
  const router = useRouter();
  const [sheet, setSheet] = useState(false);

  useEffect(() => {
    let pendingG = 0;
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        openPalette();
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey || typingInto(e.target) || inMedia(e.target) || dialogOpen()) return;
      if (e.key === "?") {
        e.preventDefault();
        setSheet(true);
      } else if (e.key === "/") {
        e.preventDefault();
        openPalette();
      } else if (pendingG && Date.now() - pendingG < 1500) {
        pendingG = 0;
        const d = DESTINATIONS.find((x) => x.key === e.key.toLowerCase());
        if (d) {
          e.preventDefault();
          router.push(d.href);
        }
      } else if (e.key === "g") {
        pendingG = Date.now();
      }
    };
    const onOpen = () => setSheet(true);
    window.addEventListener("keydown", onKey);
    window.addEventListener(OPEN_SHORTCUTS, onOpen);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener(OPEN_SHORTCUTS, onOpen);
    };
  }, [router]);

  if (!sheet) return null;
  const jumps = DESTINATIONS.filter((d) => d.key);
  return (
    <Dialog label="Keyboard shortcuts" onClose={() => setSheet(false)} width="max-w-3xl">
      <div className="max-h-[80vh] overflow-y-auto px-6 pb-6 pt-5">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <h2 className="text-h3">Keyboard shortcuts</h2>
          <Link href="/help" onClick={() => setSheet(false)} className="text-small font-semibold text-brass-text hover:underline">
            Guides to every part of the app
          </Link>
        </div>
        <div className="mt-4 grid gap-x-10 gap-y-6 md:grid-cols-2">
          <div className="flex flex-col gap-6">
            <Group title="Everywhere" rows={GENERAL} />
            <Group title="On a board" rows={BOARD} />
            <Group title="In tables" rows={TABLES} />
          </div>
          <section>
            <h3 className="text-small font-semibold text-ink-soft">Go to a screen: G, then</h3>
            <ul className="mt-2 grid grid-cols-1 gap-y-1.5 sm:grid-cols-2">
              {jumps.map((d) => (
                <li key={d.href} className="flex items-center gap-2 text-small">
                  <Kbd>{d.key!.toUpperCase()}</Kbd>
                  {d.label}
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>
    </Dialog>
  );
}

function Group({ title, rows }: { title: string; rows: [string[], string][] }) {
  return (
    <section>
      <h3 className="text-small font-semibold text-ink-soft">{title}</h3>
      <ul className="mt-2 flex flex-col gap-1.5">
        {rows.map(([keys, what]) => (
          <li key={what} className="flex items-center gap-3 text-small">
            <span className="flex w-24 shrink-0 gap-1">
              {keys.map((k) => (
                <Kbd key={k}>{k}</Kbd>
              ))}
            </span>
            {what}
          </li>
        ))}
      </ul>
    </section>
  );
}

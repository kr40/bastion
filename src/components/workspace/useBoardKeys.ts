"use client";

import { useEffect, useRef } from "react";
import { toggleFocusMode } from "@/components/board/BoardControls";
import { dialogOpen, typingInto } from "@/components/shell/events";

export interface BoardKeys {
  prev?: () => void;
  next?: () => void;
  first?: () => void;
  last?: () => void;
  flip?: () => void;
  engine?: () => void;
  /** T: show or hide the threat (analysis board). */
  threat?: () => void;
}

/**
 * The same keys on every board screen: arrows to step through moves, F to
 * flip, E for the engine, Z for focus mode. Ignored while typing or while a dialog is open.
 */
export function useBoardKeys(keys: BoardKeys) {
  const ref = useRef(keys);
  useEffect(() => {
    ref.current = keys;
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || typingInto(e.target) || dialogOpen()) return;
      const k = ref.current;
      const map: Record<string, (() => void) | undefined> = {
        ArrowLeft: k.prev,
        ArrowRight: k.next,
        ArrowUp: k.first,
        ArrowDown: k.last,
        Home: k.first,
        End: k.last,
        f: k.flip,
        e: k.engine,
        t: k.threat,
        z: toggleFocusMode,
      };
      const fn = map[e.key];
      if (!fn) return;
      e.preventDefault();
      fn();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}

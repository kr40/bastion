"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { typingInto } from "@/components/shell/events";
import { START_FEN, playUci, uciSquares } from "@/lib/chess/position";

/** A clickable position in a course lesson or book (either a diagram or a linked move). */
export interface CourseStop {
  key: string;
  fen: string;
  uci?: string;
  label: string;
}

/** Shared stop cursor, keyboard navigation (Left/Right), and try-your-own-moves state for courses. */
export function useCourseStops(stops: CourseStop[]) {
  const [at, setAt] = useState(-1);
  const [own, setOwn] = useState<{ fen: string; last: string } | null>(null);
  const [resetToken, setResetToken] = useState(0);

  const go = useCallback(
    (i: number, scroll = false) => {
      if (i < 0 || i >= stops.length) return;
      setAt(i);
      setOwn(null);
      setResetToken((t) => t + 1);
      if (scroll) document.getElementById(`stop-${stops[i].key}`)?.scrollIntoView({ block: "center", behavior: "smooth" });
    },
    [stops],
  );

  useEffect(() => {
    if (stops.length === 0) return;
    const onKey = (e: KeyboardEvent) => {
      if (typingInto(e.target)) return;
      if (e.key === "ArrowRight") {
        e.preventDefault();
        go(Math.min(stops.length - 1, at + 1), true);
      }
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        go(Math.max(0, at - 1), true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [at, go, stops.length]);

  const stop = at >= 0 ? stops[at] : null;
  const fen = own?.fen ?? stop?.fen ?? stops[0]?.fen ?? START_FEN;
  const lastMove = own ? uciSquares(own.last) : stop?.uci ? uciSquares(stop.uci) : undefined;
  const indexOf = (key: string) => stops.findIndex((s) => s.key === key);
  const onTryMove = (uci: string) => {
    const next = playUci(fen, uci);
    if (next) setOwn({ fen: next, last: uci });
  };

  return { at, own, resetToken, stop, fen, lastMove, go, indexOf, onTryMove };
}

/**
 * A course video. Always pauses on unmount so navigating away never leaves audio playing in the background.
 */
export function LessonVideo({ src }: { src: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  useLayoutEffect(() => {
    const video = ref.current;
    return () => video?.pause();
  }, []);
  return (
    <video ref={ref} controls preload="metadata" className="aspect-video w-full rounded-panel bg-black" src={src}>
      <track kind="captions" />
    </video>
  );
}

/** Shared section heading renderer for course book and chapter text. */
export function CourseHeading({ level, text }: { level: number; text: string }) {
  return level === 1 ? (
    <h2 className="mt-8 text-h3 first:mt-0">{text}</h2>
  ) : (
    <h3 className="mt-6 font-sans text-body font-semibold first:mt-0">{text}</h3>
  );
}

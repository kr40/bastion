"use client";

import { RotateCcw } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { dialogOpen, inMedia, typingInto } from "@/components/shell/events";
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
      if (typingInto(e.target) || inMedia(e.target)) return;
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

function formatTime(secs: number): string {
  const s = Math.max(0, Math.floor(secs));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}` : `${m}:${String(r).padStart(2, "0")}`;
}

interface StoredPos {
  time: number;
  updatedAt: number;
}

/**
 * A course video with reliable position persistence (localStorage + server sync),
 * clean keyboard seeking (ArrowLeft/Right ±5s, J/L ±10s, Space/K play/pause),
 * and caption track rendering only when a real subtitle file exists.
 */
export function LessonVideo({ src, courseId, lessonId }: { src: string; courseId?: string; lessonId?: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  const restored = useRef(false);
  const lastSavedAt = useRef(0);
  const lastSavedSec = useRef(-1);
  const pendingTime = useRef<number | null>(null);
  const [resumedAt, setResumedAt] = useState<number | null>(null);
  const [hasCaptions, setHasCaptions] = useState(false);

  const storageKey = courseId && lessonId ? `bastion:video-pos:${courseId}:${lessonId}` : `bastion:video-pos:${src}`;
  const captionsUrl = courseId && lessonId ? `/api/courses/video?id=${encodeURIComponent(courseId)}&lesson=${encodeURIComponent(lessonId)}&captions=1` : null;

  const savePosition = useCallback(
    (time: number, duration: number | undefined, force = false) => {
      if (!Number.isFinite(time) || time < 0) return;
      const now = Date.now();
      const sec = Math.floor(time);
      const finished = Number.isFinite(duration) && (duration as number) > 10 && time >= (duration as number) * 0.96;
      const effective = finished || time < 3 ? 0 : sec;

      if (!force && effective === lastSavedSec.current) return;
      if (!force && now - lastSavedAt.current < 4000) return;
      lastSavedAt.current = now;
      lastSavedSec.current = effective;

      try {
        if (effective === 0) localStorage.removeItem(storageKey);
        else localStorage.setItem(storageKey, JSON.stringify({ time: effective, updatedAt: now } satisfies StoredPos));
      } catch {}

      if (courseId && lessonId) {
        void fetch("/api/courses/video", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ id: courseId, lesson: lessonId, time: effective, duration: Number.isFinite(duration) ? duration : undefined }),
          keepalive: true,
        }).catch(() => {});
      }
    },
    [courseId, lessonId, storageKey],
  );

  // Check whether real sidecar subtitles exist (avoid rendering a broken empty <track>).
  useEffect(() => {
    if (!captionsUrl) return;
    let active = true;
    fetch(captionsUrl, { method: "HEAD" })
      .then((r) => {
        if (active) setHasCaptions(r.ok);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [captionsUrl]);

  // Apply saved position once video metadata is ready.
  const applyPendingResume = useCallback(() => {
    const video = ref.current;
    const t = pendingTime.current;
    if (!video || t === null || t < 3 || restored.current) return;
    if (!Number.isFinite(video.duration) || video.duration <= 0) return;
    if (t < video.duration - 3) {
      video.currentTime = t;
      setResumedAt(t);
    }
    restored.current = true;
    pendingTime.current = null;
  }, []);

  // Load saved position from localStorage immediately, then reconcile with server-saved position.
  useEffect(() => {
    restored.current = false;
    pendingTime.current = null;
    lastSavedSec.current = -1;

    let localEntry: StoredPos | null = null;
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<StoredPos>;
        if (typeof parsed.time === "number" && parsed.time >= 3) {
          localEntry = { time: parsed.time, updatedAt: typeof parsed.updatedAt === "number" ? parsed.updatedAt : 0 };
        }
      }
    } catch {}

    if (localEntry) {
      pendingTime.current = localEntry.time;
      if (ref.current && ref.current.readyState >= 1) applyPendingResume();
    }

    if (!courseId || !lessonId) return;
    let active = true;
    fetch(`/api/courses/video?id=${encodeURIComponent(courseId)}&lesson=${encodeURIComponent(lessonId)}&progress=1`)
      .then((r) => (r.ok ? (r.json() as Promise<StoredPos>) : null))
      .then((serverEntry) => {
        if (!active || !serverEntry || serverEntry.time < 3) return;
        const video = ref.current;
        // Prefer whichever record is newer, as long as the user hasn't started playing yet.
        if ((!localEntry || serverEntry.updatedAt > localEntry.updatedAt) && video && video.paused && video.currentTime < 3) {
          restored.current = false;
          pendingTime.current = serverEntry.time;
          if (video.readyState >= 1) applyPendingResume();
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [applyPendingResume, courseId, lessonId, storageKey]);

  // Save on pagehide / tab close and pause cleanly on unmount.
  useEffect(() => {
    const onHide = () => {
      const v = ref.current;
      if (v) savePosition(v.currentTime, v.duration, true);
    };
    window.addEventListener("pagehide", onHide);
    return () => window.removeEventListener("pagehide", onHide);
  }, [savePosition]);

  useLayoutEffect(() => {
    const video = ref.current;
    return () => {
      if (video) {
        savePosition(video.currentTime, video.duration, true);
        video.pause();
      }
    };
  }, [savePosition]);

  const seekBy = useCallback(
    (delta: number) => {
      const v = ref.current;
      if (!v || !Number.isFinite(v.duration)) return;
      const next = Math.max(0, Math.min(v.duration, v.currentTime + delta));
      v.currentTime = next;
      setResumedAt(null);
      savePosition(next, v.duration, true);
    },
    [savePosition],
  );

  // Keep video keyboard controls working even after clicking outside the video element
  // (paused only if the user clicks a chess board or move link while the video is paused).
  const videoControlActive = useRef(true);
  useEffect(() => {
    const onPointerDown = (e: PointerEvent) => {
      const v = ref.current;
      const target = e.target instanceof Element ? e.target : null;
      if (!v || !target) return;
      if (target === v || v.contains(target)) {
        videoControlActive.current = true;
      } else if (v.paused && target.closest('.cg-wrap, [id^="stop-"]')) {
        videoControlActive.current = false;
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      const v = ref.current;
      if (!v || e.ctrlKey || e.metaKey || e.altKey || typingInto(e.target) || dialogOpen()) return;
      const targetEl = e.target instanceof HTMLElement ? e.target : null;
      const focusedVideo = Boolean(targetEl && (targetEl === v || v.contains(targetEl))) || document.fullscreenElement === v;
      if (!focusedVideo && v.paused && !videoControlActive.current) return;

      const key = e.key.toLowerCase();
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        e.stopPropagation();
        seekBy(-5);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        e.stopPropagation();
        seekBy(5);
      } else if (key === "j") {
        e.preventDefault();
        e.stopPropagation();
        seekBy(-10);
      } else if (key === "l") {
        e.preventDefault();
        e.stopPropagation();
        seekBy(10);
      } else if (key === "k" || (e.key === " " && (focusedVideo || !targetEl?.closest("button, a")))) {
        e.preventDefault();
        e.stopPropagation();
        if (v.paused) void v.play().catch(() => {});
        else v.pause();
      } else if (key === "m") {
        e.preventDefault();
        e.stopPropagation();
        v.muted = !v.muted;
      } else if (key === "f") {
        e.preventDefault();
        e.stopPropagation();
        if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
        else void v.requestFullscreen().catch(() => {});
      }
    };
    window.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("keydown", onKeyDown, true);
    };
  }, [seekBy]);

  return (
    <div>
      <div className="-mx-4 sm:mx-0">
        <video
          ref={ref}
          controls
          preload="metadata"
          playsInline
          src={src}
          onPlay={() => {
            videoControlActive.current = true;
          }}
          onLoadedMetadata={applyPendingResume}
          onTimeUpdate={(e) => savePosition(e.currentTarget.currentTime, e.currentTarget.duration, false)}
          onPause={(e) => savePosition(e.currentTarget.currentTime, e.currentTarget.duration, true)}
          onSeeked={(e) => {
            videoControlActive.current = true;
            savePosition(e.currentTarget.currentTime, e.currentTarget.duration, true);
          }}
          onEnded={(e) => {
            setResumedAt(null);
            savePosition(0, e.currentTarget.duration, true);
          }}
          className="aspect-video w-full rounded-none bg-black outline-none focus-visible:ring-2 focus-visible:ring-brass sm:rounded-panel"
        >
          {hasCaptions && captionsUrl && <track kind="captions" label="Subtitles" src={captionsUrl} default />}
        </video>
      </div>
      {/* Mobile (< lg) M3 tonal quick-seek chips for thumb-friendly ±10s scrubbing */}
      <div className="mt-2 flex flex-wrap items-center gap-2 lg:hidden">
        <button
          type="button"
          onClick={() => seekBy(-10)}
          className="m3-press inline-flex h-9 items-center rounded-full border border-line bg-surface-sunk/70 px-3.5 text-caption font-semibold text-ink"
        >
          −10s
        </button>
        <button
          type="button"
          onClick={() => seekBy(10)}
          className="m3-press inline-flex h-9 items-center rounded-full border border-line bg-surface-sunk/70 px-3.5 text-caption font-semibold text-ink"
        >
          +10s
        </button>
      </div>
      {resumedAt !== null && (
        <div className="mt-1.5 flex items-center gap-2 text-caption text-ink-soft">
          <span>Resumed at {formatTime(resumedAt)}</span>
          <button
            type="button"
            onClick={() => {
              const v = ref.current;
              if (v) {
                v.currentTime = 0;
                savePosition(0, v.duration, true);
              }
              setResumedAt(null);
            }}
            className="inline-flex items-center gap-1 font-semibold text-brass-text hover:underline"
          >
            <RotateCcw aria-hidden className="size-3" />
            Start over
          </button>
        </div>
      )}
    </div>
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

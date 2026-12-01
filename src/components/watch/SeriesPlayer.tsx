"use client";

import { Check } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { VideoPlayer } from "@/components/watch/VideoPlayer";
import { clock, readProgress, share, useProgressVersion, watched } from "@/components/watch/progress";
import type { Video } from "@/server/youtube";

/**
 * A series from its first video to its last: the one chosen plays in the app, and the list beside it
 * shows where you are. What you have watched is kept on this device: a watched video has a tick, one
 * you are part-way through shows how far, the series opens at the first video you haven't finished,
 * and when a video ends the next one starts.
 */
export function SeriesPlayer({ videos, by }: { videos: Video[]; by: string | null }) {
  // Counted up whenever a video's place is saved, so the list is drawn again with it.
  const version = useProgressVersion();
  // Where to open: the first video not watched to its end. Chosen once the page is in the browser (the server can't know).
  const [at, setAt] = useState<number | null>(null);
  useEffect(() => {
    const t = setTimeout(() => {
      const first = videos.findIndex((v) => !watched(readProgress(v.id)));
      setAt((x) => x ?? (first < 0 ? 0 : first));
    }, 0);
    return () => clearTimeout(t);
  }, [videos]);
  const list = useRef<HTMLOListElement>(null);
  // The video being played is kept in view in the list, without moving the page.
  useEffect(() => {
    const box = list.current;
    const row = box?.querySelector<HTMLElement>('[aria-current="true"]');
    if (!box || !row) return;
    const top = row.offsetTop - box.offsetTop;
    if (top < box.scrollTop || top + row.offsetHeight > box.scrollTop + box.clientHeight) box.scrollTop = Math.max(0, top - 48);
  }, [at]);
  const index = at ?? 0;
  const v = videos[index];
  if (!v) return null;
  const done = version >= 0 ? videos.filter((x) => watched(readProgress(x.id))).length : 0;
  return (
    <div className="mt-6 grid items-start gap-x-8 gap-y-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
      {at === null ? (
        <div className="skeleton aspect-video w-full" />
      ) : (
        <VideoPlayer playing={{ platform: "youtube", id: v.id, title: `${index + 1}. ${v.title}`, by: by ?? v.channel }} onEnded={() => setAt((x) => (x !== null && x + 1 < videos.length ? x + 1 : x))} />
      )}
      <div className="min-w-0">
        {/* How far through the series you are, in a line that is always there. */}
        <p className="mb-2 flex items-center gap-3 text-small text-ink-soft" role="status">
          <span className="block h-[0.4375rem] min-w-12 flex-1 rounded-full bg-line">
            <span className="block h-full rounded-full bg-good" style={{ width: done === 0 ? 0 : `max(4px, ${(done / videos.length) * 100}%)` }} />
          </span>
          <span className="tabular shrink-0">
            <span className="font-semibold text-ink">{done}</span> of {videos.length} watched
          </span>
        </p>
        <ol ref={list} className="max-h-[70vh] overflow-y-auto rounded-panel border border-line">
          {videos.map((x, i) => {
            const p = at === null ? null : readProgress(x.id);
            const seen = watched(p);
            const part = !seen && p && p.t > 20 ? share(p) : 0;
            return (
              <li key={`${x.id}${i}`} className={i > 0 ? "border-t border-line" : ""}>
                <button type="button" onClick={() => setAt(i)} aria-current={i === index ? "true" : undefined} className={`flex w-full items-start gap-3 px-3 py-2 text-left text-small hover:bg-surface-sunk ${i === index ? "bg-brass-wash font-semibold" : ""}`}>
                  {/* A tick where the number was, once the video is watched. */}
                  <span className="grid w-6 shrink-0 place-items-center pt-0.5">
                    {seen ? <Check aria-label="Watched" className="size-4 text-good" strokeWidth={3} /> : <span className="tabular text-caption text-ink-faint">{i + 1}</span>}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className={`block leading-snug ${seen && i !== index ? "text-ink-soft" : ""}`}>{x.title}</span>
                    {part > 0 && p && (
                      <span className="mt-1 flex items-center gap-2 text-caption font-normal text-ink-soft">
                        <span className="block h-1 w-16 rounded-full bg-line">
                          <span className="block h-full rounded-full bg-brass" style={{ width: `${Math.max(6, part * 100)}%` }} />
                        </span>
                        <span className="tabular">
                          {clock(p.t)} of {clock(p.d)}
                        </span>
                      </span>
                    )}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      </div>
    </div>
  );
}

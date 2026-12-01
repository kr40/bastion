"use client";

import { ExternalLink, X } from "lucide-react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { clock, readProgress, resumeAt, saveProgress } from "@/components/watch/progress";
import type { Playing } from "@/components/watch/play";

export type { Playing };

const noop = () => () => {};

/**
 * A stream or a video played inside the app. The app's pages are isolated from other sites (the
 * engine needs that to use several threads), so the player's frame is opened without credentials:
 * it plays as a signed-out visitor would see it. Twitch asks for the name of the site that embeds
 * it, which is this computer's own address.
 */
export function VideoPlayer({ playing, onClose, onEnded }: { playing: Playing; onClose?: () => void; /** The video played to its end (a series goes on to its next). */ onEnded?: () => void }) {
  const host = useSyncExternalStore(
    noop,
    () => window.location.hostname,
    () => null,
  );
  const origin = useSyncExternalStore(
    noop,
    () => window.location.origin,
    () => null,
  );
  // Where you stopped last time, read once for this video: a video carries on from there. (A live stream has no length, so nothing is kept for one.)
  const [from, setFrom] = useState<{ id: string; at: number } | null>(null);
  // A live stream is never picked up where you left it: it starts at what is happening now. (A stream that can be
  // wound back reports a length like a video, so its place used to be kept, and coming back to it played the past.)
  if (playing.platform === "youtube" && from?.id !== playing.id && typeof window !== "undefined") setFrom({ id: playing.id, at: playing.live ? 0 : resumeAt(readProgress(playing.id)) });
  const start = from?.id === playing.id ? from.at : 0;
  // "Go to live": the player is loaded again, and a stream loaded now starts at the live moment.
  const [again, setAgain] = useState(0);
  const src =
    playing.platform === "twitch"
      ? host
        ? `https://player.twitch.tv/?channel=${encodeURIComponent(playing.id)}&parent=${encodeURIComponent(host)}&autoplay=true${again ? `&r=${again}` : ""}`
        : null
      : origin && from?.id === playing.id
        ? // "enablejsapi" lets the player tell this page the second it is at, which is how your place is kept.
          `https://www.youtube-nocookie.com/embed/${encodeURIComponent(playing.id)}?autoplay=1&rel=0&enablejsapi=1&origin=${encodeURIComponent(origin)}${start > 0 ? `&start=${start}` : ""}${again ? `&r=${again}` : ""}`
        : null;
  const ended = useRef(onEnded);
  useEffect(() => {
    ended.current = onEnded;
  }, [onEnded]);
  // The frame is marked "credentialless" first and given its address after: marked late, or by a prop React
  // doesn't know, the browser refuses to load it. When the page is left (it is kept alive in the background,
  // not thrown away) the frame is emptied, so nothing goes on playing where it can't be seen.
  const frame = useRef<HTMLIFrameElement>(null);
  useEffect(() => {
    const el = frame.current;
    if (!el || !src) return;
    el.setAttribute("credentialless", "");
    el.setAttribute("src", src);
    if (playing.platform !== "youtube") {
      return () => {
        el.setAttribute("src", "about:blank");
      };
    }
    // YouTube's player answers a page that says it is listening: it then reports the second it is at, the
    // video's length and whether it is playing. The second is written down every few seconds and at every stop.
    const id = playing.id;
    const keep = !playing.live;
    let last = 0;
    let length = 0;
    let saved = 0;
    const hello = () => el.contentWindow?.postMessage(JSON.stringify({ event: "listening", id: 1, channel: "widget" }), "https://www.youtube-nocookie.com");
    const greet = setInterval(hello, 1000);
    el.addEventListener("load", hello);
    const hear = (e: MessageEvent) => {
      if (e.source !== el.contentWindow || e.origin !== "https://www.youtube-nocookie.com" || typeof e.data !== "string") return;
      let info: { currentTime?: number; duration?: number; playerState?: number } | undefined;
      try {
        info = (JSON.parse(e.data) as { info?: typeof info }).info;
      } catch {
        return;
      }
      if (!info) return;
      clearInterval(greet);
      if (typeof info.duration === "number" && info.duration > 0) length = info.duration;
      if (typeof info.currentTime === "number") last = info.currentTime;
      const stopped = info.playerState === 0 || info.playerState === 2;
      // A live stream reports no useful length: nothing is kept for it.
      if (keep && length > 0 && last > 0 && (stopped || Date.now() - saved > 5000)) {
        saved = Date.now();
        saveProgress(id, info.playerState === 0 ? length : last, length);
      }
      if (info.playerState === 0) ended.current?.();
    };
    window.addEventListener("message", hear);
    return () => {
      clearInterval(greet);
      el.removeEventListener("load", hello);
      window.removeEventListener("message", hear);
      if (keep && length > 0 && last > 0) saveProgress(id, last, length);
      el.setAttribute("src", "about:blank");
    };
  }, [src, playing.platform, playing.id, playing.live]);
  const site = playing.platform === "twitch" ? `https://www.twitch.tv/${playing.id}` : `https://www.youtube.com/watch?v=${playing.id}`;
  return (
    <figure>
      <div className="aspect-video w-full overflow-hidden rounded-panel bg-black">
        <iframe ref={frame} title={playing.title} allow="autoplay; fullscreen; picture-in-picture; encrypted-media" allowFullScreen className="size-full border-0" />
      </div>
      <figcaption className="mt-2 flex items-start gap-3">
        <span className="min-w-0 flex-1">
          <span className="line-clamp-2 block text-body font-semibold leading-snug">{playing.title}</span>
          {playing.by && <span className="mt-0.5 block text-small text-ink-soft">{playing.by}</span>}
          {/* Said in a line that is always there for a video, so nothing moves: where it was picked up, and the way back to its start. */}
          {(playing.platform === "youtube" || playing.live) && (
            <span className="mt-0.5 block h-5 text-caption text-ink-soft">
              {playing.live && (
                <>
                  Fallen behind the broadcast?{" "}
                  <button type="button" className="font-semibold text-brass-text underline-offset-2 hover:underline" onClick={() => setAgain((n) => n + 1)}>
                    Go to live
                  </button>
                </>
              )}
              {!playing.live && start > 0 && (
                <>
                  Carried on from <span className="chess-mono font-semibold text-ink">{clock(start)}</span>.{" "}
                  <button
                    type="button"
                    className="font-semibold text-brass-text underline-offset-2 hover:underline"
                    onClick={() => {
                      saveProgress(playing.id, 0, 0);
                      setFrom({ id: playing.id, at: 0 });
                    }}
                  >
                    Start again
                  </button>
                </>
              )}
            </span>
          )}
        </span>
        <a href={site} target="_blank" rel="noreferrer" className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-control border border-line-strong px-3 text-small font-semibold hover:border-ink-soft" title="With chat, comments and your own account">
          {playing.platform === "twitch" ? "Twitch" : "YouTube"}
          <ExternalLink aria-hidden className="size-3.5" />
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
        {onClose && (
          <button type="button" onClick={onClose} aria-label="Close the player" title="Close the player" className="grid size-9 shrink-0 place-items-center rounded-control text-ink-soft hover:bg-surface-sunk hover:text-ink">
            <X aria-hidden className="size-4" />
          </button>
        )}
      </figcaption>
    </figure>
  );
}

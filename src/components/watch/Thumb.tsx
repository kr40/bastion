"use client";

import { Newspaper } from "lucide-react";
import { useState } from "react";

/**
 * A picture from another site (a news article's, an event's banner), in a frame of the app's own.
 *
 * When there is no picture, or the site refuses to send it, nothing is drawn at all: an empty grey box
 * where a picture should be looked like something broken, and the words beside it fill the space.
 * In a list of headlines that reads worse: the one row without a picture starts further left than the
 * rest. There ("standIn") the frame is kept and holds the app's own drawing of a newspaper.
 *
 * The frame is a hairline border on the app's surface colour. In the dark theme a banner drawn on pure
 * white or pure black is turned down a little, so it sits in the page and is not a bright cut-out in it.
 */
export function Thumb({ src, className = "", imgClassName = "", standIn = false }: { src: string | null | undefined; className?: string; imgClassName?: string; /** Keep the frame when there is no picture. */ standIn?: boolean }) {
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  if (!src || failed)
    return standIn ? (
      <span aria-hidden className={`grid shrink-0 place-items-center overflow-hidden border border-line bg-surface-sunk text-ink-soft ${className}`}>
        <Newspaper className="size-[28%] opacity-60" strokeWidth={1.5} />
      </span>
    ) : null;
  return (
    <span className={`relative block shrink-0 overflow-hidden border border-line bg-surface-sunk ${!loaded ? "skeleton" : ""} ${className}`}>
      {/* eslint-disable-next-line @next/next/no-img-element -- the other site's own picture, by its address */}
      <img
        src={src}
        alt=""
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        onLoad={() => setLoaded(true)}
        onError={() => setFailed(true)}
        className={`thumb-img size-full object-cover transition-opacity duration-300 ${loaded ? "opacity-100" : "opacity-0"} ${imgClassName}`}
      />
    </span>
  );
}

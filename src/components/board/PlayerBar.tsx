"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { materialOf } from "@/lib/chess/material";
import type { Color } from "@/lib/chess/types";
import { flagOf } from "@/lib/flags";
import { resultPill } from "@/components/ui/result-pill";

const ROLE: Record<string, string> = { p: "pawn", n: "knight", b: "bishop", r: "rook", q: "queen" };
const NAME: Record<string, string> = { p: "pawn", n: "knight", b: "bishop", r: "rook", q: "queen" };

/**
 * The pieces one side has taken, grouped by kind and slightly overlapped. Drawn as plain silhouettes in
 * the text colour (the shapes used for figurine notation): sharp on a dark page and a light one alike,
 * where the piece set's own black pieces vanished on dark and needed an outline to be seen.
 */
function Captured({ pieces, colour }: { pieces: string[]; colour: Color }) {
  if (!pieces.length) return null;
  const groups: string[][] = [];
  for (const p of pieces) {
    const g = groups.at(-1);
    if (g && g[0] === p) g.push(p);
    else groups.push([p]);
  }
  const words = groups.map((g) => `${g.length} ${NAME[g[0]]}${g.length > 1 ? "s" : ""}`).join(", ");
  return (
    <span className="flex items-center gap-1" role="img" aria-label={`Has taken ${words}`}>
      {groups.map((g, i) => (
        <span key={i} className="flex">
          {g.map((p, k) => (
            <span
              key={k}
              aria-hidden
              className={`figurine-text figmask-${ROLE[p]} !m-0 block !size-[1.375rem] ${k > 0 ? "!-ml-[10px]" : ""}`}
              // White pieces light and black pieces dark, each in a tone that still shows on a dark page and on a light one.
              style={{ color: colour === "white" ? "light-dark(#a39c8c, #f4f1e8)" : "light-dark(#1d211f, #74817a)" }}
            />
          ))}
        </span>
      ))}
    </span>
  );
}

/**
 * A strip above or below the board: who plays this side, their rating, what
 * they've captured and how far ahead they are, and their clock when there is one.
 */
export function PlayerBar({
  colour,
  fen,
  name,
  rating,
  clock,
  toMove,
  note,
  avatar,
  avatarCredit,
  title,
  point,
  href,
}: {
  colour: Color;
  fen: string;
  name?: string | null;
  rating?: number | string | null;
  clock?: ReactNode;
  /** Mark this side as the one to move (or thinking). */
  toMove?: boolean;
  note?: string | null;
  /** The player's picture (a broadcast's photograph, a site's avatar), shown beside the colour. */
  avatar?: string | null;
  avatarCredit?: string | null;
  /** "GM", "IM": written before the name. */
  title?: string | null;
  /** What this side scored in a finished game: "1", "½" or "0", at the end of the bar. */
  point?: "1" | "½" | "0" | null;
  /** The player's own page: the name becomes a link to it. */
  href?: string;
}) {
  const m = materialOf(fen);
  const flag = flagOf(note);
  const ahead = m.ahead[colour];
  return (
    // Two lines of fixed height, so the bar is the same size with nothing taken as with a queen and four pawns.
    <div className="flex h-14 items-center gap-2.5 px-0.5 text-small" aria-label={`${colour === "white" ? "White" : "Black"}: ${name ?? (colour === "white" ? "White" : "Black")}`}>
      {/* The player's picture, or their initial in its place, so the two bars of a board always line up. */}
      {avatar ? (
        // eslint-disable-next-line @next/next/no-img-element -- a small picture from the broadcast or the site, by its own address
        <img src={avatar} alt="" title={avatarCredit ? `Photograph: ${avatarCredit}` : undefined} loading="lazy" referrerPolicy="no-referrer" className="size-10 shrink-0 rounded-[4px] bg-surface-sunk object-cover" />
      ) : (
        <span
          aria-hidden
          className={`grid size-10 shrink-0 place-items-center rounded-[4px] text-body font-bold ${
            colour === "white" ? "ring-1 ring-line" : "ring-1 ring-line-strong"
          }`}
          style={
            colour === "white"
              ? { background: "var(--eval-white)", color: "var(--eval-black)" }
              : { background: "var(--eval-black)", color: "var(--eval-white)" }
          }
        >
          {(name ?? (colour === "white" ? "W" : "B")).replace(/[^\p{L}]/gu, "").charAt(0).toUpperCase() || (colour === "white" ? "W" : "B")}
        </span>
      )}
      <div className="flex min-w-0 flex-1 flex-col justify-center">
        <div className="flex h-6 min-w-0 items-center gap-2">
          {/* The side to move is the highlighted name. Uses a calm brass wash so dark mode never glares. */}
          <span className={`-ml-1.5 min-w-0 truncate rounded-[4px] px-1.5 font-semibold leading-5 ${toMove ? "bg-brass-wash text-ink ring-1 ring-brass/60" : ""}`}>
            {title && <span className="mr-1 font-semibold text-brass-text">{title}</span>}
            {href ? (
              <Link href={href} title="Open this player's page" className="underline-offset-4 hover:underline">
                {name}
              </Link>
            ) : (
              name || (colour === "white" ? "White" : "Black")
            )}
            {toMove && <span className="sr-only"> (to move)</span>}
          </span>
          {rating ? <span className="chess-mono shrink-0 text-ink-soft">({rating})</span> : null}
          {/* On a board the flag comes after the name and rating. */}
          {/* eslint-disable-next-line @next/next/no-img-element -- a small local flag */}
          {note && flag && <img src={flag} alt={note} title={note} className="h-4 w-6 shrink-0 rounded-[2px] object-cover ring-1 ring-line" />}
        </div>
        {/* What this side has taken, and how far ahead it is: a line of its own, there even when it is empty. */}
        <div className="flex h-6 min-w-0 items-center gap-1.5">
          <Captured pieces={m.captured[colour]} colour={colour === "white" ? "black" : "white"} />
          {ahead > 0 && <span className="chess-mono shrink-0 text-caption font-semibold text-ink-soft">+{ahead}</span>}
        </div>
      </div>
      {note && !flag && <span className="shrink-0 text-caption text-ink-soft">{note}</span>}
      {point && (
        <span title={point === "1" ? "Won" : point === "0" ? "Lost" : "Drew"} className={resultPill(point)}>
          {point}
          <span className="sr-only">{point === "1" ? " (won)" : point === "0" ? " (lost)" : " (drew)"}</span>
        </span>
      )}
      {/* White's clock is white and Black's is black, as on a real one: bright for the side to move, dim for the side waiting. */}
      {clock && (
        <span
          className={`chess-mono min-w-[5.75rem] shrink-0 rounded-control px-3 py-1.5 text-center text-[1.25rem] font-bold leading-none transition-opacity ${
            colour === "white" ? "ring-1 ring-line" : "ring-1 ring-line-strong"
          } ${toMove ? "" : "opacity-60"}`}
          style={
            colour === "white"
              ? { background: "var(--eval-white)", color: "var(--eval-black)" }
              : { background: "var(--eval-black)", color: "var(--eval-white)" }
          }
          title={`${colour === "white" ? "White" : "Black"}'s clock${toMove ? ", running" : ""}`}
        >
          {clock}
        </span>
      )}
    </div>
  );
}

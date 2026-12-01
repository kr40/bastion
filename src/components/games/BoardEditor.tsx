"use client";

import { Eraser } from "lucide-react";
import { useState } from "react";

export type Placement = Record<string, string>; // "e4" -> "wP"

const ROLES = ["K", "Q", "R", "B", "N", "P"] as const;
const NAME: Record<string, string> = { K: "king", Q: "queen", R: "rook", B: "bishop", N: "knight", P: "pawn" };
const FILES = "abcdefgh";

export const START: Placement = (() => {
  const p: Placement = {};
  const back = "RNBQKBNR";
  for (let f = 0; f < 8; f++) {
    p[`${FILES[f]}1`] = `w${back[f]}`;
    p[`${FILES[f]}2`] = "wP";
    p[`${FILES[f]}7`] = "bP";
    p[`${FILES[f]}8`] = `b${back[f]}`;
  }
  return p;
})();

/** The board part of a FEN for a placement. */
export function placementFen(p: Placement): string {
  const rows: string[] = [];
  for (let r = 8; r >= 1; r--) {
    let row = "";
    let empty = 0;
    for (let f = 0; f < 8; f++) {
      const piece = p[`${FILES[f]}${r}`];
      if (!piece) {
        empty++;
        continue;
      }
      if (empty) row += empty;
      empty = 0;
      row += piece[0] === "w" ? piece[1] : piece[1].toLowerCase();
    }
    rows.push(row + (empty ? empty : ""));
  }
  return rows.join("/");
}

/** A placement from the board part of a FEN, or null if it can't be read. */
export function fromFen(fen: string): Placement | null {
  const board = fen.trim().split(/\s+/)[0];
  const rows = board.split("/");
  if (rows.length !== 8) return null;
  const p: Placement = {};
  for (let i = 0; i < 8; i++) {
    let f = 0;
    for (const ch of rows[i]) {
      if (/\d/.test(ch)) f += Number(ch);
      else if (/[pnbrqkPNBRQK]/.test(ch)) {
        if (f > 7) return null;
        p[`${FILES[f]}${8 - i}`] = `${ch === ch.toUpperCase() ? "w" : "b"}${ch.toUpperCase()}`;
        f++;
      } else return null;
    }
    if (f !== 8) return null;
  }
  return p;
}

/** Click a piece below, then squares to place it; click a square with the same piece to clear it. */
export function BoardEditor({ value, onChange }: { value: Placement; onChange: (p: Placement) => void }) {
  const [pick, setPick] = useState<string | null>("wP");
  const squares: string[] = [];
  for (let r = 8; r >= 1; r--) for (let f = 0; f < 8; f++) squares.push(`${FILES[f]}${r}`);

  const place = (sq: string) => {
    const next = { ...value };
    if (!pick || next[sq] === pick) delete next[sq];
    else next[sq] = pick;
    onChange(next);
  };

  const swatch = (piece: string | null) => {
    const on = pick === piece;
    return (
      <button
        key={piece ?? "erase"}
        type="button"
        onClick={() => setPick(piece)}
        aria-pressed={on}
        title={piece ? `${piece[0] === "w" ? "White" : "Black"} ${NAME[piece[1]]}` : "Eraser"}
        className={`grid size-8 place-items-center rounded-control ${on ? "ring-2 ring-brass" : "opacity-80 hover:opacity-100"}`}
        style={{ background: "var(--editor-light, #f0d9b5)" }}
      >
        {piece ? <span aria-hidden className={`fig-${NAME[piece[1]]}-${piece[0] === "w" ? "white" : "black"} block size-7 bg-contain bg-center bg-no-repeat`} /> : <Eraser aria-hidden className="size-4 text-ink-soft" />}
        <span className="sr-only">{piece ? `${piece[0] === "w" ? "White" : "Black"} ${NAME[piece[1]]}` : "Eraser"}</span>
      </button>
    );
  };

  return (
    <div>
      <div className="grid aspect-square w-full grid-cols-8 overflow-hidden rounded-[4px] border border-line-strong" role="grid" aria-label="Set up a position">
        {squares.map((sq) => {
          const f = sq.charCodeAt(0) - 97;
          const r = Number(sq[1]);
          const dark = (f + r) % 2 === 0;
          const piece = value[sq];
          return (
            <button
              key={sq}
              type="button"
              role="gridcell"
              onClick={() => place(sq)}
              aria-label={`${sq}${piece ? `, ${piece[0] === "w" ? "white" : "black"} ${NAME[piece[1]]}` : ", empty"}`}
              className="relative grid place-items-center focus-visible:z-10 focus-visible:outline-2 focus-visible:outline-brass"
              style={{ background: dark ? "var(--editor-dark, #b58863)" : "var(--editor-light, #f0d9b5)" }}
            >
              {piece && <span aria-hidden className={`fig-${NAME[piece[1]]}-${piece[0] === "w" ? "white" : "black"} block size-[88%] bg-contain bg-center bg-no-repeat`} />}
            </button>
          );
        })}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-0.5" aria-label="Pieces">
        {ROLES.map((r) => swatch(`w${r}`))}
        <span className="mx-1 h-6 w-px bg-line" aria-hidden />
        {ROLES.map((r) => swatch(`b${r}`))}
        <span className="mx-1 h-6 w-px bg-line" aria-hidden />
        {swatch(null)}
      </div>
    </div>
  );
}

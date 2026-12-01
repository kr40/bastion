"use client";

import type { Color } from "./types";

const ROLE: Record<string, string> = { p: "pawn", n: "knight", b: "bishop", r: "rook", q: "queen", k: "king" };

/** The image URL of a piece in the current piece set, read from the same CSS the board uses. */
function pieceUrl(role: string, colour: Color): string | null {
  const probe = document.createElement("span");
  probe.className = `fig-${ROLE[role]}-${colour}`;
  probe.style.position = "absolute";
  probe.style.visibility = "hidden";
  document.body.appendChild(probe);
  const bg = getComputedStyle(probe).backgroundImage;
  probe.remove();
  const m = /url\(["']?(.*?)["']?\)/.exec(bg);
  return m ? m[1] : null;
}

function load(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

/** Draws the position in the current board colours and piece set, as a PNG. */
export async function boardImage(fen: string, orientation: Color, size = 800): Promise<Blob | null> {
  const css = getComputedStyle(document.documentElement);
  const light = css.getPropertyValue("--square-light").trim() || "#f0d9b5";
  const dark = css.getPropertyValue("--square-dark").trim() || "#b58863";
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const sq = size / 8;
  const rows = fen.split(" ")[0].split("/");
  const cache = new Map<string, HTMLImageElement | null>();
  for (let r = 0; r < 8; r++) {
    for (let f = 0; f < 8; f++) {
      const x = (orientation === "white" ? f : 7 - f) * sq;
      const y = (orientation === "white" ? r : 7 - r) * sq;
      ctx.fillStyle = (r + f) % 2 === 0 ? light : dark;
      ctx.fillRect(x, y, sq, sq);
    }
  }
  for (let r = 0; r < 8; r++) {
    let f = 0;
    for (const ch of rows[r] ?? "") {
      if (/\d/.test(ch)) {
        f += Number(ch);
        continue;
      }
      const colour: Color = ch === ch.toUpperCase() ? "white" : "black";
      const key = `${colour}${ch.toLowerCase()}`;
      if (!cache.has(key)) {
        const url = pieceUrl(ch.toLowerCase(), colour);
        cache.set(key, url ? await load(url).catch(() => null) : null);
      }
      const img = cache.get(key);
      const x = (orientation === "white" ? f : 7 - f) * sq;
      const y = (orientation === "white" ? r : 7 - r) * sq;
      if (img) ctx.drawImage(img, x + sq * 0.04, y + sq * 0.04, sq * 0.92, sq * 0.92);
      f++;
    }
  }
  // Coordinates in the corners of the edge squares.
  ctx.font = `600 ${Math.round(sq * 0.16)}px system-ui, sans-serif`;
  for (let i = 0; i < 8; i++) {
    const file = "abcdefgh"[orientation === "white" ? i : 7 - i];
    const rank = String(orientation === "white" ? 8 - i : i + 1);
    ctx.fillStyle = i % 2 === 0 ? light : dark;
    ctx.fillText(file, i * sq + sq * 0.82, size - sq * 0.07);
    ctx.fillStyle = i % 2 === 0 ? dark : light;
    ctx.fillText(rank, sq * 0.06, i * sq + sq * 0.2);
  }
  return new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
}

export async function downloadBoardImage(fen: string, orientation: Color) {
  const blob = await boardImage(fen, orientation);
  if (!blob) return;
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "position.png";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

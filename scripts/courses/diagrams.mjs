// Reading chess diagrams from a book's page images (PLAN-4 phase 35, My courses).
//
// A printed diagram uses one font throughout a book, so each piece always has
// the same outline. A square is reduced to its "ink" (the dark pixels of the
// outline, which don't depend on the square's colour) and matched against a
// few labelled examples. Nothing here is specific to one book.
import sharp from "sharp";

export const SIZE = 24;

/** A greyscale image as raw pixels. */
export async function loadGrey(file) {
  const { data, info } = await sharp(file).greyscale().raw().toBuffer({ resolveWithObject: true });
  return { data, w: info.width, h: info.height };
}

/** Bilinear sample of the rectangle (x0,y0)-(x1,y1) into SIZE x SIZE, as an ink mask (1 = dark). */
export function inkMask(img, x0, y0, x1, y1, threshold = 120, size = SIZE) {
  const out = new Uint8Array(size * size);
  const sx = (x1 - x0) / size;
  const sy = (y1 - y0) / size;
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      // Average the source pixels that fall in this cell.
      let sum = 0;
      let n = 0;
      const xa = Math.floor(x0 + i * sx);
      const xb = Math.max(xa + 1, Math.floor(x0 + (i + 1) * sx));
      const ya = Math.floor(y0 + j * sy);
      const yb = Math.max(ya + 1, Math.floor(y0 + (j + 1) * sy));
      for (let y = ya; y < yb; y++) {
        for (let x = xa; x < xb; x++) {
          if (x < 0 || y < 0 || x >= img.w || y >= img.h) continue;
          sum += img.data[y * img.w + x];
          n++;
        }
      }
      out[j * size + i] = n > 0 && sum / n < threshold ? 1 : 0;
    }
  }
  return out;
}

export const inkCount = (mask) => mask.reduce((n, v) => n + v, 0);

/** Overlap of two masks (intersection over union), best over shifts of up to `slack` cells. */
export function similarity(a, b, slack = 1, size = SIZE) {
  let best = 0;
  for (let dy = -slack; dy <= slack; dy++) {
    for (let dx = -slack; dx <= slack; dx++) {
      let inter = 0;
      let union = 0;
      for (let j = 0; j < size; j++) {
        for (let i = 0; i < size; i++) {
          const av = a[j * size + i];
          const jj = j + dy;
          const ii = i + dx;
          const bv = jj >= 0 && jj < size && ii >= 0 && ii < size ? b[jj * size + ii] : 0;
          if (av && bv) inter++;
          if (av || bv) union++;
        }
      }
      if (union > 0 && inter / union > best) best = inter / union;
    }
  }
  return best;
}

/**
 * Classifies one square's mask against labelled templates.
 * templates: [{ piece: "K" | "q" | ..., mask }]. Returns { piece, score, second }.
 */
export function classify(mask, templates, emptyBelow = 12) {
  if (inkCount(mask) < emptyBelow) return { piece: "", score: 1, second: 0 };
  const scores = new Map();
  for (const t of templates) {
    const s = similarity(mask, t.mask);
    if (s > (scores.get(t.piece) ?? 0)) scores.set(t.piece, s);
  }
  const ranked = [...scores.entries()].sort((a, b) => b[1] - a[1]);
  return { piece: ranked[0]?.[0] ?? "?", score: ranked[0]?.[1] ?? 0, second: ranked[1]?.[1] ?? 0 };
}

/** The 64 masks of a board whose frame is (left, top)-(right, bottom); index 0 is a8, 63 is h1. */
export function boardMasks(img, left, top, right, bottom, inset = 0.08, threshold = 120) {
  const cw = (right - left) / 8;
  const ch = (bottom - top) / 8;
  const masks = [];
  for (let r = 0; r < 8; r++) {
    for (let f = 0; f < 8; f++) {
      masks.push(inkMask(img, left + (f + inset) * cw, top + (r + inset) * ch, left + (f + 1 - inset) * cw, top + (r + 1 - inset) * ch, threshold));
    }
  }
  return masks;
}

/**
 * The "darkness" of a square: how much darker each point is than the square's
 * own background, 0 to 1, sampled into size x size. A white piece's interior
 * on a grey square is lighter than the background and counts as 0, so the
 * result is the same on light and dark squares.
 */
export function darkness(img, x0, y0, x1, y1, bg, size = SIZE) {
  const out = new Float32Array(size * size);
  const sx = (x1 - x0) / size;
  const sy = (y1 - y0) / size;
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      let sum = 0;
      let n = 0;
      const xa = Math.floor(x0 + i * sx);
      const xb = Math.max(xa + 1, Math.ceil(x0 + (i + 1) * sx));
      const ya = Math.floor(y0 + j * sy);
      const yb = Math.max(ya + 1, Math.ceil(y0 + (j + 1) * sy));
      for (let y = ya; y < yb; y++) {
        for (let x = xa; x < xb; x++) {
          if (x < 0 || y < 0 || x >= img.w || y >= img.h) continue;
          sum += img.data[y * img.w + x];
          n++;
        }
      }
      const v = n > 0 ? sum / n : bg;
      out[j * size + i] = Math.min(1, Math.max(0, (bg - v) / bg));
    }
  }
  return out;
}

/** The background grey of a shaded square: the commonest value between the given bounds. */
export function backgroundOf(img, x0, y0, x1, y1, lo = 150, hi = 240, fallback = 205) {
  const hist = new Uint32Array(256);
  for (let y = Math.floor(y0); y < y1; y++) for (let x = Math.floor(x0); x < x1; x++) hist[img.data[y * img.w + x]]++;
  let best = fallback;
  let top = 0;
  for (let v = lo; v <= hi; v++) {
    const n = hist[v - 1] + hist[v] + hist[v + 1];
    if (n > top) {
      top = n;
      best = v;
    }
  }
  return top > 20 ? best : fallback;
}

export const total = (d) => d.reduce((n, v) => n + v, 0);

/** Cosine similarity of two darkness maps, best over shifts of up to `slack` cells. */
export function likeness(a, b, slack = 2, size = SIZE) {
  let na = 0;
  let nb = 0;
  for (let k = 0; k < a.length; k++) {
    na += a[k] * a[k];
    nb += b[k] * b[k];
  }
  if (na === 0 || nb === 0) return 0;
  let best = 0;
  for (let dy = -slack; dy <= slack; dy++) {
    for (let dx = -slack; dx <= slack; dx++) {
      let dot = 0;
      for (let j = Math.max(0, -dy); j < Math.min(size, size - dy); j++) {
        for (let i = Math.max(0, -dx); i < Math.min(size, size - dx); i++) dot += a[j * size + i] * b[(j + dy) * size + i + dx];
      }
      if (dot > best) best = dot;
    }
  }
  return best / Math.sqrt(na * nb);
}

/** Classifies a darkness map against labelled templates: { piece, score, second }. */
export function classifyDark(d, templates, emptyBelow = 6) {
  if (total(d) < emptyBelow) return { piece: "", score: 1, second: 0 };
  const scores = new Map();
  for (const t of templates) {
    const s = likeness(d, t.d);
    if (s > (scores.get(t.piece) ?? 0)) scores.set(t.piece, s);
  }
  const ranked = [...scores.entries()].sort((x, y) => y[1] - x[1]);
  return { piece: ranked[0]?.[0] ?? "?", score: ranked[0]?.[1] ?? 0, second: ranked[1]?.[1] ?? 0 };
}

/** The 64 darkness maps of a board with shaded dark squares; index 0 is a8. */
export function boardDarkness(img, left, top, right, bottom, inset = 0.06, lightIs = 255) {
  const cw = (right - left) / 8;
  const ch = (bottom - top) / 8;
  const out = [];
  for (let r = 0; r < 8; r++) {
    for (let f = 0; f < 8; f++) {
      const x0 = left + (f + inset) * cw;
      const y0 = top + (r + inset) * ch;
      const x1 = left + (f + 1 - inset) * cw;
      const y1 = top + (r + 1 - inset) * ch;
      const light = (r + f) % 2 === 0;
      // `lightIs: "auto"` is for boards whose light squares are a shade of grey rather than white.
      const bg = light ? (lightIs === "auto" ? backgroundOf(img, x0, y0, x1, y1, 190, 255, 235) : lightIs) : backgroundOf(img, x0, y0, x1, y1, lightIs === "auto" ? 110 : 150, lightIs === "auto" ? 190 : 240, lightIs === "auto" ? 153 : 205);
      out.push(darkness(img, x0, y0, x1, y1, bg));
    }
  }
  return out;
}

/** Board part of a FEN from 64 piece letters ("" for empty), a8 first. */
export function placement(pieces) {
  const rows = [];
  for (let r = 0; r < 8; r++) {
    let row = "";
    let gap = 0;
    for (let f = 0; f < 8; f++) {
      const p = pieces[r * 8 + f];
      if (!p) gap++;
      else {
        if (gap) row += gap;
        gap = 0;
        row += p;
      }
    }
    rows.push(row + (gap || ""));
  }
  return rows.join("/");
}

/** 64 piece letters from the board part of a FEN. */
export function fromPlacement(fen) {
  const out = [];
  for (const row of fen.split(" ")[0].split("/")) for (const c of row) if (/\d/.test(c)) for (let i = 0; i < Number(c); i++) out.push("");
  else out.push(c);
  return out;
}

/**
 * Board frames in a rendered figure: each board is outlined by a thin line darker than its
 * shaded squares. Finds long horizontal runs of such pixels and pairs a top edge with the
 * bottom edge one board-width below it. Returns [{ left, top, right, bottom }], left to right.
 */
export function findFrames(img, { darkBelow = 195, minSide = 100 } = {}) {
  const runs = [];
  for (let y = 0; y < img.h; y++) {
    let start = -1;
    for (let x = 0; x <= img.w; x++) {
      const dark = x < img.w && img.data[y * img.w + x] < darkBelow;
      if (dark && start < 0) start = x;
      if (!dark && start >= 0) {
        if (x - start >= minSide) runs.push({ y, x0: start, x1: x - 1 });
        start = -1;
      }
    }
  }
  // Runs on neighbouring rows with the same extent are one line.
  const lines = [];
  for (const r of runs) {
    const last = lines.find((l) => Math.abs(l.x0 - r.x0) <= 3 && Math.abs(l.x1 - r.x1) <= 3 && r.y - l.y1 <= 2);
    if (last) last.y1 = r.y;
    else lines.push({ x0: r.x0, x1: r.x1, y0: r.y, y1: r.y });
  }
  lines.sort((a, b) => a.y0 - b.y0);
  const frames = [];
  const used = new Set();
  for (let i = 0; i < lines.length; i++) {
    if (used.has(i)) continue;
    const top = lines[i];
    const w = top.x1 - top.x0;
    for (let j = i + 1; j < lines.length; j++) {
      if (used.has(j)) continue;
      const bot = lines[j];
      if (Math.abs(bot.x0 - top.x0) > 3 || Math.abs(bot.x1 - top.x1) > 3) continue;
      if (Math.abs(bot.y0 - top.y0 - w) <= w * 0.06) {
        frames.push({ left: top.x0, top: top.y0, right: top.x1, bottom: bot.y1 });
        used.add(i);
        used.add(j);
        break;
      }
    }
  }
  return frames.sort((a, b) => (Math.abs(a.top - b.top) < 20 ? a.left - b.left : a.top - b.top));
}

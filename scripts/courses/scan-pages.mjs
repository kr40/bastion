// Finds the board frames on each scanned page of the 1001 book.
// Boards sit on a grid of three columns; frames whose lines the scan broke
// are recovered from the grid and confirmed by the ink along their edges.
import { readdirSync, writeFileSync } from "node:fs";
import sharp from "sharp";

/**
 * A scanned page as grey pixels, the right way up, at the common scale (1648 wide) unless `native`.
 * `upsideDown` lists pages the scanner fed in rotated.
 */
export async function loadPage(file, { upsideDown = false, native = false } = {}) {
  const meta = await sharp(file).metadata();
  let img = sharp(file).greyscale();
  if (upsideDown) img = img.rotate(180);
  // `native` keeps a page that was scanned at a higher resolution as it is; `k` is how much bigger it is.
  const big = meta.width > 2000;
  if (big && !native) img = img.resize({ width: 1648 });
  const { data, info } = await img.raw().toBuffer({ resolveWithObject: true });
  return { data, w: info.width, h: info.height, k: big && native ? info.width / 1648 : 1 };
}

/** Pages of the owner's PDF of "1001 Chess Exercises for Beginners" that were scanned upside down. */
export const UPSIDE_DOWN_1001 = new Set([102]);

/** Horizontal runs of dark pixels at least `min` long, allowing small breaks. */
function longRuns(img, min, gap = 0) {
  const runs = [];
  for (let y = 0; y < img.h; y++) {
    let start = -1;
    let lastDark = -1;
    for (let x = 0; x <= img.w; x++) {
      const dark = x < img.w && img.data[y * img.w + x] < 128;
      if (dark) {
        if (start < 0) start = x;
        lastDark = x;
      } else if (start >= 0 && x - lastDark > gap) {
        if (lastDark - start + 1 >= min) runs.push({ y, x0: start, x1: lastDark });
        start = -1;
      }
    }
  }
  return runs;
}

const cluster = (values, tol) => {
  const out = [];
  for (const v of [...values].sort((a, b) => a - b)) {
    const c = out.find((x) => Math.abs(x.mean - v) <= tol);
    if (c) {
      c.items.push(v);
      c.mean = c.items.reduce((s, x) => s + x, 0) / c.items.length;
    } else out.push({ mean: v, items: [v] });
  }
  return out.map((c) => Math.round(c.mean));
};

export function findBoards(img) {
  const runs = longRuns(img, 380);
  const lines = [];
  for (const r of runs) {
    const last = lines.find((l) => Math.abs(l.x0 - r.x0) < 10 && Math.abs(l.x1 - r.x1) < 10 && r.y - l.y1 <= 2);
    if (last) last.y1 = r.y;
    else lines.push({ x0: r.x0, x1: r.x1, y0: r.y, y1: r.y });
  }
  lines.sort((a, b) => a.y0 - b.y0);
  // First pass: a top line with a bottom line one board's height below.
  const seeds = [];
  for (let i = 0; i < lines.length; i++) {
    const top = lines[i];
    const w = top.x1 - top.x0;
    if (w > 520) continue;
    for (let j = i + 1; j < lines.length; j++) {
      const bot = lines[j];
      if (Math.abs(bot.x0 - top.x0) > 10 || Math.abs(bot.x1 - top.x1) > 10) continue;
      const h = bot.y1 - top.y0;
      if (Math.abs(h - w) < w * 0.06) {
        seeds.push({ x0: top.x0, x1: top.x1, y0: top.y0, y1: bot.y1 });
        break;
      }
    }
  }
  if (seeds.length === 0) return [];
  const size = Math.round(seeds.map((s) => s.x1 - s.x0).sort((a, b) => a - b)[Math.floor(seeds.length / 2)]);
  // The grid: every column and row any seed sits on, plus rows the spacing says were missed altogether.
  const cols = cluster(seeds.map((s) => s.x0), 25);
  const rows = cluster(seeds.map((s) => s.y0), 25);
  if (rows.length > 1) {
    const gaps = rows.slice(1).map((y, k) => y - rows[k]);
    const step = Math.min(...gaps);
    for (let k = 0; k + 1 < rows.length; k++) {
      const missing = Math.round((rows[k + 1] - rows[k]) / step) - 1;
      for (let m = 1; m <= missing; m++) rows.push(Math.round(rows[k] + (m * (rows[k + 1] - rows[k])) / (missing + 1)));
    }
    rows.sort((a, b) => a - b);
  }
  /**
   * A real board shows its pattern: every dark square carries hatching (or a piece),
   * while text or white space doesn't. Counts the dark squares with ink.
   */
  const hatched = (x0, y0) => {
    const cell = size / 8;
    let n = 0;
    for (let r = 0; r < 8; r++) {
      for (let f = 0; f < 8; f++) {
        if ((r + f) % 2 === 0) continue;
        let dark = 0;
        let all = 0;
        for (let y = Math.round(y0 + (r + 0.2) * cell); y < y0 + (r + 0.8) * cell; y += 2) {
          for (let x = Math.round(x0 + (f + 0.2) * cell); x < x0 + (f + 0.8) * cell; x += 2) {
            if (x < 0 || y < 0 || x >= img.w || y >= img.h) continue;
            all++;
            if (img.data[y * img.w + x] < 128) dark++;
          }
        }
        if (all && dark / all > 0.06) n++;
      }
    }
    return n;
  };
  const boards = [];
  for (const y0 of rows) {
    for (const x0 of cols) {
      const seed = seeds.find((s) => Math.abs(s.x0 - x0) <= 25 && Math.abs(s.y0 - y0) <= 25);
      const b = seed ? { ...seed, recovered: false } : { x0, x1: x0 + size, y0, y1: y0 + size, recovered: true };
      // Two seeds can describe one board when a frame line is doubled: keep the first.
      if (boards.some((o) => Math.abs(o.x0 - b.x0) < size * 0.5 && Math.abs(o.y0 - b.y0) < size * 0.5)) continue;
      if (hatched(b.x0, b.y0) >= 24) boards.push(b);
    }
  }
  return boards;
}

if (process.argv[1].endsWith("scan-pages.mjs") && process.argv[3]) {
  const dir = process.argv[2];
  const order = (f) => Number(f.split("-")[2].split(".")[0]);
  const files = readdirSync(dir).filter((f) => f.endsWith(".png")).sort((a, b) => order(a) - order(b));
  const out = [];
  let total = 0;
  let recovered = 0;
  for (const f of files) {
    const page = Number(f.split("-")[1]);
    if (page < 6 || page > 105) continue;
    const meta = await sharp(`${dir}/${f}`).metadata();
    // A diagram printed by itself among the text of a concept page: one board, not an exercise.
    if (meta.width >= 400 && meta.width <= 700 && meta.height >= 400 && meta.height <= 700) {
      const one = findBoards(await loadPage(`${dir}/${f}`));
      if (one.length === 1) out.push({ file: f, page, w: meta.width, h: meta.height, boards: one, small: true });
      continue;
    }
    if (meta.width < 1000 || meta.height < 1000) continue;
    const img = await loadPage(`${dir}/${f}`, { upsideDown: UPSIDE_DOWN_1001.has(page) });
    const boards = findBoards(img);
    total += boards.length;
    recovered += boards.filter((b) => b.recovered).length;
    out.push({ file: f, page: Number(f.split("-")[1]), w: img.w, h: img.h, boards });
  }
  writeFileSync(process.argv[3], JSON.stringify(out));
  console.log("boards:", total, "recovered from the grid:", recovered, "| single diagrams on concept pages:", out.filter((o) => o.small).length);
}

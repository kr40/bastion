// Reads the boards of "1001 Chess Exercises for Beginners" (Masetti and Messa,
// New in Chess 2012) from the owner's scanned PDF.
//
//   pdfimages -png -p book.pdf <images>/i                     (Poppler)
//   node scripts/courses/scan-pages.mjs <images> <boards.json>
//   node scripts/courses/read-1001.mjs <images> <boards.json> <read.json>
//
// The book hatches its dark squares with thin diagonal lines. Those are
// removed first (anything thinner than two pixels goes; piece outlines are
// thicker), after which a piece looks the same on either colour and one set
// of templates, taken from six boards read by eye, serves every square.
// Boards with an impossible count (two kings of a colour, a pawn on the back
// rank) are listed so they can be looked at.
import { readFileSync, writeFileSync } from "node:fs";
import { fromPlacement, placement } from "./diagrams.mjs";
import { UPSIDE_DOWN_1001, loadPage } from "./scan-pages.mjs";

const [, , dir, boardsPath, outPath] = process.argv;
const SIZE = 28;
const pages = JSON.parse(readFileSync(boardsPath, "utf8"));
const flat = pages.filter((p) => !p.small).flatMap((p) => p.boards.map((b) => ({ ...b, file: p.file, page: p.page, pageW: p.w })));
/** Single diagrams printed among the text of the concept pages. */
const singles = pages.filter((p) => p.small).map((p) => ({ ...p.boards[0], file: p.file, page: p.page, w: p.w, h: p.h }));

/** Boards read by eye (exercise number to position). Between them they show every piece. */
export const LABELLED = {
  14: "r2qkb1r/pp2nppp/2p5/4N3/2BP4/2N5/PP3PPP/R2bK2R",
  981: "rnbqkb1r/pp1ppppp/2p2n2/6B1/3P4/4P3/PPP2PPP/RN1QKBNR",
  79: "r1bqr2k/pppp1Qpn/2n5/2b1p1P1/2B1P3/2PP4/PP3PP1/RN2K2R",
  81: "kbK5/pp6/1P6/8/8/8/8/R7",
  82: "r2kq2r/p3bp1p/2p2Q2/1b1p2B1/8/2N3PB/PP3P1P/R5K1",
  85: "1q4k1/3pp2b/4n1NQ/5N2/8/8/6PP/7K",
};

const images = new Map();
async function page(b) {
  if (!images.has(b.file)) {
    images.set(b.file, await loadPage(`${dir}/${b.file}`, { upsideDown: UPSIDE_DOWN_1001.has(b.page), native: true }));
    if (images.size > 3) images.delete(images.keys().next().value);
  }
  return images.get(b.file);
}

/**
 * A board's frame, each side moved onto the strongest straight line within a few pixels.
 * The scanner's own estimate can be a little out, and a frame the scan lost has no line to find,
 * in which case that side stays where the page grid put it.
 */
function snap(img, found) {
  // The boards were found at the common scale; this page may be bigger.
  const k = img.k;
  const b = { x0: Math.round(found.x0 * k), x1: Math.round(found.x1 * k), y0: Math.round(found.y0 * k), y1: Math.round(found.y1 * k) };
  const size = b.x1 - b.x0;
  const reach = Math.round(12 * k);
  const col = (x) => {
    let n = 0;
    for (let y = b.y0 + reach; y < b.y1 - reach; y++) if (x >= 0 && x < img.w && y >= 0 && y < img.h && img.data[y * img.w + x] < 128) n++;
    return n / (size - 2 * reach);
  };
  const row = (y) => {
    let n = 0;
    for (let x = b.x0 + reach; x < b.x1 - reach; x++) if (x >= 0 && x < img.w && y >= 0 && y < img.h && img.data[y * img.w + x] < 128) n++;
    return n / (size - 2 * reach);
  };
  const best = (fn, around) => {
    let at = around;
    let top = 0.7; // a frame line is dark nearly all the way along
    for (let v = around - reach; v <= around + reach; v++) {
      const s = fn(v);
      if (s > top) {
        top = s;
        at = v;
      }
    }
    return { at, found: top > 0.7 };
  };
  const l = best(col, b.x0);
  const r = best(col, b.x1);
  const t = best(row, b.y0);
  const d = best(row, b.y1);
  // With only one side of a pair found, the other follows from the board's size.
  const x0 = l.found ? l.at : r.found ? r.at - size : b.x0;
  const x1 = r.found ? r.at : l.found ? l.at + size : b.x1;
  const y0 = t.found ? t.at : d.found ? d.at - size : b.y0;
  const y1 = d.found ? d.at : t.found ? t.at + size : b.y1;
  return { x0, x1, y0, y1 };
}

/**
 * One square as a SIZE by SIZE darkness map with the hatching taken out: the square is cut out at
 * full resolution, "opened" with a two-pixel block (thin lines vanish, thicker strokes survive),
 * then averaged down.
 */
function square(img, x0, y0, x1, y1) {
  // The block that removes hatching is two pixels at the common scale.
  const block = Math.max(2, Math.round(2 * img.k));
  const w = Math.round(x1 - x0);
  const h = Math.round(y1 - y0);
  const left = Math.round(x0);
  const top = Math.round(y0);
  const ink = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const px = left + x;
      const py = top + y;
      ink[y * w + x] = px >= 0 && py >= 0 && px < img.w && py < img.h && img.data[py * img.w + px] < 128 ? 1 : 0;
    }
  }
  // Erode: a pixel stays only if the block starting at it is all ink.
  const eroded = new Uint8Array(w * h);
  for (let y = 0; y <= h - block; y++) {
    for (let x = 0; x <= w - block; x++) {
      let all = 1;
      for (let v = 0; v < block && all; v++) for (let u = 0; u < block; u++) if (!ink[(y + v) * w + x + u]) {
        all = 0;
        break;
      }
      eroded[y * w + x] = all;
    }
  }
  // Dilate back with the same block.
  const opened = new Uint8Array(w * h);
  for (let y = 0; y <= h - block; y++) {
    for (let x = 0; x <= w - block; x++) {
      if (!eroded[y * w + x]) continue;
      for (let v = 0; v < block; v++) for (let u = 0; u < block; u++) opened[(y + v) * w + x + u] = 1;
    }
  }
  const out = new Float32Array(SIZE * SIZE);
  for (let j = 0; j < SIZE; j++) {
    for (let i = 0; i < SIZE; i++) {
      const xa = Math.floor((i * w) / SIZE);
      const xb = Math.max(xa + 1, Math.floor(((i + 1) * w) / SIZE));
      const ya = Math.floor((j * h) / SIZE);
      const yb = Math.max(ya + 1, Math.floor(((j + 1) * h) / SIZE));
      let sum = 0;
      for (let y = ya; y < yb; y++) for (let x = xa; x < xb; x++) sum += opened[y * w + x];
      out[j * SIZE + i] = sum / ((xb - xa) * (yb - ya));
    }
  }
  return out;
}

/** The 64 squares of a board, a8 first. The frame is about three pixels thick. */
async function squares(b, dx = 0, dy = 0) {
  const img = await page(b);
  const f = snap(img, b);
  const k = img.k;
  const left = f.x0 + (2 + dx) * k;
  const top = f.y0 + (2 + dy) * k;
  const cw = (f.x1 - f.x0 - 3 * k) / 8;
  const ch = (f.y1 - f.y0 - 3 * k) / 8;
  const maps = [];
  for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) maps.push(square(img, left + (c + 0.05) * cw, top + (r + 0.05) * ch, left + (c + 0.95) * cw, top + (r + 0.95) * ch));
  return maps;
}

/** Ink in the middle of a square, leaving out the rim where a frame line or a neighbour can intrude. */
function innerInk(d) {
  let sum = 0;
  for (let y = 4; y < SIZE - 4; y++) for (let x = 4; x < SIZE - 4; x++) sum += d[y * SIZE + x];
  return sum / ((SIZE - 8) * (SIZE - 8));
}

const norm = (d) => {
  let s = 0;
  for (let k = 0; k < d.length; k++) s += d[k] * d[k];
  return Math.sqrt(s);
};

/** Cosine similarity of two maps with b shifted by (dx, dy). */
function cosine(a, na, b, nb, dx, dy) {
  if (na === 0 || nb === 0) return 0;
  let dot = 0;
  for (let j = Math.max(0, -dy); j < Math.min(SIZE, SIZE - dy); j++) {
    const ra = j * SIZE;
    const rb = (j + dy) * SIZE + dx;
    for (let i = Math.max(0, -dx); i < Math.min(SIZE, SIZE - dx); i++) dot += a[ra + i] * b[rb + i];
  }
  return dot / (na * nb);
}

const templates = [];
for (const [n, fen] of Object.entries(LABELLED)) {
  const maps = await squares(flat[Number(n) - 1]);
  fromPlacement(fen).forEach((piece, i) => {
    if (piece) templates.push({ piece, d: maps[i], n: norm(maps[i]) });
  });
}
// A handful of examples per piece is enough variety, and far fewer comparisons.
{
  const per = new Map();
  const kept = templates.filter((t) => {
    const k = (per.get(t.piece) ?? 0) + 1;
    per.set(t.piece, k);
    return k <= 10;
  });
  templates.length = 0;
  templates.push(...kept);
}

const total = (d) => {
  let s = 0;
  for (let k = 0; k < d.length; k++) s += d[k];
  return s;
};
/** The usual amount of ink in each piece, from the labelled boards. */
const INK = new Map();
{
  const sums = new Map();
  for (const t of templates) {
    const e = sums.get(t.piece) ?? { sum: 0, n: 0 };
    e.sum += total(t.d);
    e.n++;
    sums.set(t.piece, e);
  }
  for (const [piece, e] of sums) INK.set(piece, e.sum / e.n);
}

const EMPTY_BELOW = 0.035;

function classify(d, byInk = true) {
  if (innerInk(d) < EMPTY_BELOW) return { piece: "", score: 1, second: 0 };
  const nd = norm(d);
  // A quick pass without shifting picks the likely pieces; only those get the careful comparison.
  const quick = new Map();
  for (const t of templates) {
    const s = cosine(d, nd, t.d, t.n, 0, 0);
    if (s > (quick.get(t.piece) ?? -1)) quick.set(t.piece, s);
  }
  const likely = new Set(
    [...quick.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map((e) => e[0]),
  );
  const scores = new Map();
  for (const t of templates) {
    if (!likely.has(t.piece)) continue;
    let best = 0;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) best = Math.max(best, cosine(d, nd, t.d, t.n, dx, dy));
    if (best > (scores.get(t.piece) ?? -1)) scores.set(t.piece, best);
  }
  const ranked = [...scores.entries()].sort((a, b) => b[1] - a[1]);
  // The shape says which piece; how much ink there is says whose. A black piece is solid, a white one an outline,
  // and that difference survives a board that is a few pixels out of place better than the shape does.
  const kind = ranked[0][0].toLowerCase();
  const amount = total(d);
  const white = INK.get(kind.toUpperCase());
  const black = INK.get(kind);
  // (On the one page scanned at a higher resolution the strokes come out differently, so there the shape decides.)
  const piece = byInk && white && black ? (Math.abs(Math.log(amount / white)) <= Math.abs(Math.log(amount / black)) ? kind.toUpperCase() : kind) : ranked[0][0];
  const other = ranked.find((r) => r[0].toLowerCase() !== kind);
  return { piece, score: ranked[0][1], second: other?.[1] ?? 0 };
}

async function readBoard(b, dx = 0, dy = 0) {
  const img = await page(b);
  const cls = (await squares(b, dx, dy)).map((d) => classify(d, img.k === 1));
  const frame = snap(img, b);
  const filled = cls.filter((c) => c.piece);
  return { cls, frame, mean: filled.length ? filled.reduce((s, c) => s + c.score, 0) / filled.length : 1 };
}

function problemsOf(pieces) {
  const count = (p) => pieces.filter((x) => x === p).length;
  const out = [];
  if (count("K") !== 1) out.push(`${count("K")} white kings`);
  if (count("k") !== 1) out.push(`${count("k")} black kings`);
  if (pieces.slice(0, 8).concat(pieces.slice(56)).some((p) => p === "P" || p === "p")) out.push("pawn on the first or last rank");
  if (count("P") > 8 || count("p") > 8) out.push("too many pawns");
  return out;
}

const out = [];
let moved = 0;
for (let n = 1; n <= flat.length; n++) {
  const b = flat[n - 1];
  let best = await readBoard(b);
  let shift = [0, 0];
  // A board that reads badly may be a few pixels out: try nearby placements and keep the one the templates fit best.
  if (b.recovered || best.mean < 0.85 || problemsOf(best.cls.map((c) => c.piece)).length) {
    for (const step of [5, 2]) {
      const [cx, cy] = shift;
      for (const dx of [-step, 0, step]) {
        for (const dy of [-step, 0, step]) {
          if (dx === 0 && dy === 0) continue;
          const r = await readBoard(b, cx + dx, cy + dy);
          const better = r.mean > best.mean + 0.004;
          if (better) {
            best = r;
            shift = [cx + dx, cy + dy];
          }
        }
      }
    }
    if (shift[0] || shift[1]) moved++;
  }
  const pieces = best.cls.map((c) => c.piece);
  const weak = best.cls.map((c, i) => (c.piece && (c.score < 0.7 || c.score - c.second < 0.05) ? "abcdefgh"[i % 8] + (8 - Math.floor(i / 8)) : null)).filter(Boolean);
  out.push({ n, page: b.page, file: b.file, box: [b.x0, b.y0, b.x1, b.y1], pageW: b.pageW, recovered: !!b.recovered, shift, board: placement(pieces), mean: Math.round(best.mean * 1000) / 1000, weak, problems: problemsOf(pieces) });
  if (n % 100 === 0) console.error(`${n} of ${flat.length}, ${moved} re-placed`);
}
// The concept pages' own diagrams, with where each board sits in its image.
const figures = [];
for (const b of singles) {
  const r = await readBoard(b);
  const pieces = r.cls.map((c) => c.piece);
  figures.push({ file: b.file, page: b.page, board: placement(pieces), sure: problemsOf(pieces).length === 0, at: [r.frame.x0 / b.w, r.frame.y0 / b.h, r.frame.x1 / b.w, r.frame.y1 / b.h].map((v) => Math.round(v * 1000) / 1000) });
}
writeFileSync(outPath, JSON.stringify({ boards: out, figures }));
const bad = out.filter((o) => o.problems.length);
console.log(`${figures.length} single diagrams read (${figures.filter((f) => f.sure).length} as legal positions)`);
console.log(`${out.length} boards read; ${moved} re-placed; ${bad.length} with an impossible count; ${out.filter((o) => o.weak.length).length} with an unsure square`);
for (const o of bad) console.log(`  ${o.n} (page ${o.page}${o.recovered ? ", frame lost" : ""}): ${o.board}  ${o.problems.join("; ")}`);
for (const n of Object.keys(LABELLED)) if (out[Number(n) - 1].board !== LABELLED[n]) console.log(`  labelled board ${n} read differently: ${out[Number(n) - 1].board}`);

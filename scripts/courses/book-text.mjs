// A book's text and figures in reading order, from Poppler's layout export
// (PLAN-4 phase 35, My courses).
//
//   pdftohtml -xml book.pdf <dir>/book        writes <dir>/book.xml and the figures beside it
//
// Each page comes out as lines of text and images with their positions. This
// turns them into blocks: headings, paragraphs and figures, top to bottom.
// What the text says is the book's; it is read from the owner's own copy and
// kept in data/ on their computer.
import { readFileSync } from "node:fs";

const decode = (s) =>
  s
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&apos;/g, "'");

/** Pages of a pdftohtml XML file: [{ number, width, height, items: [text | image] }], items top to bottom. */
export function readPages(xmlPath) {
  const xml = readFileSync(xmlPath, "utf8");
  const fonts = new Map();
  for (const m of xml.matchAll(/<fontspec id="(\d+)" size="(\d+)" family="([^"]*)"/g)) fonts.set(m[1], { size: Number(m[2]), family: m[3] });
  const pages = [];
  for (const pm of xml.matchAll(/<page number="(\d+)"[^>]*height="(\d+)" width="(\d+)"[^>]*>([\s\S]*?)<\/page>/g)) {
    const items = [];
    for (const m of pm[4].matchAll(/<text top="(-?\d+)" left="(-?\d+)" width="(\d+)" height="(\d+)" font="(\d+)">([\s\S]*?)<\/text>|<image top="(-?\d+)" left="(-?\d+)" width="(\d+)" height="(\d+)" src="([^"]+)"\/>/g)) {
      if (m[1] !== undefined) {
        const text = decode(m[6]);
        if (!text.trim()) continue;
        items.push({
          kind: "text",
          top: Number(m[1]),
          left: Number(m[2]),
          width: Number(m[3]),
          height: Number(m[4]),
          size: fonts.get(m[5])?.size ?? 0,
          bold: /^\s*<b>[\s\S]*<\/b>\s*$/.test(m[6]),
          italic: /^\s*<i>[\s\S]*<\/i>\s*$/.test(m[6]),
          text,
        });
      } else items.push({ kind: "image", top: Number(m[7]), left: Number(m[8]), width: Number(m[9]), height: Number(m[10]), src: m[11].split(/[\\/]/).pop() });
    }
    items.sort((a, b) => a.top - b.top || a.left - b.left);
    pages.push({ number: Number(pm[1]), height: Number(pm[2]), width: Number(pm[3]), items });
  }
  return pages;
}

/** The commonest text size in a book: its body text. */
export function bodySize(pages) {
  const count = new Map();
  for (const p of pages) for (const it of p.items) if (it.kind === "text") count.set(it.size, (count.get(it.size) ?? 0) + it.text.length);
  return [...count.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0;
}

/**
 * One page's items as blocks:
 *   { t: "h", level, text }   a heading (text larger than the body, or a short bold line by itself)
 *   { t: "p", text, bold, italic }
 *   { t: "fig", src, width, height }
 * Lines join into a paragraph while they share a style and follow at normal line spacing.
 */
export function pageBlocks(page, body) {
  const blocks = [];
  let para = null;
  const flush = () => {
    if (para) blocks.push(para.block);
    para = null;
  };
  for (const it of page.items) {
    if (it.kind === "image") {
      flush();
      blocks.push({ t: "fig", src: it.src, width: it.width, height: it.height });
      continue;
    }
    const heading = it.size > body * 1.25;
    const style = `${it.size}|${it.bold}|${it.italic}`;
    const follows = para && para.style === style && it.top - para.bottom < it.height * 0.75 && it.top >= para.lastTop;
    if (follows && !heading) {
      // A word broken across lines is rejoined; otherwise lines join with a space.
      const b = para.block;
      b.text = /[A-Za-z]-$/.test(b.text) && /^[a-z]/.test(it.text) ? b.text.slice(0, -1) + it.text.trim() : `${b.text} ${it.text.trim()}`;
      para.bottom = it.top + it.height;
      para.lastTop = it.top;
      continue;
    }
    if (follows && heading && para.block.t === "h") {
      para.block.text += ` ${it.text.trim()}`;
      para.bottom = it.top + it.height;
      para.lastTop = it.top;
      continue;
    }
    flush();
    const block = heading ? { t: "h", level: it.size > body * 1.5 ? 1 : 2, text: it.text.trim() } : { t: "p", text: it.text.trim(), ...(it.bold ? { bold: true } : {}), ...(it.italic ? { italic: true } : {}) };
    para = { block, style, bottom: it.top + it.height, lastTop: it.top };
  }
  flush();
  return blocks;
}

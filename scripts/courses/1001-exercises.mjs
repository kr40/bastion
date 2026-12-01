// Assembles "1001 Chess Exercises for Beginners" (Masetti and Messa, New in
// Chess 2012) from the owner's scanned PDF into the raw course that check.mts
// verifies.
//
//   pdfimages -png -p book.pdf <images>/i                     (Poppler)
//   pdftotext -layout book.pdf <book.txt>
//   node scripts/courses/scan-pages.mjs <images> <boards.json>
//   node scripts/courses/read-1001.mjs <images> <boards.json> <read.json>
//   pdftohtml -xml book.pdf <xml>/book          (where the text sits on each page)
//   pdftoppm -r 130 -png book.pdf <pages>/p     (the pages as the book prints them)
//   node scripts/courses/1001-exercises.mjs <read.json> <book.txt> <xml> <pages> <figures out> <raw.json>
//   npx tsx scripts/courses/check.mts <raw.json> data/courses/1001-chess-exercises.json
//
// The solutions exist only as rough scanned text, so each one is reduced to
// the squares its moves land on and replayed on the board that was read. An
// exercise goes into the course only when every move of its solution fits
// and the engine agrees with the first one.
//
// The scan's text layer garbles the piece symbols, so the book's own words are
// shown as it printed them: each solution entry is cut from its page as a
// small image, and the concept pages are shown whole with their diagrams live.
// The caption under each exercise becomes its hint. Everything is read from
// the owner's copy and stays in data/ on their computer.
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { linkMoves } from "./book-build.mjs";
import { readPages } from "./book-text.mjs";
import { columns, playSkeleton, scannedEntries, skeleton } from "./skeleton.mjs";

const [, , readPath, textPath, xmlDir, pagesDir, figDir, outPath] = process.argv;

/** The book's chapters with what each asks for, in the app's own words; `mate` is the length of a forced mate. */
const CHAPTERS = [
  { key: "mateinone", title: "Mate in one", goal: "Checkmate in one move.", mate: 1 },
  { key: "mateintwo", title: "Mate in two", goal: "Checkmate in two moves.", mate: 2 },
  { key: "themissingpiece", title: "The missing piece", goal: "Add a piece to the board so that it is checkmate.", skip: "These ask you to add a piece to the board, not to play a move." },
  { key: "doubleattack", title: "Double attack", goal: "Attack two things at once." },
  { key: "discoveredattack", title: "Discovered attack", goal: "Move one piece to uncover an attack from another." },
  { key: "discoveredcheck", title: "Discovered check", goal: "Uncover a check and win material." },
  { key: "doublecheck", title: "Double check", goal: "Give check with two pieces at once." },
  { key: "pin", title: "Pin", goal: "Use a pin to win material or to mate." },
  { key: "skewer", title: "Skewer", goal: "Attack the more valuable piece and win the one behind it." },
  { key: "deflection", title: "Deflection", goal: "Drag a defender away from its job." },
  { key: "decoysacrifice", title: "Decoy sacrifice", goal: "Lure a piece onto a fatal square." },
  { key: "promotion", title: "Pawn promotion", goal: "Get a pawn through to promote." },
  { key: "drawingtactics", title: "Drawing tactics", goal: "You are losing. Find the move that saves a draw." },
  { key: "mixedmotifswhite", title: "Mixed motifs: White", goal: "Find the winning move. Any tactic may be the answer." },
  { key: "mixedmotifsblack", title: "Mixed motifs: Black", goal: "Find the winning move. Any tactic may be the answer." },
  { key: "mateinthree", title: "Mate in three", goal: "Checkmate in three moves.", mate: 3 },
  { key: "mateinfour", title: "Mate in four", goal: "Checkmate in four moves.", mate: 4 },
  { key: "curiosities", title: "Curiosities", goal: "An unusual position. Find the best move." },
];

const { boards, figures } = JSON.parse(readFileSync(readPath, "utf8"));
const layout = readPages(path.join(xmlDir, "book.xml"));
const layoutOf = (n) => layout.find((p) => p.number === n);
mkdirSync(figDir, { recursive: true });
const pageFile = (n) => `p-${String(n).padStart(3, "0")}.png`;

// ---- Captions: the line the book prints under each exercise --------------------------------------

/** Scanned text often splits short words ("i s", "o f"); and a caption with a garbled piece symbol in it is no use. */
function caption(raw) {
  const text = raw
    .replace(/\s+/g, " ")
    .replace(/\b(i) (s|n|t|f)\b/g, "$1$2")
    .replace(/\b(o) (f|n|r)\b/g, "$1$2")
    .replace(/\b(t) (o)\b/g, "$1$2")
    .replace(/\b(a) (n) (d)\b/g, "$1$2$3")
    .trim();
  if (text.length < 4 || /[^A-Za-z ,.'’!?:;-]/.test(text)) return null;
  const words = text.split(" ");
  if (words.some((w) => /^[^AaI]$/.test(w) || /[a-z][A-Z]|[A-Z]{2}[a-z]/.test(w) || ["El", "Ll", "ti", "cj", "il", "lb", "lt", "li"].includes(w.replace(/[^A-Za-z]/g, "")))) return null;
  return text;
}

const captions = new Map();
for (const b of boards) {
  const pg = layoutOf(b.page);
  if (!pg || b.page === 102) continue; // page 102 was scanned upside down and its text layer with it
  const scan = pg.items.filter((it) => it.kind === "image").sort((x, y) => y.width * y.height - x.width * x.height)[0];
  if (!scan) continue;
  const k = scan.width / b.pageW;
  const left = scan.left + b.box[0] * k;
  const right = scan.left + b.box[2] * k;
  const bottom = scan.top + b.box[3] * k;
  const under = pg.items
    .filter((it) => it.kind === "text" && !/^[\d\s]+$/.test(it.text) && it.top > bottom + 4 && it.top < bottom + 48 && it.left + it.width / 2 > left - 10 && it.left + it.width / 2 < right + 20)
    .sort((x, y) => x.top - y.top)[0];
  const text = under ? caption(under.text) : null;
  if (text) captions.set(b.n, text);
}

// ---- Explanations: each solution entry as the book typeset it ------------------------------------

/** Where each numbered solution entry sits on its page, in the layout's units. */
function solutionBoxes() {
  const out = new Map();
  let want = 1;
  for (let p = 106; p <= 125; p++) {
    const pg = layoutOf(p);
    if (!pg) continue;
    const texts = pg.items.filter((it) => it.kind === "text");
    const mid = pg.width * 0.47;
    for (const col of [0, 1]) {
      const items = texts.filter((it) => (it.left < mid ? 0 : 1) === col).sort((a, b) => a.top - b.top || a.left - b.left);
      if (items.length === 0) continue;
      // The column's left edge is where its numbers start.
      const lefts = new Map();
      for (const it of items) if (/^\s*(\d\s?){1,4}\s*-?\s*(1\b.*)?$/.test(it.text)) lefts.set(it.left, (lefts.get(it.left) ?? 0) + 1);
      const edge = [...lefts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
      if (edge === undefined) continue;
      const right = col === 0 ? mid + 6 : pg.width - 30;
      const starts = [];
      for (const it of items) {
        const m = /^\s*((?:\d\s?){1,4})\s*(-|$)/.exec(it.text);
        if (!m || Math.abs(it.left - edge) > 6) continue;
        const n = Number(m[1].replace(/\s+/g, ""));
        if (n >= want && n <= want + 12) {
          starts.push({ n, top: it.top });
          want = n + 1;
        }
      }
      // A chapter heading ("Deflection page 57") ends the entry above it.
      const stops = items.filter((it) => /page\s*[\d ]+\s*$/i.test(it.text) && it.text.length < 45).map((it) => it.top);
      const columnBottom = Math.max(...items.map((it) => it.top + it.height));
      starts.forEach((s, i) => {
        const nextTop = starts[i + 1]?.top ?? columnBottom + 4;
        const stop = stops.find((t) => t > s.top && t < nextTop);
        out.set(s.n, { page: p, x0: edge - 4, y0: s.top - 4, x1: right, y1: (stop ?? nextTop) - 2, pageW: pg.width });
      });
    }
  }
  return out;
}
const solutionBox = solutionBoxes();

/** Cuts one solution entry out of its rendered page. */
async function cutSolution(n) {
  const box = solutionBox.get(n);
  if (!box) return null;
  const file = path.join(pagesDir, pageFile(box.page));
  const meta = await sharp(file).metadata();
  const k = meta.width / box.pageW;
  const left = Math.max(0, Math.round(box.x0 * k));
  const top = Math.max(0, Math.round(box.y0 * k));
  const width = Math.min(meta.width - left, Math.round((box.x1 - box.x0) * k));
  const height = Math.min(meta.height - top, Math.round((box.y1 - box.y0) * k));
  if (width < 20 || height < 8) return null;
  const src = `sol-${n}.png`;
  await sharp(file).extract({ left, top, width, height }).png().toFile(path.join(figDir, src));
  return { src, width, height };
}
const pages = readFileSync(textPath, "utf8").split("\f");

// The solutions run from page 106 to 125 in two columns. Chapter headings sit among the entries.
const answers = new Map();
const starts = [];
let want = 1;
const letters = (s) => s.toLowerCase().replace(/[^a-z]/g, "");
for (let p = 106; p <= 125; p++) {
  for (const col of columns(pages[p - 1] ?? "")) {
    // A heading is a short line naming a chapter and its page: "Deflection page 57".
    let pending = null;
    const lines = col.split(/\r?\n/);
    const kept = [];
    for (const line of lines) {
      const head = /^\s*([A-Za-z :]{3,40}?)\s*:?\s*page\s*[\d ]+\s*$/i.exec(line);
      const chapter = head && CHAPTERS.find((c) => letters(head[1]).startsWith(c.key) || c.key.startsWith(letters(head[1])));
      if (chapter && !starts.some((s) => s.chapter === chapter)) {
        pending = chapter;
        kept.push(`@@${chapter.key}`);
      } else kept.push(line);
    }
    // Read entries between headings so each heading knows the first number after it.
    let block = [];
    const flush = () => {
      const got = scannedEntries(block.join("\n"), want);
      for (const [n, text] of got) answers.set(n, text);
      if (got.size) want = Math.max(...got.keys()) + 1;
      block = [];
    };
    for (const line of kept) {
      if (line.startsWith("@@")) {
        flush();
        starts.push({ chapter: CHAPTERS.find((c) => c.key === line.slice(2)), from: want });
      } else block.push(line);
    }
    flush();
    void pending;
  }
}
starts.sort((a, b) => a.from - b.from);
const chapters = starts.map((s, i) => ({ ...s.chapter, from: s.from, to: (starts[i + 1]?.from ?? boards.length + 1) - 1 }));
const chapterOf = (n) => chapters.findLast((c) => c.from <= n) ?? chapters[0];
const slug = (t) => t.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

const exercises = [];
const leftOut = [];
for (const b of boards) {
  const ch = chapterOf(b.n);
  if (ch.skip) {
    leftOut.push({ n: b.n, why: ch.skip });
    continue;
  }
  if (b.problems.length) {
    leftOut.push({ n: b.n, why: `the scan couldn't be read (${b.problems.join("; ")})` });
    continue;
  }
  const text = answers.get(b.n);
  const sk = text ? skeleton(text) : null;
  // The solution says who moves: Black's start "1...". Without one, the chapter does.
  const turn = sk ? (sk.blackFirst ? "b" : "w") : ch.key === "mixedmotifsblack" ? "b" : "w";
  // When several pieces can make the first move, every reading is kept and the engine chooses (check.mts).
  let firstFits = [];
  const line = sk
    ? playSkeleton(b.board, turn, sk, (fits, i) => {
        if (i === 0) firstFits = fits.map((f) => f.uci);
        return fits[0];
      })
    : null;
  const candidates = firstFits.length > 1 ? firstFits.map((uci) => playSkeleton(b.board, turn, sk, (fits, i) => (i === 0 ? fits.find((f) => f.uci === uci) : fits[0]))?.ucis ?? [uci]) : null;
  const trim = (ucis) => (ucis.length % 2 === 0 ? ucis.slice(0, -1) : ucis);
  if (ch.mate) {
    // A promised mate can be confirmed by the engine alone, which also supplies any move the scan lost.
    // check.mts requires the mate and completes the line.
    const setup = `${b.board} ${turn} - - 0 1`;
    exercises.push({ n: b.n, chapter: slug(ch.title), fen: line?.fen ?? setup, line: line ? [line.ucis[0]] : [], page: b.page, expectMate: ch.mate, ...(candidates ? { candidates: candidates.map((c) => [c[0]]) } : {}) });
    continue;
  }
  if (!sk) {
    leftOut.push({ n: b.n, why: "the printed solution couldn't be read" });
    continue;
  }
  if (!line) {
    leftOut.push({ n: b.n, why: "the solution's first move doesn't fit the board that was read" });
    continue;
  }
  // A line ends on your move: a trailing reply is dropped.
  exercises.push({ n: b.n, chapter: slug(ch.title), fen: line.fen, line: trim(line.ucis), page: b.page, ...(candidates ? { candidates: candidates.map(trim) } : {}) });
}

// The book's own caption and solution go with each exercise.
for (const ex of exercises) {
  const hint = captions.get(ex.n);
  if (hint) ex.hint = hint;
  const img = await cutSolution(ex.n);
  if (img) ex.explainImg = img;
}

// ---- The book's pages as sections ---------------------------------------------------------------

/** A whole page as the book prints it, with any single diagrams on it made live. */
async function pageBlock(n) {
  const src = pageFile(n);
  // The page without its margins, so its text is as large as the reading column allows.
  const full = await sharp(path.join(pagesDir, src)).metadata();
  const { info } = await sharp(path.join(pagesDir, src)).trim({ threshold: 40 }).png().toFile(path.join(figDir, src)).then((i) => ({ info: i }));
  const meta = { width: info.width, height: info.height };
  const cut = { left: -(info.trimOffsetLeft ?? 0), top: -(info.trimOffsetTop ?? 0) };
  /** A place on the whole page (0 to 1) as a place on the trimmed image. */
  const onTrimmed = ([l, t, r, b]) => [(l * full.width - cut.left) / meta.width, (t * full.height - cut.top) / meta.height, (r * full.width - cut.left) / meta.width, (b * full.height - cut.top) / meta.height].map((v) => Math.round(v * 1000) / 1000);
  const pg = layoutOf(n);
  // The page's diagrams, in the order the PDF holds them, are the same images the reader read.
  const placed = (pg?.items ?? []).filter((it) => it.kind === "image").sort((a, b) => Number(a.src.match(/_(\d+)\./)?.[1] ?? 0) - Number(b.src.match(/_(\d+)\./)?.[1] ?? 0));
  const onPage = readdirSync(path.join(path.dirname(readPath), "img")).filter((f) => Number(f.split("-")[1]) === n).sort((a, b) => Number(a.split("-")[2].split(".")[0]) - Number(b.split("-")[2].split(".")[0]));
  const out = [];
  for (const fig of figures.filter((f) => f.page === n && f.sure)) {
    const at = placed[onPage.indexOf(fig.file)];
    if (!at || !pg) continue;
    out.push({ board: fig.board, at: onTrimmed([(at.left + fig.at[0] * at.width) / pg.width, (at.top + fig.at[1] * at.height) / pg.height, (at.left + fig.at[2] * at.width) / pg.width, (at.top + fig.at[3] * at.height) / pg.height]) });
  }
  return { t: "fig", src, width: meta.width, height: meta.height, boards: out, onTrimmed };
}

const sections = [];
// The preface, before the first exercise.
const preface = { id: "introduction", title: "Introduction", blocks: [] };
for (const n of [4, 5]) if (layoutOf(n)?.items.some((it) => it.kind === "text" && it.text.length > 40)) preface.blocks.push(await pageBlock(n));
if (preface.blocks.length) sections.push(preface);

const inApp = new Set(exercises.map((e) => e.n));
const byChapter = new Map(chapters.map((c) => [c.key, { id: slug(c.title), title: c.title, blocks: [{ t: "p", text: c.goal }] }]));
let waiting = []; // concept pages belong to the chapter whose exercises follow them
for (let n = 6; n <= 105; n++) {
  const here = boards.filter((b) => b.page === n);
  if (here.length === 0) {
    if (layoutOf(n)?.items.some((it) => it.kind === "text" && it.text.length > 40)) waiting.push(await pageBlock(n));
    continue;
  }
  const section = byChapter.get(chapterOf(here[0].n).key);
  section.blocks.push(...waiting);
  waiting = [];
  // A chapter whose exercises can't be played as moves is shown as the book prints it, with each board live.
  if (chapterOf(here[0].n).skip) {
    const block = await pageBlock(n);
    const pg = layoutOf(n);
    const scan = pg.items.filter((it) => it.kind === "image").sort((x, y) => y.width * y.height - x.width * x.height)[0];
    for (const b of here) {
      if (b.problems.length || !scan) continue;
      const k = scan.width / b.pageW;
      block.boards.push({ board: b.board, at: block.onTrimmed([(scan.left + b.box[0] * k) / pg.width, (scan.top + b.box[1] * k) / pg.height, (scan.left + b.box[2] * k) / pg.width, (scan.top + b.box[3] * k) / pg.height]) });
    }
    section.blocks.push(block);
    continue;
  }
  for (const b of here) if (inApp.has(b.n)) (byChapter.get(chapterOf(b.n).key) ?? section).blocks.push({ t: "x", n: b.n, stop: true });
}
for (const c of chapters) {
  const sec = byChapter.get(c.key);
  if (c.skip) {
    // Their printed solutions follow, since the app can't check an added piece.
    sec.blocks.push({ t: "h", level: 2, text: "Solutions" });
    for (let n = c.from; n <= c.to; n++) {
      const img = await cutSolution(n);
      if (img) sec.blocks.push({ t: "fig", src: img.src, width: img.width, height: img.height, boards: [] });
    }
  }
  linkMoves(sec.blocks);
  for (const b of sec.blocks) {
    delete b.stop;
    delete b.onTrimmed;
    for (const bd of b.boards ?? []) delete bd.board;
  }
  sections.push(sec);
}
linkMoves(preface.blocks);
for (const b of preface.blocks) delete b.onTrimmed;

writeFileSync(
  outPath,
  JSON.stringify({
    id: "1001-chess-exercises",
    title: "1001 Chess Exercises for Beginners",
    authors: "Franco Masetti and Roberto Messa",
    publisher: "New in Chess, 2012",
    kind: "exercises",
    chapters: chapters.map((c) => ({ id: slug(c.title), title: c.title, goal: c.goal, from: c.from, to: c.to })),
    notRead: leftOut,
    book: { sections },
    exercises,
  }),
);
console.log(`${boards.length} boards, ${answers.size} printed solutions, ${exercises.length} assembled, ${leftOut.length} left out`);
console.log(`${captions.size} captions read as hints, ${exercises.filter((e) => e.explainImg).length} solution entries cut out, ${sections.reduce((n, x) => n + x.blocks.filter((b) => b.t === "fig").length, 0)} concept pages with ${sections.reduce((n, x) => n + x.blocks.reduce((m, b) => m + (b.boards?.length ?? 0), 0), 0)} live diagrams`);
const why = {};
for (const l of leftOut) why[l.why.replace(/\(.*\)/, "")] = (why[l.why.replace(/\(.*\)/, "")] ?? 0) + 1;
console.log(JSON.stringify(why, null, 1));

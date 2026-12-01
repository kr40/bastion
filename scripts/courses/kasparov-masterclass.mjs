// Builds "Garry Kasparov Teaches Chess" (MasterClass) from the owner's own
// copy: the lesson videos stay in their folder and are played from there, and
// the guidebook becomes the text of the course.
//
//   pdftohtml -xml Guidebook.pdf <xml>/book
//   node scripts/courses/kasparov-masterclass.mjs <xml> <videos folder> <figures out> <raw.json>
//   npx tsx scripts/courses/check.mts <raw.json> data/courses/kasparov-masterclass.json 16
//
// Each guidebook chapter is a section that opens with its video. Its diagrams
// are live, the moves in its text are linked, and its practice positions are
// exercises whose answers and explanations come from the guidebook's answer
// key. Everything is read from the owner's copy and written to data/ on their
// computer.
import { copyFileSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { linkMoves, position } from "./book-build.mjs";
import { bodySize, pageBlocks, readPages } from "./book-text.mjs";
import { boardDarkness, classifyDark, fromPlacement, placement } from "./diagrams.mjs";
import { mainLine } from "./solutions.mjs";

const [, , xmlDir, videoDir, figDir, outPath] = process.argv;

/** Two diagrams read by eye; between them they hold all twelve pieces. */
const LABELLED = {
  "book-10_1.jpg": "rnbqkb1r/pp2pppp/2p5/6B1/2PPp3/4P3/PP3PPP/R2QKBNR",
  "book-10_2.jpg": "rn1qkb1r/ppp1pppp/8/3n1b2/8/5NP1/PP1PPP1P/RNBQKB1R",
};

const titleCase = (t) => t.toLowerCase().replace(/(^|[\s/-])([a-z])/g, (_, a, b) => a + b.toUpperCase()).replace(/\bAnd\b/g, "and");

// ---- Diagrams ------------------------------------------------------------------------------------

async function grey(file) {
  const { data, info } = await sharp(path.join(xmlDir, file)).flatten({ background: "#ffffff" }).greyscale().raw().toBuffer({ resolveWithObject: true });
  return { data, w: info.width, h: info.height };
}

/** The guidebook's boards sit inside a dark band: the squares start where the picture turns light. */
function frame(img) {
  const light = (x, y) => img.data[y * img.w + x] > 120;
  const scan = (fixed, from, step, horizontal) => {
    for (let v = from; v >= 0 && v < (horizontal ? img.w : img.h); v += step) if (horizontal ? light(v, fixed) : light(fixed, v)) return v;
    return from;
  };
  const midY = Math.round(img.h * 0.5);
  const midX = Math.round(img.w * 0.5);
  // The ranks are numbered in the band on the left, so scan a row that has a light square at its left end.
  const rows = [0.3, 0.5, 0.7].map((f) => Math.round(img.h * f));
  const left = Math.min(...rows.map((y) => scan(y, Math.round(img.w * 0.02), 1, true)).filter((x) => x > img.w * 0.03));
  const right = scan(midY, img.w - 1, -1, true);
  const top = scan(midX, 0, 1, false);
  const cols = [0.3, 0.5, 0.7].map((f) => Math.round(img.w * f));
  const bottom = Math.max(...cols.map((x) => scan(x, img.h - 1, -1, false)).filter((y) => y < img.h * 0.97));
  return { left, top, right: right + 1, bottom: bottom + 1 };
}

const templates = [];
for (const [file, fen] of Object.entries(LABELLED)) {
  const img = await grey(file);
  const f = frame(img);
  const maps = boardDarkness(img, f.left, f.top, f.right, f.bottom, 0.06, "auto");
  fromPlacement(fen).forEach((piece, i) => {
    if (piece) templates.push({ piece, d: maps[i] });
  });
}

async function readDiagram(file) {
  const img = await grey(file);
  if (Math.abs(img.w - img.h) > img.w * 0.03) return null; // photographs and art, not boards
  const f = frame(img);
  const cls = boardDarkness(img, f.left, f.top, f.right, f.bottom, 0.06, "auto").map((d) => classifyDark(d, templates));
  const board = placement(cls.map((c) => (c.piece && c.score >= 0.7 ? c.piece : "")));
  if (!(position(board, "w") ?? position(board, "b"))) return null;
  return { board, at: [f.left / img.w, f.top / img.h, f.right / img.w, f.bottom / img.h].map((v) => Math.round(v * 1000) / 1000) };
}

// ---- The guidebook, chapter by chapter -----------------------------------------------------------

const videos = readdirSync(videoDir)
  .filter((f) => /^\d+ .*\.(mp4|m4v|mkv|webm|mov)$/i.test(f))
  .map((f) => ({ n: Number(f.slice(0, 2)), file: f, title: f.replace(/^\d+\s+/, "").replace(/\.[^.]+$/, "") }))
  .sort((a, b) => a.n - b.n);
const lessons = videos.map((v) => ({ id: String(v.n).padStart(2, "0"), n: v.n, title: v.title, file: v.file, about: "", points: [] }));

const pages = readPages(path.join(xmlDir, "book.xml"));
const body = bodySize(pages);
mkdirSync(figDir, { recursive: true });

// ---- The answer key at the back: chapter headings, then "1) ..." entries, in two columns ---------

/** Lesson numbers from "3 & 4.", "3+4." or "12-14.". */
function lessonNumbers(text) {
  const t = text.replace(/\.$/, "").trim();
  const range = /^(\d+)\s*-\s*(\d+)$/.exec(t);
  if (range) return Array.from({ length: Number(range[2]) - Number(range[1]) + 1 }, (_, i) => Number(range[1]) + i);
  return t.split(/[&+,]/).map((x) => Number(x.trim()));
}

const answerKey = new Map(); // first lesson number of a chapter -> its answers in order
{
  const keyPages = pages.filter((p) => p.items.some((it) => it.kind === "text" && it.size >= 26 && /ANSWER KEY/.test(it.text)));
  let chapter = null;
  for (const p of keyPages) {
    const texts = p.items.filter((it) => it.kind === "text" && it.size < 26 && it.top < 1110);
    for (const col of [0, 1]) {
      const items = texts.filter((it) => (it.left < 470 ? 0 : 1) === col).sort((a, b) => a.top - b.top);
      for (const it of items) {
        const head = it.bold ? /^(\d+(?:\s*[&+,-]\s*\d+)*)\.\s+\S/.exec(it.text) : null;
        if (head) {
          chapter = lessonNumbers(head[1])[0];
          if (!answerKey.has(chapter)) answerKey.set(chapter, []);
          continue;
        }
        if (chapter === null) continue;
        const list = answerKey.get(chapter);
        const start = /^(\d+)\)\s+(.*)$/.exec(it.text.trim());
        if (start && Number(start[1]) === list.length + 1) list.push(start[2].trim());
        else if (list.length) {
          // A word broken across lines is rejoined; otherwise lines join with a space.
          const last = list[list.length - 1];
          list[list.length - 1] = /[A-Za-z]-$/.test(last) && /^[a-z]/.test(it.text.trim()) ? last.slice(0, -1) + it.text.trim() : `${last} ${it.text.trim()}`;
        }
      }
    }
  }
}

const sections = [];
const exercises = [];
const byNumbers = new Map();
let exerciseNo = 0;
const SIDEBAR = 330;

for (const p of pages) {
  const items = p.items.filter((it) => it.top < 1110); // the running foot
  const side = items.filter((it) => it.left < SIDEBAR);
  const main = items.filter((it) => it.left >= SIDEBAR);
  // The sidebar opens with the lesson numbers ("3 & 4.") and the chapter's name in large type.
  const big = side.filter((it) => it.kind === "text" && it.size >= 26).sort((a, b) => a.top - b.top);
  const numbers = big[0] && /^\d+(\s*[&,-]\s*\d+)*\.$/.test(big[0].text.trim()) ? big[0].text.trim() : null;
  const name = big.slice(numbers ? 1 : 0).map((it) => it.text.trim()).join(" ").replace(/\s+/g, " ");
  if (/ANSWER KEY/.test(name)) continue; // read above: the answers go with their exercises
  if (!numbers && name !== "RESOURCES") continue; // the cover and the pages about MasterClass itself
  if (!numbers) {
    // The reading list at the back.
    let res = sections.find((s) => s.id === "resources");
    if (!res) {
      res = { id: "resources", title: "Resources", blocks: [], lessons: [999] };
      sections.push(res);
    }
    for (const b of pageBlocks({ ...p, items: items.filter((it) => !(it.kind === "text" && it.size >= 26)) }, body)) {
      if (b.t !== "fig") res.blocks.push(b.t === "h" ? { t: "h", level: 2, text: titleCase(b.text) } : { t: "p", text: b.text, ...(b.bold ? { bold: true } : {}), ...(b.italic ? { italic: true } : {}) });
    }
    continue;
  }
  if (name === "NOTES") continue; // blank lines to write on
  let section = byNumbers.get(numbers);
  if (!section) {
    const ns = lessonNumbers(numbers);
    section = { id: `lesson-${ns.join("-")}`, title: titleCase(name), part: ns.length > 2 ? `Lessons ${ns[0]} to ${ns[ns.length - 1]}` : ns.length > 1 ? `Lessons ${ns.join(" and ")}` : `Lesson ${ns[0]}`, blocks: [], lessons: ns, practice: 0 };
    for (const n of ns) {
      const v = lessons.find((l) => l.n === n);
      if (v) section.blocks.push({ t: "video", lesson: v.id, title: v.title });
    }
    byNumbers.set(numbers, section);
    sections.push(section);
  }
  const rest = side.filter((it) => !(it.kind === "text" && it.size >= 26));
  const practice = rest.some((it) => it.kind === "text" && /PRACTICE POSITIONS/.test(it.text));
  // Sidebar first (the quotation and the list of what the lesson covers), then the main column.
  for (const b of pageBlocks({ ...p, items: rest }, body)) {
    if (b.t === "fig") continue;
    if (/^SUBCHAPTERS$|^PRACTICE POSITIONS$|^Now you try!$/.test(b.text.trim())) {
      if (!section.blocks.some((x) => x.t === "h" && x.text === titleCase(b.text.trim()))) section.blocks.push({ t: "h", level: 2, text: titleCase(b.text.trim()) });
      continue;
    }
    section.blocks.push(b.t === "h" ? { t: "h", level: 2, text: b.text } : { t: "p", text: b.text, ...(b.italic ? { italic: true } : {}) });
  }
  if (practice) {
    // "1.)" with a diagram and whose move it is: an exercise.
    const figs = main.filter((it) => it.kind === "image").sort((a, b) => a.top - b.top);
    const caps = main.filter((it) => it.kind === "text" && /to move/i.test(it.text)).sort((a, b) => a.top - b.top);
    for (let i = 0; i < figs.length; i++) {
      const d = await readDiagram(figs[i].src);
      const cap = caps[i]?.text.trim() ?? "";
      const answer = answerKey.get(section.lessons[0])?.[section.practice] ?? null;
      section.practice++;
      const line = d && answer ? mainLine(d.board, answer) : null;
      section.blocks.push({ t: "h", level: 2, text: `Practice position ${section.practice}` });
      if (cap) section.blocks.push({ t: "p", text: cap });
      if (d && line) {
        // An exercise: the answer key gives its moves and its explanation.
        exerciseNo++;
        const para = { t: "p", text: answer };
        linkMoves([para], { board: d.board, turn: line.black ? "b" : "w" });
        exercises.push({ n: exerciseNo, chapter: section.id, fen: line.fen, line: line.ucis.length % 2 === 0 ? line.ucis.slice(0, -1) : line.ucis, page: p.number, ...(cap ? { hint: cap } : {}), explain: answer, ...(para.moves ? { explainMoves: para.moves } : {}) });
        section.blocks.push({ t: "x", n: exerciseNo, stop: true });
      } else {
        // Not a single line of moves (say, "find every skewer"): the position, live, with the book's answer under it.
        copyFileSync(path.join(xmlDir, figs[i].src), path.join(figDir, figs[i].src));
        section.blocks.push({ t: "fig", src: figs[i].src, width: figs[i].width, height: figs[i].height, boards: d ? [d] : [] });
        if (answer) section.blocks.push({ t: "h", level: 2, text: "Answer" }, { t: "p", text: answer });
      }
    }
    continue;
  }
  for (const b of pageBlocks({ ...p, items: main }, body)) {
    if (b.t === "fig") {
      const d = await readDiagram(b.src);
      copyFileSync(path.join(xmlDir, b.src), path.join(figDir, b.src));
      section.blocks.push({ t: "fig", src: b.src, width: b.width, height: b.height, boards: d ? [d] : [] });
    } else section.blocks.push(b.t === "h" ? { t: "h", level: 2, text: titleCase(b.text) } : { t: "p", text: b.text, ...(b.bold ? { bold: true } : {}), ...(b.italic ? { italic: true } : {}) });
  }
}

// Lessons the guidebook has no chapter for still get a place, with their video.
for (const v of lessons) {
  if (sections.some((s) => s.lessons.includes(v.n))) continue;
  const at = sections.findIndex((s) => Math.min(...s.lessons) > v.n);
  const sec = { id: `lesson-${v.n}`, title: v.title, part: `Lesson ${v.n}`, blocks: [{ t: "video", lesson: v.id, title: v.title }], lessons: [v.n], practice: 0 };
  if (at < 0) sections.push(sec);
  else sections.splice(at, 0, sec);
}

let linked = 0;
const chapters = [];
for (const s of sections) {
  linked += linkMoves(s.blocks);
  for (const b of s.blocks) {
    delete b.stop;
    for (const bd of b.boards ?? []) delete bd.board;
  }
  const ns = s.blocks.filter((b) => b.t === "x").map((b) => b.n);
  if (ns.length) chapters.push({ id: s.id, title: s.title, goal: "Now you try: find the move.", from: Math.min(...ns), to: Math.max(...ns) });
  delete s.lessons;
  delete s.practice;
}

writeFileSync(
  outPath,
  JSON.stringify({
    id: "kasparov-masterclass",
    title: "Garry Kasparov Teaches Chess",
    authors: "Garry Kasparov",
    publisher: "MasterClass",
    kind: "video",
    videoDir,
    lessons,
    chapters,
    notRead: [],
    book: { sections },
    exercises,
  }),
);
const figs = sections.flatMap((s) => s.blocks.filter((b) => b.t === "fig"));
console.log(`${lessons.length} videos, ${sections.length} sections, ${figs.length} figures (${figs.filter((f) => f.boards.length).length} live), ${exercises.length} practice positions, ${linked} moves linked`);
console.log(sections.map((s) => `${s.part}: ${s.title} (${s.blocks.length})`).join(" | "));

// Reads "Everyone's First Chess Workbook" (Peter Giannatos, New in Chess 2021)
// from the owner's own PDF into the raw course that check.mts verifies.
//
//   pdftohtml -xml book.pdf <xml>/book
//   node scripts/courses/first-chess-workbook.mjs <xml> <figures out> <raw.json>
//   npx tsx scripts/courses/check.mts <raw.json> data/courses/first-chess-workbook.json
//
// The course holds the whole book: its chapters as text and figures in
// reading order, each exercise with the book's hint and explanation, and the
// moves in the text linked to positions so they can be shown on a board. It
// is read from the owner's copy and written to data/ on their computer; none
// of it is in the repository.
import { copyFileSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fenOf, linkMoves, position } from "./book-build.mjs";
import { bodySize, pageBlocks, readPages } from "./book-text.mjs";
import { boardDarkness, classifyDark, findFrames, fromPlacement, loadGrey, placement } from "./diagrams.mjs";
import { entries, mainLine } from "./solutions.mjs";

const [, , xmlDir, figDir, outPath] = process.argv;

/** One diagram read by eye, which holds all twelve pieces: the templates everything else is matched against. */
const LABELLED = { "book-81_1.jpg": "4rrk1/1pq1ppbp/p1pp1np1/3P2B1/2P1n3/1PN2N2/P4PPP/1QR2RK1" };

/** What each chapter's exercises ask for, in a line. */
const GOALS = {
  "Capturing Free Pieces": "Take the piece that isn't defended.",
  "Counting Attackers and Defenders": "Count the attackers and the defenders, then win material.",
  "Intro to Defense": "Something of yours is attacked. Find the move that saves it.",
  "Assorted Checkmates in One": "Checkmate in one move.",
  Forks: "Attack two things at once.",
  Pins: "Use a pin to win material.",
  Skewer: "Attack the more valuable piece and win the one behind it.",
  "Discovered Attack": "Move one piece to uncover an attack from another.",
  "Discovered Check and Double Check": "Uncover a check and win material, or mate.",
  "Removing the Guard": "Get rid of the defender, then take what it was guarding.",
  "In-Between Move": "Before the obvious move, there's a stronger one to play first.",
  Decoy: "Lure a piece onto a bad square.",
  Overloaded: "One defender has two jobs. Make it fail at one.",
  "X-Ray": "A piece attacks or defends through another piece.",
  Interference: "Put a piece in the way of a defender.",
  "Trapping Pieces": "Take away a piece's last squares and win it.",
  "Defense/Recognizing Threats": "See the threat against you and stop it.",
  "Assorted Checkmates in Two": "Checkmate in two moves.",
  "Themed Checkmate Patterns": "Checkmate with a named pattern.",
  "Combinations/Setting Up Tactics": "Set the tactic up first, then play it.",
  "Finish like the World Champions": "Find the finish a world champion played.",
};

const slug = (t) => t.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const key = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

// ---- Reading boards out of figures -------------------------------------------------------------

/** The squares of one board in a figure, as darkness maps, a8 first. */
function squaresOf(img, f) {
  return boardDarkness(img, f.left + 1, f.top + 1, f.right, f.bottom);
}

const templates = [];
for (const [file, fen] of Object.entries(LABELLED)) {
  const img = await loadGrey(path.join(xmlDir, file));
  const maps = squaresOf(img, findFrames(img)[0]);
  fromPlacement(fen).forEach((piece, i) => {
    if (piece) templates.push({ piece, d: maps[i] });
  });
}

/**
 * Every board in a figure. Lesson figures carry arrows and circles drawn over the board, so a square
 * that matches no piece well is taken as empty; a board that still isn't a legal position is left unread.
 */
async function boardsIn(file) {
  const img = await loadGrey(path.join(xmlDir, file));
  if (img.h >= 590) return { boards: [], img }; // the cover and part-title art
  const out = [];
  for (const f of findFrames(img)) {
    const cls = squaresOf(img, f).map((d) => classifyDark(d, templates));
    const pieces = cls.map((c) => (c.piece && c.score >= 0.72 ? c.piece : ""));
    const board = placement(pieces);
    out.push({ board, frame: f, sure: !!(position(board, "w") ?? position(board, "b")) });
  }
  return { boards: out, img };
}

/** An exercise diagram's side to move: a box left of the first rank, filled for Black, outlined for White. */
function blackToMove(img, f) {
  const cell = (f.bottom - f.top) / 8;
  let dark = 0;
  let n = 0;
  for (let y = Math.round(f.bottom - cell * 1.1); y < f.bottom - 2; y++) {
    for (let x = Math.max(0, f.left - 60); x < f.left - 22; x++) {
      n++;
      if (img.data[y * img.w + x] < 110) dark++;
    }
  }
  return n > 0 && dark / n > 0.22;
}

// ---- The book as one stream of blocks ----------------------------------------------------------

const pages = readPages(path.join(xmlDir, "book.xml"));
const body = bodySize(pages);
const stream = [];
for (const p of pages) for (const b of pageBlocks(p, body)) stream.push({ ...b, page: p.number });

// The solutions are the last part; they become each exercise's explanation.
const solutionsAt = stream.findIndex((b, i) => b.t === "h" && key(b.text) === "solutions to exercises" && stream[i - 1]?.text === "PART IV");
const lesson = stream.slice(0, solutionsAt > 0 ? solutionsAt - 1 : stream.length);
const solutionText = stream
  .slice(solutionsAt + 1)
  .filter((b) => b.t !== "fig")
  .map((b) => b.text)
  .join("\n");
const answers = entries(solutionText);
// The publisher's database titles trail many solutions ("Free Piece 2-?, Capture the Free Piece: Free 2 2021."): not part of the explanation.
const tidy = (text) =>
  text
    .replace(/\s+[A-Z][\w’' ./+&-]*\d*-\?,[^.]*?(?:\(\d{4}|\d{4})\.?\s*$/, "")
    .replace(/\s+/g, " ")
    .trim();

// ---- Sections, exercises and figures -----------------------------------------------------------

mkdirSync(figDir, { recursive: true });
const sections = [];
const exercises = [];
const unread = [];
let part = null;
let current = null;
let chapterTitle = null;
let exerciseNo = null; // the "Exercise N" label waiting for its diagram
const chapters = [];

const open = (title, kind) => {
  current = { id: slug(title), title, ...(part && kind === "chapter" ? { part } : {}), blocks: [] };
  sections.push(current);
};

for (let i = 0; i < lesson.length; i++) {
  const b = lesson[i];
  const next = lesson[i + 1];
  // "PART II" then its title; "CHAPTER 5" then its title; front matter by its headings.
  if (b.t === "p" && b.bold && /^PART [IVX]+$/.test(b.text) && next?.t === "h") {
    part = next.text;
    open(next.text, "part");
    i++;
    continue;
  }
  if (b.t === "p" && b.bold && /^CHAPTER \d+$/.test(b.text) && next?.t === "h") {
    chapterTitle = Object.keys(GOALS).find((t) => key(t) === key(next.text)) ?? next.text;
    open(chapterTitle, "chapter");
    i++;
    continue;
  }
  if (b.t === "h" && b.level === 1 && !current?.part && !chapterTitle) {
    if (key(b.text) === "contents") {
      current = null; // the table of contents isn't needed: the app has its own
      continue;
    }
    open(b.text, "front");
    continue;
  }
  if (!current) continue;
  // The workbook's answer lines are blanks to write on; the board replaces them.
  if (b.t === "p" && (/^Answer:?$/.test(b.text) || /^\d+\.\s*_+(\s+_+)?$/.test(b.text))) continue;
  if (b.t === "p" && /^Exercise \d+$/.test(b.text)) {
    exerciseNo = Number(b.text.split(" ")[1]);
    continue;
  }
  if (b.t === "fig") {
    const { boards, img } = await boardsIn(b.src);
    if (exerciseNo !== null && boards.length === 1) {
      // An exercise: its position, with the hint that follows it and the explanation from the solutions.
      const n = exerciseNo;
      exerciseNo = null;
      const answer = answers.get(n);
      const line = answer ? mainLine(boards[0].board, answer) : null;
      let hint = null;
      const h = lesson.slice(i + 1, i + 6).findIndex((x) => x.t === "p" && x.bold && x.text === "HINT");
      if (h >= 0 && lesson[i + 2 + h]?.t === "p") {
        hint = lesson[i + 2 + h].text;
        lesson[i + 1 + h].skip = true;
        lesson[i + 2 + h].skip = true;
      }
      if (line && line.black === blackToMove(img, boards[0].frame)) {
        const explain = tidy(answer);
        const ex = { n, chapter: slug(chapterTitle), fen: line.fen, line: line.ucis, page: b.page, explain, ...(hint ? { hint } : {}) };
        // The explanation's own moves are linked from the exercise's position.
        const para = { t: "p", text: explain };
        linkMoves([para], { board: boards[0].board, turn: line.black ? "b" : "w" });
        if (para.moves) ex.explainMoves = para.moves;
        exercises.push(ex);
        current.blocks.push({ t: "x", n, stop: true });
      } else {
        unread.push({ n, why: !answer ? "no printed solution" : !line ? "the solution's first move isn't legal on the board that was read" : "side to move differs" });
        current.blocks.push({ t: "fig", src: b.src, width: b.width, height: b.height, boards: [] });
      }
      continue;
    }
    if (boards.length === 0 && img.h >= 590) continue; // cover art
    copyFileSync(path.join(xmlDir, b.src), path.join(figDir, b.src));
    current.blocks.push({ t: "fig", src: b.src, width: b.width, height: b.height, boards: boards.filter((x) => x.sure).map((x) => ({ board: x.board, at: [x.frame.left / img.w, x.frame.top / img.h, x.frame.right / img.w, x.frame.bottom / img.h].map((v) => Math.round(v * 1000) / 1000) })) });
    continue;
  }
  if (b.skip) continue;
  if (b.t === "p" && b.bold && b.text === "HINT") continue;
  current.blocks.push(b.t === "h" ? { t: "h", level: b.level, text: b.text } : { t: "p", text: b.text, ...(b.bold ? { bold: true } : {}), ...(b.italic ? { italic: true } : {}) });
}

// Chapter ranges for the exercise list, and clickable moves through each section.
let linked = 0;
for (const s of sections) {
  linked += linkMoves(s.blocks);
  for (const b of s.blocks) {
    delete b.stop;
    for (const bd of b.boards ?? []) delete bd.board;
  }
  const ns = s.blocks.filter((b) => b.t === "x").map((b) => b.n);
  if (ns.length && GOALS[s.title]) chapters.push({ id: s.id, title: s.title, goal: GOALS[s.title], from: Math.min(...ns), to: Math.max(...ns) });
}
void fenOf;

writeFileSync(
  outPath,
  JSON.stringify({
    id: "first-chess-workbook",
    title: "Everyone's First Chess Workbook",
    authors: "Peter Giannatos",
    publisher: "New in Chess, 2021",
    kind: "exercises",
    chapters,
    notRead: unread,
    book: { sections },
    exercises,
  }),
);
const figs = sections.flatMap((s) => s.blocks.filter((b) => b.t === "fig"));
console.log(`${sections.length} sections, ${sections.reduce((n, s) => n + s.blocks.length, 0)} blocks, ${figs.length} figures (${figs.filter((f) => f.boards.length).length} with a board that reads), ${linked} moves linked in the text`);
console.log(`${exercises.length} exercises read (${exercises.filter((e) => e.hint).length} with a hint), ${unread.length} not read`);
for (const u of unread) console.log(`  ${u.n}: ${u.why}`);

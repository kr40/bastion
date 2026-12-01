// Reads Laszlo Polgar's "Chess: 5334 Problems, Combinations and Games" from
// the owner's own PDF into the raw course that check.mts verifies.
//
//   pdftohtml -xml -i book.pdf <xml>/book
//   pdftoppm -r 110 -png -f 3 -l 15 book.pdf <pages>/p     (and 764-820, 971-1184: the pages shown as printed)
//   node scripts/courses/polgar-5334.mjs <xml> <pages> <figures out> <raw.json>
//   npx tsx scripts/courses/check.mts <raw.json> data/courses/polgar-5334.json
//
// This PDF is typeset, and its diagrams are set in a chess font: each rank is
// eight characters of text, one per square. So every position is read exactly,
// with no image work. The book's problems are mates in one, two and three
// (the engine confirms each promised mate and gives the line), positions from
// 600 miniature games, simple endgames, and combinations. The page headings
// say who is to move where the book says it; where it doesn't, check.mts
// finds the side that has the mate or the win.
//
// The foreword, the scores of the 600 games and the printed solutions are set
// in a figurine font that doesn't survive as text, so those pages are shown
// as the book prints them. Everything stays in data/ on the owner's computer.
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { pageFigure } from "./book-build.mjs";
import { readPages } from "./book-text.mjs";

const [, , xmlDir, pagesDir, figDir, outPath] = process.argv;
mkdirSync(figDir, { recursive: true });

/** The diagram font: one character per square. Capitals are White, the second alphabet is the same pieces on dark squares. */
const GLYPH = { Z: "", 0: "", K: "K", Q: "Q", R: "R", B: "B", N: "N", P: "P", J: "K", L: "Q", S: "R", A: "B", M: "N", O: "P", k: "k", q: "q", r: "r", b: "b", n: "n", p: "p", j: "k", l: "q", s: "r", a: "b", m: "n", o: "p" };
const RANK = /^[0ZKQRBNPkqrbnpJLSAMOjlsamo]{8}$/;

function fenRank(text) {
  let out = "";
  let gap = 0;
  for (const c of text) {
    const piece = GLYPH[c];
    if (!piece) gap++;
    else {
      if (gap) out += gap;
      gap = 0;
      out += piece;
    }
  }
  return out + (gap || "");
}

/**
 * Castling rights for a diagram: allowed wherever a king and a rook stand on their home squares,
 * which is the convention for problems (castling is legal unless it can be shown not to be).
 */
function castling(ranks) {
  const at = (rank, file) => {
    let f = 0;
    for (const c of ranks[8 - rank]) {
      if (/\d/.test(c)) f += Number(c);
      else {
        if (f === file) return c;
        f++;
      }
      if (f > file) break;
    }
    return "";
  };
  const out = (at(1, 4) === "K" ? (at(1, 7) === "R" ? "K" : "") + (at(1, 0) === "R" ? "Q" : "") : "") + (at(8, 4) === "k" ? (at(8, 7) === "r" ? "k" : "") + (at(8, 0) === "r" ? "q" : "") : "");
  return out || "-";
}

const slug = (t) => t.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** What a page heading ("2.1 White to Move #2", "5.1 White draws (5063-5104)") says about its problems. */
function about(heading) {
  const title = heading.replace(/^\d+\.\d+\s+/, "").replace(/\s*\(\d+-\d+\)\s*$/, "").trim();
  const mate = /Mate in 1/i.test(title) ? 1 : /#2/.test(title) ? 2 : /#3/.test(title) ? 3 : null;
  const turn = /^Black|Black to move|Black wins|Black draws/i.test(title) ? "b" : /^White|White to move|White wins|White draws/i.test(title) ? "w" : null;
  const goal = mate
    ? `Checkmate in ${["one move", "two moves", "three moves"][mate - 1]}.`
    : /draws/i.test(title)
      ? "Find the move that holds the draw."
      : /wins/i.test(title)
        ? "Find the winning move."
        : /Games/i.test(title)
          ? "A position from a short game. Find the move that decides it."
          : "Find the combination.";
  const range = /\((\d+)-(\d+)\)/.exec(heading);
  const name = /Polg/.test(title) ? "Combinations from the Polgar sisters' games" : title.replace(/#(\d)/, "mate in $1").replace(/\s+/g, " ");
  return { title: range && !/Polg/.test(title) ? `${name} (${range[1]} to ${range[2]})` : name, mate, turn, goal };
}

const pages = readPages(path.join(xmlDir, "book.xml"));
const exercises = [];
const chapters = [];
const sections = [];
let n = 0;
let mismatched = 0;
/** Pages shown as printed: the front matter, the game scores, the solutions. */
const printed = { front: [], games: [], solutions: [] };

for (const p of pages) {
  const texts = p.items.filter((it) => it.kind === "text");
  const rows = texts.filter((it) => RANK.test(it.text.trim()));
  if (rows.length < 8) {
    if (p.number >= 3 && p.number <= 15) printed.front.push(p.number);
    else if (p.number >= 764 && p.number <= 820) printed.games.push(p.number);
    else if (p.number >= 971) printed.solutions.push(p.number);
    continue;
  }
  if (p.number < 16) continue; // the cover's diagram
  const heading = texts.find((it) => it.size >= 20 && it.size <= 24 && it.top < 100 && /^\d+\.\d+\s/.test(it.text.trim()))?.text.trim() ?? "";
  const info = about(heading);
  let chapter = chapters[chapters.length - 1];
  if (!chapter || chapter.heading !== heading) {
    chapter = { id: slug(heading || `part-${chapters.length + 1}`), heading, title: info.title || "Problems", goal: info.goal, from: n + 1, to: n };
    chapters.push(chapter);
    sections.push({ id: chapter.id, title: chapter.title, blocks: [{ t: "p", text: info.goal }] });
  }
  if (!heading && chapters.length > 1) {
    // The book's last problem sits alone on a page with no heading: it belongs to the chapter before.
    chapters.pop();
    sections.pop();
    chapter = chapters[chapters.length - 1];
  }
  const section = sections[sections.length - 1];
  // Two columns of three diagrams, numbered down each column.
  const numbers = texts.filter((it) => it.size >= 30 && /^\d+$/.test(it.text.trim()));
  for (const col of [0, 1]) {
    const mine = rows.filter((it) => (it.left < p.width / 2 ? 0 : 1) === col).sort((a, b) => a.top - b.top);
    for (let i = 0; i + 8 <= mine.length; i += 8) {
      const eight = mine.slice(i, i + 8);
      n++;
      const printed = numbers.filter((it) => (it.left < p.width / 2 ? 0 : 1) === col && it.top < eight[0].top).sort((a, b) => b.top - a.top)[0];
      if (printed && Number(printed.text) !== n) mismatched++;
      const ranks = eight.map((it) => fenRank(it.text.trim()));
      const board = ranks.join("/");
      const rights = castling(ranks);
      const turn = info.turn ?? "w";
      exercises.push({
        n,
        chapter: chapter.id,
        fen: `${board} ${turn} ${rights} - 0 1`,
        // Where the heading doesn't say who moves, the engine tries the other side too.
        ...(info.turn ? {} : { altFen: `${board} b ${rights} - 0 1` }),
        line: [],
        page: p.number,
        ...(info.mate ? { expectMate: info.mate } : {}),
      });
      chapter.to = n;
      section.blocks.push({ t: "x", n });
    }
  }
}

// The pages shown as printed take their places around the problems.
async function printedSection(id, title, numbers) {
  const blocks = [];
  for (const k of numbers) {
    const fig = await pageFigure(pagesDir, figDir, k);
    if (fig) blocks.push(fig);
  }
  return blocks.length ? { id, title, blocks } : null;
}
const front = await printedSection("foreword", "Foreword and key to symbols", printed.front);
const games = await printedSection("the-600-games", "The 600 miniature games (their moves)", printed.games);
const solutions = await printedSection("solutions", "Solutions, as printed", printed.solutions);
const book = [front, ...sections, solutions].filter(Boolean);
if (games) book.splice(book.findIndex((x) => /games/i.test(x.title) && x !== games) + 1 || book.length, 0, games);

writeFileSync(
  outPath,
  JSON.stringify({
    id: "polgar-5334",
    title: "Chess: 5334 Problems, Combinations and Games",
    authors: "Laszlo Polgar",
    publisher: "Black Dog and Leventhal",
    kind: "exercises",
    chapters: chapters.map((c) => ({ id: c.id, title: c.title, goal: c.goal, from: c.from, to: c.to })),
    notRead: [],
    book: { sections: book },
    exercises,
  }),
);
console.log(`${exercises.length} positions read from the text; ${mismatched} where the printed number disagrees with the count`);
console.log(chapters.map((c) => `${c.title}: ${c.from}-${c.to}`).join(" | "));
console.log(`${book.length} sections; pages shown as printed: ${printed.front.length} front, ${printed.games.length} game scores, ${printed.solutions.length} solutions`);

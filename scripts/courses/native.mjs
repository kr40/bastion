// Turns a course read from a book into a native exercise course (PLAN-5 part A).
//
//   node scripts/courses/native.mjs <book>          rewrites data/courses/<book>.json in place
//   node scripts/courses/native.mjs <book> --dry    says what it would do
//
// The importers read a book as a book: its pages or text in sections, with the exercises among them.
// The owner asked for the opposite: exercises first, each chapter with a short lesson in typed text and
// live diagrams, explanations as typed text, and no pictures cut from a page. This is the last step of
// an import (import.mjs runs it), and it can be run by itself on a course that is already built.
//
// What it does, per book, is below. The Kasparov course is not touched: it keeps its guidebook.
import { existsSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { Chess } from "chessops/chess";
import { parseFen } from "chessops/fen";
import { linkMoves } from "./book-build.mjs";

const here = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"));
const root = path.resolve(here, "..", "..");
const p = (text) => ({ t: "p", text });

// ---- Polgar, 5334 Problems: exercises only. Each chapter gets a few sentences in the app's own words
// (the book has none: it is diagrams and a list of solutions), and a plainer title.
const POLGAR = {
  "1-1-mate-in-1": {
    title: "Mate in one",
    lesson: [p("White gives checkmate with one move."), p("Look at every check first. One of them leaves the king no square to go to, no way to take the checking piece and nothing to put in between. A check that lets the king out is the wrong check.")],
  },
  "2-1-white-to-move-2": {
    title: "Mate in two: White to move",
    lesson: [
      p("White mates in two moves, whatever Black replies."),
      p("The first move is often a quiet one: it takes away the king's last squares, or sets up a mate that can't be stopped. Before you play it, find Black's best defence and make sure the mate is still there."),
    ],
  },
  "2-2-combinations-2-451-3514": {
    title: "Mate in two: combinations",
    lesson: [
      p("Positions from play where the side to move forces mate in two."),
      p("Start with the checks and captures near the king, sacrifices included. Giving up a piece is right when it drags the king into the open or removes its last defender. Most are White to move; the board is turned to the side that moves."),
    ],
  },
  "2-3-combinations-2-3515-3718": {
    title: "Mate in two: more combinations",
    lesson: [p("Two hundred more mates in two from play."), p("By now the first idea you look at should be the most forcing one: a check that can only be answered one way.")],
  },
  "3-1-combinations-3-3719-4462": {
    title: "Mate in three: combinations",
    lesson: [
      p("The mate now takes three moves: two forcing moves and the finish."),
      p("Find the final mating picture first, then work back to the move that starts it. Check each of the opponent's replies. Where there are two, both must end in mate."),
    ],
  },
  "4-7-600-games-diagrams": {
    title: "From 600 short games: the deciding move",
    lesson: [
      p("Each position comes from a short game. One side has gone wrong early; find the move that punishes it."),
      p("The book prints these games in full rather than an answer for each diagram, so the move asked for here is the engine's best."),
    ],
  },
  "5-1-white-draws-5063-5104": {
    title: "Endgames: White draws",
    lesson: [
      p("White is worse and has one way to hold."),
      p("Think of stalemate, perpetual check, a fortress, or giving up the last piece for the last pawn. Only the first move is asked for, and it is the engine's."),
    ],
  },
  "5-2-white-wins-5105-5206": {
    title: "Endgames: White wins",
    lesson: [
      p("Composed endings where one precise move wins."),
      p("Look for the move that queens a pawn, wins a piece or shuts the enemy king out. The obvious move usually lets the win slip. Only the first move is asked for, and it is the engine's."),
    ],
  },
  "6-1-polg": {
    title: "From the Polgar sisters' games",
    lesson: [p("Positions from games played by Susan, Sofia and Judit Polgar."), p("Find the move that starts the combination: a sacrifice, a fork or a mating attack. Only the first move is asked for, and it is the engine's.")],
  },
};

function polgar(course) {
  for (const ch of course.chapters) {
    const mine = POLGAR[ch.id];
    if (!mine) throw new Error(`No lesson written for the chapter "${ch.id}".`);
    ch.title = mine.title;
    ch.lesson = mine.lesson;
  }
  delete course.book;
  return { drop: ["fig"] };
}

// ---- Everyone's First Chess Workbook: each chapter's teaching text becomes its lesson.
//
// The book is read as sections of blocks: paragraphs, headings, figures (a picture of one or two
// diagrams, with the positions read from it) and the places of the exercises. A lesson keeps the
// paragraphs and headings, turns each diagram into a live board, and drops what only makes sense on
// paper: the "Guided Practice" worksheet (a repeat of the diagram with a blank to write in) and the
// "Test" headings between exercises, and a sentence that sends you to a section of the printed book.
// Each part's introduction is kept with the course, to be opened from the part's heading.
// The foreword, preface and introduction are left out: they are about using the printed workbook.
const norm = (t) => t.toLowerCase().replace(/[^a-z]/g, "");

/**
 * A position as the board can use it: a castling field the rules accept, or none; and, where a diagram
 * shows a check or a mate and was read as the checking side's move (which no board accepts), the move
 * given to the side in check.
 */
function cleanFen(fen) {
  const ok = (f) => {
    const setup = parseFen(f);
    return setup.isOk && Chess.fromSetup(setup.value).isOk;
  };
  if (ok(fen)) return fen;
  const parts = fen.split(" ");
  parts[2] = "-";
  if (ok(parts.join(" "))) return parts.join(" ");
  parts[1] = parts[1] === "w" ? "b" : "w";
  parts[3] = "-";
  return ok(parts.join(" ")) ? parts.join(" ") : fen;
}

/** The piece on a square of a FEN's board ("e4"), or null. */
function pieceAt(fen, square) {
  const rows = fen.split(" ")[0].split("/");
  const row = rows[8 - Number(square[1])];
  let file = 0;
  for (const ch of row) {
    if (/\d/.test(ch)) file += Number(ch);
    else {
      if (file === square.charCodeAt(0) - 97) return ch;
      file++;
    }
  }
  return null;
}

function lessonFrom(section, title) {
  const out = [];
  let skip = false;
  for (const b of section.blocks) {
    if (b.t === "x") {
      skip = false;
      continue;
    }
    if (b.t === "h") {
      skip = /Guided Practice$/.test(b.text);
      if (skip || /[–-]\s*Tests?$/.test(b.text) || norm(b.text) === norm(title)) continue;
      out.push(b);
      continue;
    }
    if (skip) continue;
    if (b.t === "fig") {
      const boards = (b.boards ?? []).filter((x) => x.fen);
      boards.forEach((x, k) => out.push({ t: "board", fen: cleanFen(x.fen), ...(boards.length > 1 ? { caption: `Diagram ${k + 1}` } : {}) }));
      continue;
    }
    if (b.t !== "p" || /\brefer to the\b.*\bsection\b/i.test(b.text)) continue;
    // A short bold line with no moves in it is a heading in the book.
    if (b.bold && !b.moves?.length && b.text.length <= 44 && !/\d\./.test(b.text)) out.push({ t: "h", level: 2, text: b.text });
    else out.push(b.moves?.length ? b : { ...b, text: b.text.replace(/^•(?=\S)/, "• ") });
  }
  // The reader could not tell whose move a diagram shows. The text after it can: the first move it
  // gives is made by a piece on the diagram, and that piece's colour is the side to move. Where the
  // text gives the move without a position ("the best move for Black is 1...Rxe2"), its number says
  // it. The second diagram of a pair is the first after that move, so the other side is to move.
  const turn = (b, side) => {
    const parts = b.fen.split(" ");
    parts[1] = side;
    b.fen = cleanFen(parts.join(" "));
  };
  out.forEach((b, i) => {
    if (b.t !== "board" || b.caption === "Diagram 2") return;
    let side = null;
    for (const later of out.slice(i + 1)) {
      if (later.t === "board" && later.caption !== "Diagram 2") break;
      if (later.t !== "p") continue;
      const move = later.moves?.[0];
      const piece = move ? pieceAt(b.fen, move.uci.slice(0, 2)) : null;
      if (piece) side = piece === piece.toUpperCase() ? "w" : "b";
      else {
        const first = later.text.match(/\b1(\.\.\.|\.)[KQRBNa-hO0]/);
        if (first) side = first[1] === "..." ? "b" : "w";
      }
      if (side) break;
    }
    if (!side) return;
    turn(b, side);
    if (out[i + 1]?.t === "board" && out[i + 1].caption === "Diagram 2") turn(out[i + 1], side === "w" ? "b" : "w");
  });
  return out;
}

/**
 * The last chapter has no lesson text: before each champion's exercises the book gives his name and
 * years, and under each diagram the ideas the solution uses. The name goes with each of his exercises
 * (shown above the board), the ideas become the exercise's hint, and the chapter's lesson is the list
 * of champions.
 */
function champions(section, chapter, byNumber) {
  const lesson = [];
  let champion = null;
  let exercise = null;
  let concepts = false;
  for (const b of section.blocks) {
    if (b.t === "x") {
      exercise = byNumber.get(b.n) ?? null;
      if (exercise && champion) exercise.intro = champion;
    } else if (b.t === "p" && b.bold && /^CONCEPTS USED/i.test(b.text)) concepts = true;
    else if (b.t === "p" && concepts) {
      if (exercise && !exercise.hint) exercise.hint = `The ideas in it: ${b.text.replace(/\s*\+\s*/g, ", ").replace(/\.$/, "")}.`;
      concepts = false;
    } else if (b.t === "p" && b.bold && /World Champion/.test(b.text)) {
      champion = b.text;
      lesson.push({ t: "h", level: 2, text: b.text });
    } else if (b.t === "p") lesson.push(b);
  }
  chapter.lesson = lesson;
}

function workbook(course) {
  if (!course.book) throw new Error("This course has no book left to take the lessons from: it has been converted already.");
  const sections = new Map(course.book.sections.map((x) => [x.id, x]));
  const byNumber = new Map(course.exercises.map((e) => [e.n, e]));
  let part = null;
  for (const ch of course.chapters) {
    const section = sections.get(ch.id);
    if (!section) throw new Error(`The book has no section for the chapter "${ch.id}".`);
    if (section.part) ch.part = section.part;
    if (ch.id === "finish-like-the-world-champions") {
      champions(section, ch, byNumber);
      continue;
    }
    const lesson = lessonFrom(section, ch.title);
    if (section.part && section.part !== part) {
      part = section.part;
      const intro = course.book.sections.find((x) => norm(x.title) === norm(part) && !x.part);
      if (intro) (course.parts ??= []).push({ title: part, intro: lessonFrom(intro, part) });
    }
    ch.lesson = lesson;
  }
  delete course.book;
  return { drop: ["fig"] };
}

// ---- 1001 Chess Exercises for Beginners: typed explanations and typed lessons.
//
// The import cut each printed solution out of its page as a picture, and kept each chapter's concept
// pages as page pictures. Both were read and typed, and are kept beside the course on this computer
// (data/courses/1001-chess-exercises/typed/*.json for the solutions, lessons.json for the lessons),
// never in the repository. Here every typed solution becomes the exercise's explanation, with its
// moves linked to positions so they can be selected, and every lesson is set with live diagrams.
// The pictures are then deleted.
function readTyped(folder) {
  const dirTyped = path.join(folder, "typed");
  if (!existsSync(dirTyped)) throw new Error(`No typed solutions in ${dirTyped}.`);
  const out = {};
  for (const f of readdirSync(dirTyped).filter((x) => x.endsWith(".json")).sort()) Object.assign(out, JSON.parse(readFileSync(path.join(dirTyped, f), "utf8")));
  return out;
}

/**
 * Exercises the import leaves out, and boards it gets wrong, put right by hand (mended.json beside the
 * course). The scan draws some pieces as glyphs, so the page image the boards are read from lacks them;
 * these were read from the pages rendered whole and their lines checked with the engine. The "missing
 * piece" exercises (add a piece so that it is mate) are among them: they have a `place` and no line.
 */
function addMended(course) {
  const file = path.join(root, "data", "courses", course.id, "mended.json");
  if (!existsSync(file)) return;
  const mended = JSON.parse(readFileSync(file, "utf8"));
  for (const [n, fen] of Object.entries(mended.boards ?? {})) {
    const ex = course.exercises.find((e) => e.n === Number(n));
    if (ex) ex.fen = fen;
  }
  const put = new Set(mended.exercises.map((e) => e.n));
  course.exercises = [...course.exercises.filter((e) => !put.has(e.n)), ...mended.exercises].sort((a, b) => a.n - b.n);
  course.notRead = (course.notRead ?? []).filter((r) => !put.has(r.n));
  if (course.checked) {
    course.checked.leftOut = course.checked.leftOut.filter((n) => !put.has(n));
    course.checked.passed = course.exercises.length;
  }
  // Captions the first reading missed (the scan draws them as glyphs too), read from the pages rendered whole.
  const hintsFile = path.join(root, "data", "courses", course.id, "hints.json");
  if (existsSync(hintsFile)) {
    const hints = JSON.parse(readFileSync(hintsFile, "utf8"));
    for (const ex of course.exercises) if (!ex.hint && hints[ex.n]) ex.hint = hints[ex.n];
  }
}

function exercises1001(course) {
  const folder = path.join(root, "data", "courses", course.id);
  const typed = readTyped(folder);
  const lessons = JSON.parse(readFileSync(path.join(folder, "lessons.json"), "utf8"));
  let unlinked = 0;
  for (const ex of course.exercises) {
    // An exercise that asks for a piece to be added has no moves to explain: the answer is the square.
    if (ex.place) continue;
    const text = typed[ex.n];
    if (!text) throw new Error(`No typed solution for exercise ${ex.n}.`);
    const para = { t: "p", text };
    linkMoves([para], { board: ex.fen.split(" ")[0], turn: ex.fen.split(" ")[1] });
    ex.explain = text;
    if (para.moves?.length) ex.explainMoves = para.moves;
    else unlinked++;
    delete ex.explainImg;
  }
  for (const ch of course.chapters) {
    const items = lessons[ch.id];
    if (!items) continue;
    const blocks = items.map((it) => (typeof it === "string" ? { t: "p", text: it } : it.fen ? { t: "fig", boards: [{ board: it.fen.split(" ")[0] }], fen: it.fen } : { t: "h", level: 2, text: it.h }));
    linkMoves(blocks);
    ch.lesson = blocks.map((b) => (b.t === "fig" ? { t: "board", fen: cleanFen(b.fen) } : b));
  }
  if (unlinked) console.log(`  ${unlinked} explanations have no move that could be linked.`);
  delete course.book;
  return { drop: ["fig"] };
}

// ---- Garry Kasparov Teaches Chess: one chapter per lesson.
//
// The course was its videos, a guidebook read in a separate reader, and practice positions under
// nine of its lessons. Now every lesson of the guidebook is a chapter, in the course's order: its
// video or videos first, then the guidebook's text with each diagram as a live board, then its
// practice positions. The guidebook's own navigation (the list of subchapters) is left out, and its
// pictures are deleted.
/**
 * Mends paragraphs the first reading broke. The guidebook sets book titles in italics, and the
 * reader that keeps fonts apart took each one out of its sentence: "…in his 2017 book" / "Deep
 * Thinking." / "can find this book here ." The same PDF read as plain text (pdftotext -raw) has every
 * sentence whole, so each paragraph is found there by how it begins and taken up to where the next
 * one begins; the loose pieces after it are then dropped. A paragraph that can't be found is joined
 * to its pieces as they stand.
 */
function mend(lesson, raw) {
  const flat = (t) => t.replace(/\s+/g, " ").trim();
  // The plain text, without the running heads and page numbers that fall inside a paragraph over a page break.
  const lines = raw.split(/\r?\n|\f/).filter((l) => !/^\s*\d+\s*$/.test(l) && !/^\s*\d+(-\d+)*\.\s*$/.test(l) && !(l.trim().length >= 3 && l === l.toUpperCase() && /[A-Z]/.test(l)));
  const text = flat(lines.join("\n").replace(/([a-z])-\n([a-z])/g, "$1$2"));
  const isP = (b) => b?.t === "p";
  const bullet = (b) => isP(b) && b.text.startsWith("•");
  // A quotation and its attribution stand as they are. (A title in italics is one of the loose pieces.)
  const quote = (b) => isP(b) && /^[“"—]/.test(b.text);
  // A loose piece: it starts in the middle of a sentence, or is a short run inside a list, or a short title before such a piece.
  const piece = (i, inList) => {
    const b = lesson[i];
    if (!isP(b) || bullet(b) || quote(b) || b.moves?.length) return false;
    if (/^[a-z.,;:)]/.test(b.text)) return true;
    if (b.text.length >= 70) return false;
    if (inList) return true;
    const next = lesson[i + 1];
    return isP(next) && !bullet(next) && /^[a-z.,;:)]/.test(next.text);
  };
  const out = [];
  let from = 0;
  let inList = false;
  for (let i = 0; i < lesson.length; i++) {
    const b = lesson[i];
    if (!isP(b)) {
      inList = false;
      out.push(b);
      continue;
    }
    if (quote(b) || b.moves?.length) {
      out.push(b);
      continue;
    }
    inList = bullet(b) || (inList && piece(i, true));
    const pieces = [];
    while (piece(i + 1 + pieces.length, bullet(b))) pieces.push(lesson[i + 1 + pieces.length]);
    if (pieces.length === 0) {
      out.push(b);
      continue;
    }
    // Where this paragraph begins in the plain text, and where the next whole one does.
    const start = text.indexOf(flat(b.text).slice(0, 32), from);
    const after = lesson.slice(i + 1 + pieces.length).find((x) => isP(x) && !quote(x) && x.text.length > 20);
    const end = start >= 0 && after ? text.indexOf(flat(after.text).slice(0, 32), start + 10) : -1;
    const joined = flat([b.text, ...pieces.map((x) => x.text)].join(" ")).replace(/\s+([.,;:])/g, "$1");
    let whole = start >= 0 && end > start ? text.slice(start, end).trim() : null;
    // A list entry the book prints as "• Title by Author" was read as "• by Author" and then the title.
    if (!whole && /^• by /.test(b.text) && pieces.length === 1) whole = `• ${pieces[0].text} ${b.text.slice(2)}`;
    const sane = whole && whole.length >= b.text.length && whole.length <= joined.length + 60;
    const plain = { ...b, text: sane ? whole : joined };
    delete plain.italic;
    out.push(plain);
    if (start >= 0 && sane) from = start + 10;
    i += pieces.length;
  }
  return out;
}

function kasparov(course) {
  if (!course.book) throw new Error("This course has no guidebook left to take the lessons from: it has been converted already.");
  const rawPath = path.join(root, "data", "courses", ".work", course.id, "guidebook-raw.txt");
  const raw = existsSync(rawPath) ? readFileSync(rawPath, "utf8") : null;
  if (!raw) console.log("  (no plain text of the guidebook beside the course: sentences split around italics are joined as they stand)");
  const old = new Map(course.chapters.map((c) => [c.id, c]));
  // The guidebook's box titles are set in capitals ("LEARN MORE", "GARRY ’S DOUBLE CHECK"): headings, in ordinary case.
  const boxTitle = (text) => {
    const t = text.replace(/\s+’/g, "’").replace("CONGRATUL ATIONS", "CONGRATULATIONS").toLowerCase();
    return (t[0].toUpperCase() + t.slice(1)).replace(/\bgarry\b/g, "Garry");
  };
  const chapters = [];
  for (const section of course.book.sections) {
    const lesson = [];
    const blocks = section.blocks;
    let subchapters = false;
    for (let i = 0; i < blocks.length; i++) {
      const b = blocks[i];
      // A practice position that is an exercise of the course: its place is kept, to be shown as a
      // small board that opens the exercise. The guidebook's label goes with it.
      if (b.t === "x") {
        lesson.push({ t: "x", n: b.n, ...(b.label ? { label: b.label } : {}) });
        continue;
      }
      // "Practice position 2" and its "White to move", when what follows is the exercise itself:
      // the card says both.
      if (b.t === "h" && /^practice position \d+$/i.test(b.text.trim()) && blocks[i + 1]?.t === "p" && blocks[i + 2]?.t === "x") {
        blocks[i + 2] = { ...blocks[i + 2], label: b.text.trim() };
        i++;
        continue;
      }
      // The lesson's own title, repeated as its first heading; and "Now You Try!" under "Practice Positions".
      if (b.t === "h" && (norm(b.text) === norm(section.title) || /^now you try!?$/i.test(b.text.trim()))) continue;
      if (b.t === "h" && /^practice positions$/i.test(b.text.trim())) {
        lesson.push({ t: "h", level: 1, text: "Practice positions" });
        continue;
      }
      if (b.t === "fig") {
        for (const x of b.boards ?? []) if (x.fen) lesson.push({ t: "board", fen: cleanFen(x.fen) });
        continue;
      }
      if (b.t === "h" && /^subchapters$/i.test(b.text.trim())) {
        subchapters = true;
        continue;
      }
      // The list under "Subchapters" names the parts of the video.
      if (subchapters && b.t === "p" && /^•/.test(b.text.trim())) continue;
      subchapters = false;
      // A quotation set as headings reads as text.
      if (b.t === "h" && /^[“"—]/.test(b.text.trim())) {
        lesson.push({ t: "p", text: b.text.trim(), italic: true });
        continue;
      }
      if (b.t === "p" && b.text.length < 60 && /[A-Z]/.test(b.text) && b.text === b.text.toUpperCase()) {
        lesson.push({ t: "h", level: 2, text: boxTitle(b.text.trim()) });
        continue;
      }
      lesson.push(b.t === "p" && !b.moves?.length ? { ...b, text: b.text.replace(/^•\s+/, "• ") } : b);
    }
    // Whose move a diagram shows: the line before it says ("Black to move"), or the first move given after it does.
    lesson.forEach((b, i) => {
      if (b.t !== "board") return;
      const before = lesson[i - 1]?.t === "p" ? lesson[i - 1].text : "";
      const next = lesson.slice(i + 1).find((x) => x.t === "p");
      const said = /\bBlack to move\b/.test(before) ? "b" : /\bWhite to move\b/.test(before) ? "w" : null;
      const first = next?.text.match(/\b1(\.\.\.|\.)\s?[KQRBNa-hO0]/);
      const side = said ?? (first ? (first[1] === "..." ? "b" : "w") : null);
      if (!side) return;
      const parts = b.fen.split(" ");
      parts[1] = side;
      b.fen = cleanFen(parts.join(" "));
    });
    const was = old.get(section.id);
    chapters.push({ ...(was ?? { id: section.id, title: section.title, goal: "", from: 0, to: 0 }), title: (was?.title ?? section.title).replace(/\s*\/\s*/g, " and "), lesson: mend(lesson, raw ?? "") });
  }
  for (const id of old.keys()) if (!chapters.some((c) => c.id === id)) throw new Error(`The chapter "${id}" has no lesson in the guidebook.`);
  // Every exercise has its place in a lesson.
  const placed = new Set(chapters.flatMap((c) => c.lesson.filter((b) => b.t === "x").map((b) => b.n)));
  const lost = course.exercises.filter((e) => !placed.has(e.n)).map((e) => e.n);
  if (lost.length) throw new Error(`Exercises with no place in a lesson: ${lost.join(", ")}.`);
  course.chapters = chapters;
  delete course.book;
  return { drop: ["fig"] };
}

const BOOKS = { "polgar-5334": polgar, "first-chess-workbook": workbook, "1001-chess-exercises": exercises1001, "kasparov-masterclass": kasparov };

const [, , book, flag] = process.argv;
if (!book || !BOOKS[book]) {
  console.error(`Give one of: ${Object.keys(BOOKS).join(", ")}`);
  process.exit(1);
}
const file = path.join(root, "data", "courses", `${book}.json`);
const course = JSON.parse(readFileSync(file, "utf8"));
if (book === "1001-chess-exercises") addMended(course);
const before = { exercises: course.exercises.length, numbers: course.exercises.map((e) => e.n).join(",") };
const { drop } = BOOKS[book](course);
// Progress is kept by exercise number, so the numbers must come through unchanged.
if (course.exercises.length !== before.exercises || course.exercises.map((e) => e.n).join(",") !== before.numbers) throw new Error("The exercises changed: refusing to write.");
const pictures = course.exercises.filter((e) => e.explainImg).length + (course.book?.sections ?? []).flatMap((s) => s.blocks).filter((b) => b.t === "fig").length;
console.log(`${course.title}: ${course.chapters.length} chapters (${course.chapters.filter((c) => c.lesson?.length).length} with a lesson), ${course.exercises.length} exercises, ${course.book ? "a book to read" : "no book"}, ${pictures} pictures left`);
const blocks = course.chapters.flatMap((c) => c.lesson ?? []);
console.log(`  lessons: ${blocks.filter((b) => b.t === "p").reduce((n, b) => n + b.text.split(/\s+/).length, 0)} words, ${blocks.filter((b) => b.t === "board").length} live diagrams, ${course.exercises.filter((e) => e.intro).length} exercises with a line above the board, ${course.exercises.filter((e) => e.hint).length} with a hint`);
if (flag === "--dry") process.exit(0);
writeFileSync(file, JSON.stringify(course));
for (const d of drop) {
  const dir = path.join(root, "data", "courses", book, d);
  if (existsSync(dir) && pictures === 0) {
    rmSync(dir, { recursive: true, force: true });
    console.log(`Removed ${path.relative(root, dir)}: nothing shows its pictures any more.`);
  }
}

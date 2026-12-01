// One command to turn a book you own into a course (PLAN-4 phase 35, My courses).
//
//   npm run course:import -- <book> "<path to your PDF>"
//   npm run course:import -- list
//
// It unpacks the PDF's page images and text with Poppler, reads the diagrams,
// matches them to the solutions, has the engine check every answer, and
// writes data/courses/<book>.json. Unpacked files are kept in
// data/courses/.work/<book> so a second run is quick; delete that folder
// whenever you like. Nothing leaves this computer.
//
// Each book needs a short profile: where its diagrams are and how its
// solutions are printed. Adding a book means writing one of those (see the
// two below), not a new program.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync } from "node:fs";
import os from "node:os";
import path from "node:path";

const here = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"));
const root = path.resolve(here, "..", "..");

/** The steps for each book, after its images and text are unpacked. `w` is the work folder. */
const BOOKS = {
  "first-chess-workbook": {
    title: "Everyone's First Chess Workbook (Giannatos)",
    // A book with real text: Poppler's layout export gives the text and figures in reading order.
    unpack: "layout",
    steps: (w) => [["node", [path.join(here, "first-chess-workbook.mjs"), path.join(w, "xml"), path.join(root, "data", "courses", "first-chess-workbook", "fig"), path.join(w, "raw.json")]]],
  },
  "polgar-5334": {
    title: "Chess: 5334 Problems, Combinations and Games (Polgar)",
    // A typeset book whose diagrams are text: only the layout is needed, plus the few page ranges shown as printed.
    unpack: "layout",
    noImages: true,
    render: [
      [3, 15],
      [764, 820],
      [971, 1184],
    ],
    steps: (w) => [["node", [path.join(here, "polgar-5334.mjs"), path.join(w, "xml"), path.join(w, "pages"), path.join(root, "data", "courses", "polgar-5334", "fig"), path.join(w, "raw.json")]]],
  },
  "kasparov-masterclass": {
    title: "Garry Kasparov Teaches Chess (MasterClass): give the folder that holds the videos and Guidebook.pdf",
    unpack: "layout",
    // The PDF is the guidebook inside the course's folder; the videos are played from that folder.
    pdfIn: "Guidebook.pdf",
    depth: 16,
    steps: (w, source) => [
      // The guidebook as plain text too: it has whole the sentences that the layout reading splits around italics.
      [poppler("pdftotext"), ["-raw", path.join(source, "Guidebook.pdf"), path.join(w, "guidebook-raw.txt")]],
      ["node", [path.join(here, "kasparov-masterclass.mjs"), path.join(w, "xml"), source, path.join(root, "data", "courses", "kasparov-masterclass", "fig"), path.join(w, "raw.json")]],
    ],
  },
  "1001-chess-exercises": {
    title: "1001 Chess Exercises for Beginners (Masetti and Messa)",
    // A scanned book: the page images, and whatever text the scan carries.
    unpack: "scan",
    steps: (w) => [
      ["node", [path.join(here, "scan-pages.mjs"), path.join(w, "img"), path.join(w, "boards.json")]],
      ["node", [path.join(here, "read-1001.mjs"), path.join(w, "img"), path.join(w, "boards.json"), path.join(w, "read.json")]],
      ["node", [path.join(here, "1001-exercises.mjs"), path.join(w, "read.json"), path.join(w, "book.txt"), path.join(w, "xml"), path.join(w, "pages"), path.join(root, "data", "courses", "1001-chess-exercises", "fig"), path.join(w, "raw.json")]],
    ],
  },
};

/** Poppler's programs: on the PATH, or where winget puts them. */
function poppler(name) {
  const exe = process.platform === "win32" ? `${name}.exe` : name;
  if (spawnSync(exe, ["-v"], { stdio: "ignore" }).status !== null && !spawnSync(exe, ["-v"], { stdio: "ignore" }).error) return exe;
  const packages = path.join(os.homedir(), "AppData", "Local", "Microsoft", "WinGet", "Packages");
  if (existsSync(packages)) {
    for (const pkg of readdirSync(packages).filter((d) => d.toLowerCase().includes("poppler"))) {
      for (const version of readdirSync(path.join(packages, pkg))) {
        const candidate = path.join(packages, pkg, version, "Library", "bin", exe);
        if (existsSync(candidate)) return candidate;
      }
    }
  }
  throw new Error(`Couldn't find ${name}. Install Poppler (winget install oschwartz10612.Poppler) and try again.`);
}

function run(label, cmd, args) {
  const started = Date.now();
  process.stdout.write(`${label}\n`);
  // npx is a script on Windows and needs a shell; its arguments are quoted here because paths can hold spaces.
  const r = cmd === "npx" ? spawnSync([cmd, ...args.map((x) => `"${x}"`)].join(" "), { stdio: "inherit", cwd: root, shell: true }) : spawnSync(cmd, args, { stdio: "inherit", cwd: root });
  if (r.status !== 0) throw new Error(`${label} failed.`);
  process.stdout.write(`  done in ${Math.round((Date.now() - started) / 1000)} s\n`);
}

const [, , book, given] = process.argv;
if (!book || book === "list") {
  console.log("Books this can import:");
  for (const [id, b] of Object.entries(BOOKS)) console.log(`  ${id}  ${b.title}`);
  process.exit(0);
}
const profile = BOOKS[book];
if (!profile) {
  console.error(`No profile for "${book}". Run with "list" to see the books it knows.`);
  process.exit(1);
}
const work = path.join(root, "data", "courses", ".work", book);
// A course can be a folder (videos and a guidebook) rather than one PDF.
const pdf = given && profile.pdfIn ? path.join(given, profile.pdfIn) : given;
const layout = profile.unpack === "layout";
mkdirSync(path.join(work, layout ? "xml" : "img"), { recursive: true });
try {
  const unpacked = layout ? existsSync(path.join(work, "xml", "book.xml")) : readdirSync(path.join(work, "img")).length > 0 && existsSync(path.join(work, "book.txt"));
  if (!unpacked) {
    if (!pdf || !existsSync(pdf)) throw new Error("Give the path to your PDF of the book.");
    if (layout) {
      run("Unpacking the text and figures", poppler("pdftohtml"), ["-xml", ...(profile.noImages ? ["-i"] : []), pdf, path.join(work, "xml", "book")]);
      // Pages the course shows as the book prints them.
      if (profile.render) mkdirSync(path.join(work, "pages"), { recursive: true });
      for (const [from, to] of profile.render ?? []) run(`Rendering pages ${from} to ${to}`, poppler("pdftoppm"), ["-r", "110", "-png", "-f", String(from), "-l", String(to), pdf, path.join(work, "pages", "p")]);
    }
    else {
      run("Unpacking the page images", poppler("pdfimages"), ["-png", "-p", pdf, path.join(work, "img", "i")]);
      run("Unpacking the text", poppler("pdftotext"), ["-layout", pdf, path.join(work, "book.txt")]);
      // A scan's own words are shown as the book printed them: the pages as images, and where the text sits on them.
      mkdirSync(path.join(work, "xml"), { recursive: true });
      mkdirSync(path.join(work, "pages"), { recursive: true });
      run("Unpacking the layout", poppler("pdftohtml"), ["-xml", pdf, path.join(work, "xml", "book")]);
      run("Rendering the pages", poppler("pdftoppm"), ["-r", "130", "-png", pdf, path.join(work, "pages", "p")]);
    }
  } else console.log("Using the pages unpacked earlier.");
  if (profile.pdfIn && !given) throw new Error("Give the folder that holds the course.");
  for (const [cmd, args] of profile.steps(work, given)) run(`Reading: ${path.basename(args[0])}`, cmd, args);
  run("Checking every answer with the engine", "npx", ["tsx", path.join(here, "check.mts"), path.join(work, "raw.json"), path.join(root, "data", "courses", `${book}.json`), String(profile.depth ?? 14)]);
  // Last, the course takes the app's own shape: lessons in typed text with live boards, no page pictures (PLAN-5).
  run("Making it a course of the app's own", "node", [path.join(here, "native.mjs"), book]);
  console.log(`\nThe course is in data/courses/${book}.json and appears under Learn, My courses.`);
} catch (e) {
  console.error(e.message);
  process.exit(1);
}

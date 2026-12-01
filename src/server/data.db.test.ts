import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

/**
 * Tests that need a real database run against a temporary file, never your
 * own data. The server modules read DATABASE_URL when first imported, so they
 * are imported inside the tests, after it is set.
 */
const dir = mkdtempSync(path.join(os.tmpdir(), "outpost-test-"));
// Set before any server module loads: the reference-database engine must never touch your real data/refdb.
process.env.OUTPOST_REFDB_DIR = path.join(dir, "refdb");
const url = `file:${path.join(dir, "test.db").replace(/\\/g, "/")}`;

beforeAll(async () => {
  process.env.DATABASE_URL = url;
  const client = createClient({ url });
  await migrate(drizzle(client), { migrationsFolder: "./drizzle" });
  client.close();
});

afterAll(() => {
  try {
    rmSync(dir, { recursive: true, force: true });
  } catch {
    // Windows keeps the file locked until the process ends; the temp folder is cleaned up later.
  }
});

describe("opening review cards", () => {
  it("keeps what you've learnt when a studied opening joins your repertoire", async () => {
    const { recordCompletion } = await import("./lessons");
    const { addOpeningToRepertoire } = await import("./repertoire");
    const { answerCard, deckCounts, drillSession } = await import("./training");
    const { db } = await import("@/db/client");
    const { srsCards } = await import("@/db/schema");

    await recordCompletion("italian-game", "giuoco-piano", 0);
    const first = await drillSession("opening");
    expect(first.length).toBeGreaterThan(0);
    for (const c of first) await answerCard(c.id, { correct: true, usedHint: false, shown: false, tookMs: 4000 });

    await addOpeningToRepertoire("italian-game", "white");
    await drillSession("opening"); // syncs cards with the repertoire

    const after = new Map((await db.select().from(srsCards)).map((c) => [c.id, c]));
    for (const c of first) {
      const now = after.get(c.id)!;
      expect(now.source).toBe("repertoire");
      expect(now.introducedAt, `${c.san} was reset to new`).not.toBeNull();
      expect(Number(now.state.reps)).toBeGreaterThan(0);
    }
    // And the cards you've already met today still count against the day's allowance of new ones.
    const { NEW_PER_DAY } = await import("@/lib/training/srs");
    expect((await deckCounts("opening")).newAvailable).toBeLessThanOrEqual(NEW_PER_DAY - first.length);
  });

  it("starts a card again when the repertoire move changes", async () => {
    const { setRepMove } = await import("./repertoire");
    const { drillSession } = await import("./training");
    const { db } = await import("@/db/client");
    const { srsCards } = await import("@/db/schema");
    const { START_FEN, positionKey } = await import("@/lib/chess/position");

    await setRepMove("white", START_FEN, "d2d4", "manual");
    await drillSession("opening");
    const card = (await db.select().from(srsCards)).find((c) => c.side === "white" && c.positionKey === positionKey(START_FEN))!;
    expect(card.san).toBe("d4");
    expect(card.introducedAt).toBeNull();
  });

  it("counts hidden cards and brings them back", async () => {
    const { deckCounts, suspendCard, unsuspendCard, unsuspendDeck } = await import("./training");
    const { db } = await import("@/db/client");
    const { srsCards } = await import("@/db/schema");
    const [a, b] = await db.select().from(srsCards);

    await suspendCard(a.id);
    await suspendCard(b.id);
    expect((await deckCounts("opening")).hidden).toBe(2);
    await unsuspendCard(a.id);
    expect((await deckCounts("opening")).hidden).toBe(1);
    expect(await unsuspendDeck("opening")).toBe(1);
    expect((await deckCounts("opening")).hidden).toBe(0);
  });
});

describe("repertoire sets, import and lines", () => {
  it("imports every variation, keeps your own choices, and keeps experimental sets apart", async () => {
    const r = await import("./repertoire");
    const { lineSession } = await import("./training");
    const pgn = `[Event "Sicilian"]

1. e4 c5 2. Nf3 (2. Nc3 Nc6) 2... d6 3. d4 cxd4 *`;
    expect(await r.importPgn("black", pgn)).toEqual({ added: 4, kept: 0, games: 1 });
    // A different answer to 2. Nc3 is kept as yours unless you ask to overwrite.
    expect(await r.importPgn("black", "1. e4 c5 2. Nc3 e6 *")).toMatchObject({ added: 0, kept: 1 });
    expect(await r.importPgn("black", "1. e4 c5 2. Nc3 e6 *", "main", true)).toMatchObject({ added: 1, kept: 0 });

    // An experimental set doesn't touch the main repertoire.
    await r.importPgn("black", "1. e4 c6 2. d4 d5 *", "Caro-Kann");
    expect((await r.getRepertoire("black")).size).toBe(4);
    expect((await r.getRepertoire("black", "Caro-Kann")).size).toBe(2);
    expect((await r.listSets("black")).map((s) => [s.set, s.moves])).toEqual([
      ["main", 4],
      ["Caro-Kann", 2],
    ]);

    // The tree, in order from the start, with lines and notes.
    const { START_FEN } = await import("@/lib/chess/position");
    const tree = await r.repertoireTree("black");
    expect(tree.map((t) => t.san).sort()).toEqual(["c5", "cxd4", "d6", "e6"]);
    expect(tree[0].san).toBe("c5");
    const d6 = tree.find((t) => t.san === "d6")!;
    expect(d6.line).toEqual(["e4", "c5", "Nf3"]);
    expect(d6.path).toEqual(["e2e4", "c7c5", "g1f3"]);
    await r.setRepNote("black", d6.fen, "  Najdorf next  ");
    expect((await r.repertoireTree("black")).find((t) => t.san === "d6")?.note).toBe("Najdorf next");
    expect(tree.every((t) => t.status === "untrained")).toBe(true);

    // Drilling one line: the cards for 2...d6 and what follows it, not the 2. Nc3 branch.
    const cards = await lineSession("black", [...d6.path, d6.uci]);
    expect(cards.map((c) => c.san).sort()).toEqual(["cxd4", "d6"]);

    // Copying a set to main adds what's new and keeps your existing choices (1...c5 stays).
    expect(await r.copySetToMain("black", "Caro-Kann")).toEqual({ added: 1, kept: 1 });
    expect((await r.getRepertoire("black")).size).toBe(5);
    await r.deleteSet("black", "Caro-Kann");
    expect((await r.listSets("black")).map((s) => s.set)).toEqual(["main"]);
    await expect(r.deleteSet("black", "main")).rejects.toThrow();
    expect(START_FEN).toBeTruthy();
  });
});

describe("Polyglot opening books", () => {
  it("reads a book by binary search, skips the header, and builds repertoire lines", async () => {
    const books = await import("./books");
    const { polyglotKey } = await import("@/lib/chess/polyglot");
    const { START_FEN, replaySan } = await import("@/lib/chess/position");
    const fenAfter = (s: string[]) => (s.length ? replaySan(START_FEN, s).at(-1)!.fen : START_FEN);
    const sq = (s: string) => (Number(s[1]) - 1) * 8 + (s.charCodeAt(0) - 97);
    const entry = (key: bigint, from: string, to: string, weight: number) => {
      const b = Buffer.alloc(16);
      b.writeBigUInt64BE(key, 0);
      b.writeUInt16BE((sq(from) << 6) | sq(to), 8);
      b.writeUInt16BE(weight, 10);
      return b;
    };
    const header = Buffer.alloc(16);
    header.write("@PG@\n1.0", 8, "latin1");
    const rows = [
      entry(polyglotKey(fenAfter([])), "e2", "e4", 3),
      entry(polyglotKey(fenAfter([])), "d2", "d4", 1),
      entry(polyglotKey(fenAfter(["e4"])), "e7", "e5", 2),
      entry(polyglotKey(fenAfter(["e4"])), "c7", "c5", 2),
      entry(polyglotKey(fenAfter(["e4", "e5"])), "g1", "f3", 5),
      entry(polyglotKey(fenAfter(["e4", "c5"])), "b1", "c3", 1),
      entry(polyglotKey(fenAfter(["e4", "c5"])), "g1", "f3", 4),
    ].sort((a, b) => (a.readBigUInt64BE(0) < b.readBigUInt64BE(0) ? -1 : 1));
    const file = path.join(dir, "test-book.bin");
    writeFileSync(file, Buffer.concat([header, ...rows]));

    expect(books.checkBookPath(file)).toBeNull();
    writeFileSync(path.join(dir, "odd.bin"), Buffer.alloc(10));
    expect(books.checkBookPath(path.join(dir, "odd.bin"))).toMatch(/isn't a Polyglot/);
    expect(books.checkBookPath("book.bin")).toMatch(/full path/);
    expect(books.bookInfo(file).entries).toBe(7);
    expect(books.bookMovesAt(file, START_FEN).map((m) => [m.san, m.share])).toEqual([
      ["e4", 0.75],
      ["d4", 0.25],
    ]);
    expect(books.bookMovesAt(file, fenAfter(["d4"]))).toEqual([]);
    // White repertoire: 1.e4, then the book's top answer to each reply.
    const lines = books.bookRepertoire(file, "white", { plies: 6, minShare: 0.1 });
    expect(lines.map((l) => l.uci).sort()).toEqual(["e2e4", "g1f3", "g1f3"]);

    // Settings: add, use for practice, remove.
    const added = await books.addBook("", file);
    expect(added.name).toBe("test-book");
    expect((await books.getBookSettings()).practice).toBe(added.id);
    await expect(books.addBook("again", file)).rejects.toThrow(/already/);
    await books.removeBook(added.id);
    expect(await books.getBookSettings()).toEqual({ books: [], practice: null });
  });

  const REAL = process.env.OUTPOST_TEST_BOOK ?? "";
  it.skipIf(!REAL || !existsSync(REAL))("reads a real 10-million-entry book quickly", async () => {
    const books = await import("./books");
    const { START_FEN } = await import("@/lib/chess/position");
    const t = performance.now();
    const moves = books.bookMovesAt(REAL, START_FEN);
    expect(moves.length).toBeGreaterThan(0);
    expect(performance.now() - t).toBeLessThan(500);
    expect(books.bookInfo(REAL).entries).toBeGreaterThan(1_000_000);
  });
});

describe("opponent file", () => {
  it("checks their lines against your repertoire and writes a plan", async () => {
    const { withYourAngle } = await import("./opponent");
    const r = await import("./repertoire");
    const { START_FEN } = await import("@/lib/chess/position");
    // Your White: 1.e4, and 2.Nf3 against 1...c5 (nothing after 1...e6). Black: the Sicilian from the earlier test.
    await r.setRepMove("white", START_FEN, "e2e4", "manual", "main");
    await r.importPgn("white", "1. e4 c5 2. Nf3 *");
    const report = {
      name: "Rival",
      site: "lichess" as const,
      games: 30,
      recent: [],
      asWhite: { firstMoves: [{ uci: "e2e4", san: "e4", games: 20, score: 55 }], lines: [{ sans: ["e4", "c5", "Nf3", "d6", "d4", "cxd4"], fen: "x", games: 6, theirScore: 60 }] },
      asBlack: {
        vsE4: [
          { uci: "e7e6", san: "e6", games: 9, score: 40 },
          { uci: "c7c5", san: "c5", games: 3, score: 50 },
        ],
        vsD4: [],
        lines: [
          { sans: ["e4", "e6", "d4", "d5"], fen: "a", games: 5, theirScore: 40 },
          { sans: ["e4", "c5", "Nf3", "d6"], fen: "b", games: 3, theirScore: 50 },
          { sans: ["d4", "d5"], fen: "c", games: 2, theirScore: 50 },
        ],
      },
      weakSpots: [{ name: "Italian Game", as: "black" as const, games: 4, theirScore: 25, fen: "f" }],
    };
    const f = await withYourAngle(report);
    const white = f.meetings.filter((m) => m.you === "white");
    expect(white.map((m) => [m.status, m.at, m.yours])).toEqual([
      ["gap", 2, null], // nothing prepared after 1...e6
      ["covered", null, null],
      ["deviate", 0, "e4"], // you play 1.e4, not 1.d4
    ]);
    expect(f.meetings.find((m) => m.you === "black")?.status).toBe("covered");
    expect(f.plan[0].text).toMatch(/You open 1\.e4; they answer 1…e6 in 75% .*no reply prepared/);
    expect(f.plan[1].text).toMatch(/they play 1\.e4 .* Your answer is 1…c5/);
    expect(f.plan.some((p) => p.text.includes("They score only 25% in the Italian Game"))).toBe(true);
  });
});

describe("saved analysis and your databases", () => {
  it("keeps every annotation, moves games between databases, and exports with or without notes", async () => {
    const { annotate, treeFromPgn, ROOT } = await import("@/lib/chess/tree");
    const u = await import("./userdb");
    const t0 = treeFromPgn(`[White "Tal, Mikhail"]
[Black "Smyslov, Vasily"]
[Result "1-0"]

1. e4 c6 2. d4 d5 1-0`);
    if ("error" in t0) throw new Error(t0.error);
    const e4 = t0.nodes[ROOT].children[0];
    const tree = annotate(t0, e4, { comment: "Tal's move", shapes: [{ from: "e2", to: "e4", color: "green" }], critical: true });

    // Analysis saved against a game, read back intact, then deleted.
    await u.saveAnalysis("ref:1-42", tree);
    expect((await u.getAnalysis("ref:1-42"))?.nodes[e4]).toMatchObject({ comment: "Tal's move", critical: true, shapes: [{ from: "e2", to: "e4", color: "green" }] });
    await u.deleteAnalysis("ref:1-42");
    expect(await u.getAnalysis("ref:1-42")).toBeNull();
    expect(u.validKey("ref:1-42") && u.validKey("g:lichess-abc123") && !u.validKey("../x")).toBe(true);

    // Your databases.
    const a = await u.createUserDb("Model games");
    const b = await u.createUserDb("Caro-Kann");
    const id = await u.saveUserGame(a.id, tree, "ref:1-42");
    expect((await u.listUserGames(a.id))[0]).toMatchObject({ white: "Tal, Mikhail", black: "Smyslov, Vasily", result: "1-0", plies: 4, annotated: true });
    await u.updateHeaders(id, { Event: "Moscow", Date: "1959.??.??" });
    expect((await u.getUserGame(id))?.tree.headers).toMatchObject({ Event: "Moscow", White: "Tal, Mikhail" });
    await u.moveUserGames([id], b.id, false);
    expect((await u.listUserGames(a.id)).length).toBe(0);
    expect((await u.listUserGames(b.id)).length).toBe(1);
    await u.moveUserGames([id], a.id, true);
    expect((await u.listUserDbs()).map((d) => [d.name, d.games])).toEqual([
      ["Caro-Kann", 1],
      ["Model games", 1],
    ]);
    const withNotes = await u.exportPgn({ dbId: b.id, annotations: true });
    expect(withNotes).toContain("{Tal's move [%cal Ge2e4] [%critical]}");
    const plain = await u.exportPgn({ dbId: b.id, annotations: false });
    expect(plain).toContain("1. e4 c6 2. d4 d5 1-0");
    expect(plain).not.toContain("Tal's move");
    await u.deleteUserDb(a.id);
    expect((await u.listUserDbs()).map((d) => d.name)).toEqual(["Caro-Kann"]);
  });
});

describe("games that feed themselves", () => {
  const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
  const analysed = async (sourceId: string, moves: string[], playedAt: Date) => {
    const { saveGames, gameId } = await import("./games");
    const { db } = await import("@/db/client");
    const { games } = await import("@/db/schema");
    const { eq } = await import("drizzle-orm");
    const g = {
      source: "lichess" as const,
      sourceId,
      sourceUrl: null,
      white: "player1",
      black: "rival",
      whiteRating: 700,
      blackRating: 710,
      result: "1-0",
      playerColor: "white" as const,
      timeControl: "blitz 5+0",
      openingName: "King's Pawn Game",
      eco: "C20",
      bookPlies: null,
      termination: "Resignation",
      pgn: `[Site "x/${sourceId}"]\n\n${moves.join(" ")} 1-0`,
      startFen: START,
      moves,
      playedAt,
    };
    await saveGames([g]);
    const id = gameId(g);
    const positions = Array.from({ length: moves.length + 1 }, () => ({ cp: 20, mate: null, whiteWin: 52, depth: 16, pv: [] }));
    await db.update(games).set({ analysisStatus: "done", analysis: { version: 1, depth: 16, engine: "test", positions }, analysedAt: new Date() }).where(eq(games.id, id));
    return id;
  };

  it("puts your missed opening move back in review, offers to prepare against theirs, and lists unseen games", async () => {
    const { setRepMove } = await import("./repertoire");
    const { drillSession } = await import("./training");
    const { followUpGame, followUpPending, gameInbox, markViewed, recentlyFed } = await import("./follow-up");
    const { db } = await import("@/db/client");
    const { srsCards } = await import("@/db/schema");
    const { playUci, positionKey } = await import("@/lib/chess/position");
    const { and, eq } = await import("drizzle-orm");

    await setRepMove("white", START, "e2e4", "manual");
    const afterE5 = playUci(playUci(START, "e2e4")!, "e7e5")!;
    await setRepMove("white", afterE5, "g1f3", "manual");
    await drillSession("opening");
    const later = new Date(Date.now() + 30 * 86_400_000);
    const cardAt = and(eq(srsCards.deck, "opening"), eq(srsCards.side, "white"), eq(srsCards.positionKey, positionKey(afterE5)));
    await db.update(srsCards).set({ due: later }).where(cardAt);

    // You left your lines: 2.d4 instead of 2.Nf3.
    const mine = await analysed("feedA0001", ["e2e4", "e7e5", "d2d4", "e5d4"], new Date(Date.now() - 3_600_000));
    const f = await followUpGame(mine);
    expect(f?.leftBook).toMatchObject({ who: "you", played: "d4", expected: "Nf3" });
    expect(f?.openingCardDue).toBe(true);
    const [card] = await db.select().from(srsCards).where(cardAt);
    expect(card.due.getTime()).toBeLessThanOrEqual(Date.now());
    // Only once per game.
    await db.update(srsCards).set({ due: later }).where(cardAt);
    await followUpGame(mine);
    expect((await db.select().from(srsCards).where(cardAt))[0].due.getTime()).toBe(later.getTime());

    // They left your lines with 1...a6, newer, and the catch-up follows it up.
    const theirs = await analysed("feedB0001", ["e2e4", "a7a6", "d2d4"], new Date());
    expect(await followUpPending()).toBe(1);

    const inbox = await gameInbox();
    expect(inbox.total).toBe(2);
    expect(inbox.games.map((g) => g.id)).toEqual([theirs, mine]);
    expect(inbox.games[0]).toMatchObject({ title: "Beat rival", analysed: true });
    expect(inbox.games[0].line).not.toMatch(/\[\[/);
    expect(inbox.games[0].fed.prepare).toMatchObject({ played: "a6", side: "white" });
    expect(inbox.games[1].fed.openingCardDue).toBe(true);
    expect((await recentlyFed()).openingCards).toBe(1);

    expect(await markViewed([mine])).toBe(1);
    expect((await gameInbox()).games.map((g) => g.id)).toEqual([theirs]);
    await markViewed();
    expect((await gameInbox()).total).toBe(0);
  });

  it("checks the moves you learnt in lessons too, where your repertoire has nothing", async () => {
    const { recordCompletion } = await import("./lessons");
    const { removeRepMove } = await import("./repertoire");
    const { drillSession } = await import("./training");
    const { followUpGame } = await import("./follow-up");
    const { saveGames, gameId } = await import("./games");
    const { db } = await import("@/db/client");
    const { games } = await import("@/db/schema");
    const { playUci } = await import("@/lib/chess/position");
    const { eq } = await import("drizzle-orm");

    // No repertoire answer to 1.e4 as Black, but the Caro-Kann lesson is done.
    await removeRepMove("black", playUci(START, "e2e4")!);
    await recordCompletion("caro-kann", "classical", 0);
    await drillSession("opening");

    const moves = ["e2e4", "c7c6", "d2d4", "e7e5", "d4e5"];
    const g = {
      source: "chesscom" as const,
      sourceId: "lessonDev1",
      sourceUrl: null,
      white: "rival",
      black: "player1",
      whiteRating: 700,
      blackRating: 700,
      result: "1-0",
      playerColor: "black" as const,
      timeControl: null,
      openingName: "Caro-Kann Defense",
      eco: "B12",
      bookPlies: null,
      termination: null,
      pgn: "1. e4 c6 2. d4 e5 3. dxe5 1-0",
      startFen: START,
      moves,
      playedAt: new Date(),
    };
    await saveGames([g]);
    const positions = Array.from({ length: moves.length + 1 }, () => ({ cp: 20, mate: null, whiteWin: 52, depth: 16, pv: [] }));
    await db.update(games).set({ analysisStatus: "done", analysis: { version: 1, depth: 16, engine: "test", positions } }).where(eq(games.id, gameId(g)));
    const f = await followUpGame(gameId(g));
    expect(f?.leftBook).toMatchObject({ who: "you", played: "e5", expected: "d5" });
    expect(f?.openingCardDue).toBe(true);
  });

  it("turns your opponents' blunders into punish cards, and counts the ones you took", async () => {
    const { syncPunishCards, punishStats, drillSession } = await import("./training");
    const { saveGames, gameId } = await import("./games");
    const { db } = await import("@/db/client");
    const { games, srsCards, commonMistakes } = await import("@/db/schema");
    const { eq } = await import("drizzle-orm");
    // 1.e4 e5 2.Nf3 Qh4?? 3.Nxh4: Black gives the queen away, and White takes it.
    const moves = ["e2e4", "e7e5", "g1f3", "d8h4", "f3h4", "g8f6"];
    const g = {
      source: "lichess" as const,
      sourceId: "punish001",
      sourceUrl: null,
      white: "player1",
      black: "rival",
      whiteRating: 700,
      blackRating: 700,
      result: "1-0",
      playerColor: "white" as const,
      timeControl: null,
      openingName: null,
      eco: null,
      bookPlies: 0,
      termination: null,
      pgn: "x",
      startFen: START,
      moves,
      playedAt: new Date(),
    };
    await saveGames([g]);
    // 2...Qh4 (ply 3) is a blunder: White's winning chances jump from 50 to 99, and the engine's line after it wins the
    // queen. White played 3.Nxh4 in the game, the engine's move: found.
    const ev = (whiteWin: number, pv: string[]) => ({ cp: 0, mate: null, whiteWin, depth: 18, pv });
    const positions = [
      ev(52, ["e2e4"]),
      ev(52, ["e7e5"]),
      ev(52, ["g1f3"]),
      ev(50, ["b8c6"]),
      ev(99, ["f3h4", "g8f6", "b1c3", "f8c5"]),
      ev(99, ["g8f6"]),
      ev(99, ["b1c3"]),
    ];
    await db.update(games).set({ analysisStatus: "done", analysis: { version: 1, depth: 18, engine: "test", positions } }).where(eq(games.id, gameId(g)));

    await syncPunishCards();
    const cards = await db.select().from(srsCards).where(eq(srsCards.deck, "punish"));
    const card = cards.find((c) => c.source === `punish:${gameId(g)}:3`)!;
    expect(card).toMatchObject({ side: "white", uci: "f3h4", san: "Nxh4" });
    expect(card.note).toMatchObject({ their: "Qh4", found: true, title: "Punish 2…Qh4" });
    expect(await punishStats()).toEqual({ total: 1, found: 1 });

    // A common mistake against the repertoire joins the deck, with its numbers and source in the explanation.
    await db.insert(commonMistakes).values({
      side: "white",
      positionKey: "k",
      fen: "r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 3 3",
      path: ["e2e4", "e7e5", "g1f3", "b8c6", "f1c4"],
      replyUci: "c6d4",
      replySan: "Nd4",
      share: 0.07,
      games: 70,
      source: "club",
      loss: 1.4,
      refutation: ["f3d4", "e5d4", "c2c3"],
      depth: 20,
      createdAt: new Date(),
    });
    const session = await drillSession("punish");
    const common = session.find((c) => c.note?.found === undefined && c.note?.their === "Nd4");
    expect(common?.note?.gameTitle).toBe("7% of club players in your databases play 3…Nd4");
    expect(common?.why?.explanation).toBe(
      "7% of club players in your databases play 3…Nd4 here. The engine rates it 1.4 pawns worse than the best reply. Nxd4 is the engine's answer.",
    );
    // Common mistakes don't count as chances from your games.
    expect(await punishStats()).toEqual({ total: 1, found: 1 });
  });

  it("asks before fetching, and only fetches when it's on and a while has passed", async () => {
    const { setAccounts } = await import("./games");
    const { setSyncEnabled, syncStatus, SYNC_EVERY_MS } = await import("./sync");
    const { plainStory } = await import("./follow-up");

    expect(await syncStatus()).toMatchObject({ enabled: null, due: false });
    await setSyncEnabled(true);
    expect((await syncStatus()).due).toBe(false); // no accounts yet
    await setAccounts({ lichess: "player1" });
    expect((await syncStatus()).due).toBe(true);
    await setSyncEnabled(false);
    expect((await syncStatus()).due).toBe(false);
    expect(SYNC_EVERY_MS).toBeGreaterThanOrEqual(5 * 60_000);

    expect(plainStory("A [[fork]] on move 9, then the [[backRank]].")).toBe("A fork on move 9, then the back rank.");
  });
});

describe("puzzles that come back (PLAN-3 phase 23)", () => {
  it("brings a missed puzzle back the next day, unrated, until it's solved twice in a row", async () => {
    const { db } = await import("@/db/client");
    const { puzzles, srsCards } = await import("@/db/schema");
    const { nextPuzzle, recordAttempt, reviewCounts, puzzleStats } = await import("./puzzles");
    const { eq } = await import("drizzle-orm");
    const rating = (await puzzleStats()).rating;
    await db.insert(puzzles).values({ id: "pz001", fen: "4k3/8/8/8/8/1q6/8/4K3 b - - 0 1", moves: "b3d1 e1d1", rating, popularity: 90, plays: 100, themes: " hangingPiece short ", openingTags: null });

    const first = await nextPuzzle();
    expect(first?.id).toBe("pz001");
    await recordAttempt("pz001", { solved: false, usedHint: false, tookMs: 5000 });
    const [card] = await db.select().from(srsCards).where(eq(srsCards.deck, "puzzle"));
    expect(card.source).toBe("puzzle:pz001");
    // Due within three days: tomorrow.
    expect(card.due.getTime() - Date.now()).toBeGreaterThan(20 * 3_600_000);
    expect(card.due.getTime() - Date.now()).toBeLessThan(3 * 86_400_000);
    expect(await reviewCounts()).toEqual({ due: 0, total: 1 });
    expect(await nextPuzzle()).toBeNull(); // nothing new, and the missed one isn't due yet

    // A day later it's back, and solving it leaves the rating alone.
    await db.update(srsCards).set({ due: new Date(Date.now() - 1000) }).where(eq(srsCards.id, card.id));
    const back = await nextPuzzle();
    expect(back).toMatchObject({ id: "pz001", review: { streak: 0 } });
    const before = (await puzzleStats()).rating;
    const r = await recordAttempt("pz001", { solved: true, usedHint: false, tookMs: 3000 });
    expect(r.after).toBe(before);
    const [again] = await db.select().from(srsCards).where(eq(srsCards.id, card.id));
    expect((again.state as { streak: number }).streak).toBe(1);

    // The second solve in a row retires it.
    await db.update(srsCards).set({ due: new Date(Date.now() - 1000) }).where(eq(srsCards.id, card.id));
    expect((await nextPuzzle())?.review?.streak).toBe(1);
    await recordAttempt("pz001", { solved: true, usedHint: false, tookMs: 3000 });
    expect(await reviewCounts()).toEqual({ due: 0, total: 0 });
  });

  it("finds puzzles like a mistake from one of your games", async () => {
    const { db } = await import("@/db/client");
    const { puzzles } = await import("@/db/schema");
    const { lookAlikes, puzzleStats } = await import("./puzzles");
    const { gameId } = await import("./games");
    const rating = (await puzzleStats()).rating;
    await db.insert(puzzles).values({ id: "pz003", fen: "4k3/8/8/8/8/1q6/8/4K3 b - - 0 1", moves: "b3d1 e1d1", rating, popularity: 90, plays: 100, themes: " hangingPiece ", openingTags: null });
    // 2...Qh4?? in the punish test's game: the queen left to be taken.
    const id = gameId({ source: "lichess", sourceId: "punish001" } as Parameters<typeof gameId>[0]);
    const r = await lookAlikes(`game:${id}:3`);
    expect(r).toMatchObject({ theme: "hangingPiece", shape: "winning a loose queen" });
    expect(r!.puzzles.map((p) => p.id)).toContain("pz003");
    expect(await lookAlikes("game:nothing-here:3")).toBeNull();
  });

  it("keeps the best streak and timed scores, and runs don't move the rating", async () => {
    const { db } = await import("@/db/client");
    const { puzzles } = await import("@/db/schema");
    const { getBests, recordRun, recordAttempt, puzzleStats, reviewCounts } = await import("./puzzles");
    expect(await getBests()).toEqual({ streak: 0, timed: { "3": 0, "5": 0 } });
    expect(await recordRun("streak", 7)).toMatchObject({ record: true, bests: { streak: 7 } });
    expect((await recordRun("streak", 5)).record).toBe(false);
    expect(await recordRun("timed3", 12)).toMatchObject({ record: true, bests: { streak: 7, timed: { "3": 12, "5": 0 } } });

    await db.insert(puzzles).values({ id: "pz002", fen: "4k3/8/8/8/8/2n5/8/4K3 b - - 0 1", moves: "c3d1 e1d1", rating: 900, popularity: 90, plays: 100, themes: " hangingPiece ", openingTags: null });
    const before = (await puzzleStats()).rating;
    const r = await recordAttempt("pz002", { solved: false, usedHint: false, tookMs: 2000 }, { rated: false });
    expect([r.before, r.after]).toEqual([before, before]);
    // A miss in a run doesn't fill the review deck.
    expect((await reviewCounts()).total).toBe(0);

    // A solve after a hint is logged but not rated; a clean solve of the same puzzle is.
    const hinted = await recordAttempt("pz002", { solved: true, usedHint: true, tookMs: 2000 });
    expect([hinted.before, hinted.after]).toEqual([before, before]);
    expect((await puzzleStats()).rating).toBe(before);
    const clean = await recordAttempt("pz002", { solved: true, usedHint: false, tookMs: 2000 });
    expect(clean.after).toBeGreaterThan(before);
  });

  it("picks from the index once the import has built it: any puzzle, a theme, an opening or one variation of it", async () => {
    const { db } = await import("@/db/client");
    const { puzzleIndex, puzzleKeys, puzzles } = await import("@/db/schema");
    const { endlessPuzzle, forgetPuzzleKeys, lessonPuzzles, nextPuzzle, puzzleOpening, puzzleOpeningTree, puzzleStats, puzzlesOfTheme, recordAttempt, themeCounts } = await import("./puzzles");
    const rating = (await puzzleStats()).rating;
    const fen = "4k3/8/8/8/8/1q6/8/4K3 b - - 0 1";
    // Forty forks around your rating, half of them from the Italian Game, a quarter from the Giuoco Piano; one pin far away.
    const rows = Array.from({ length: 40 }, (_, i) => ({
      id: `ix${String(i).padStart(3, "0")}`,
      fen,
      moves: "b3d1 e1d1",
      rating: rating - 100 + i * 5,
      rd: 80,
      popularity: 90,
      plays: 500 + i,
      themes: " fork short ",
      openingTags: i % 2 ? null : i % 4 ? "Italian_Game" : "Italian_Game Italian_Game_Giuoco_Piano",
    }));
    rows.push({ id: "ixpin", fen, moves: "b3d1 e1d1", rating: rating + 1500, rd: 80, popularity: 90, plays: 10, themes: " pin ", openingTags: null });
    await db.insert(puzzles).values(rows);
    const keyIds: Record<string, number> = { fork: 1, short: 2, pin: 3, "o:Italian_Game": 4, "v:Italian_Game Italian_Game_Giuoco_Piano": 5 };
    const under = (key: string) => rows.filter((r) => (key.startsWith("o:") ? !!r.openingTags : key.startsWith("v:") ? !!r.openingTags?.includes(" ") : r.themes.includes(` ${key} `)));
    await db.insert(puzzleKeys).values([
      { id: 0, key: "*", puzzles: 6_000_000, lesson: null },
      ...Object.entries(keyIds).map(([key, id]) => ({ id, key, puzzles: key === "fork" ? 40 : under(key).length, lesson: key === "fork" ? ["ix005", "ix001"] : null })),
    ]);
    await db.insert(puzzleIndex).values(Object.entries(keyIds).flatMap(([key, id]) => under(key).map((r) => ({ key: id, rating: r.rating, puzzleId: r.id }))));
    forgetPuzzleKeys();

    // The totals come from what the import wrote down, not from counting rows.
    expect((await puzzleStats()).available).toBe(6_000_000);
    expect((await themeCounts()).fork).toBe(40);
    // A theme, an opening family and a variation each give only their own puzzles.
    for (let i = 0; i < 12; i++) {
      expect((await nextPuzzle("fork"))!.themes).toContain("fork");
      expect(under("o:Italian_Game").map((r) => r.id)).toContain((await nextPuzzle(undefined, "Italian_Game"))!.id);
      expect(under("v:Italian_Game Italian_Game_Giuoco_Piano").map((r) => r.id)).toContain((await nextPuzzle(undefined, "Italian_Game_Giuoco_Piano"))!.id);
    }
    // A theme whose only puzzle is far from your rating has nothing near enough to give.
    expect(await nextPuzzle("pin")).toBeNull();
    expect(await puzzleOpening("Italian_Game_Giuoco_Piano")).toMatchObject({ label: "Italian Game, Giuoco Piano", puzzles: 10 });
    expect(await puzzleOpening("Nothing_Like_It")).toBeNull();
    // The Openings page: a family lists its variations only when they have enough puzzles to practise (thirty).
    expect(await puzzleOpeningTree()).toEqual([]);
    // A lesson's examples are the ones the import chose, easiest first.
    expect((await lessonPuzzles("fork")).map((p) => p.id)).toEqual(["ix001", "ix005"]);
    expect((await puzzlesOfTheme("fork", 6, [0, 4000])).length).toBe(6);

    // Endless: any puzzle near your rating, never one you have tried, until none is left.
    const got = new Set<string>();
    for (let i = 0; i < 40; i++) {
      const p = await endlessPuzzle();
      if (!p) break;
      expect(got.has(p.id)).toBe(false);
      expect(Math.abs(p.rating - p.yourRating)).toBeLessThanOrEqual(500);
      got.add(p.id);
      await recordAttempt(p.id, { solved: true, usedHint: false, tookMs: 1000 }, { rated: false });
    }
    expect(got.size).toBeGreaterThan(20);

    // Leave the database as the other tests expect it: no index, so they search the rows themselves.
    await db.delete(puzzleIndex);
    await db.delete(puzzleKeys);
    forgetPuzzleKeys();
  });
});

describe("endgame course (PLAN-3 phase 24)", () => {
  it("saves progress under its own name, and a finished exercise becomes a key position to remember", async () => {
    const { recordCompletion } = await import("./lessons");
    const { drillSession } = await import("./training");
    const { courseProgress } = await import("./endgame-course");
    await expect(recordCompletion("endgames", "not-an-exercise", 0)).rejects.toThrow();
    await recordCompletion("endgames", "philidor", 0);
    expect([...(await courseProgress())]).toContain("philidor");
    const cards = await drillSession("concept");
    const c = cards.find((x) => x.note?.gameTitle?.includes("Philidor"))!;
    expect(c).toMatchObject({ uci: "draw", san: "Draw", side: "black" });
    expect(c.note?.title).toBe("Black to move: win or draw?");
    expect(c.note?.choices?.map((x) => x.key)).toEqual(["win", "draw"]);
  });
});

describe("games you must know", () => {
  it("keeps a famous game as read once its last move has been reached, and refuses a game that is not on the list", async () => {
    // Found in the audit of 28 November 2026: the name the game screen saves under was not known here,
    // so no game was ever kept as read and the list stayed at 0 of 205.
    const { recordCompletion, getProgress, NON_OPENING_SLUGS } = await import("./lessons");
    await expect(recordCompletion("famous-games", "no-such-game", 0)).rejects.toThrow();
    await recordCompletion("famous-games", "opera-game", 0);
    expect((await getProgress())["famous-games"]).toContain("opera-game");
    // A game read is not an opening chapter learnt: Today and the road to 2000 must not count it as one.
    expect(NON_OPENING_SLUGS).toContain("famous-games");
  });
});

describe("strategy course (PLAN-3 phase 25)", () => {
  it("saves lessons, and each plan question comes back as a key position", async () => {
    const { recordCompletion } = await import("./lessons");
    const { drillSession } = await import("./training");
    await expect(recordCompletion("strategy", "no-such-lesson", 0)).rejects.toThrow();
    await recordCompletion("strategy", "count-before-capturing", 0);
    const c = (await drillSession("concept")).find((x) => x.note?.gameTitle === "Count before you capture")!;
    expect(c).toMatchObject({ uci: "d2d4", side: "white" });
    expect(c.note?.choices?.map((x) => x.key)).toEqual(["f3e5", "d2d4"]);
    expect(c.note?.explain).toMatch(/One attacker, one defender/);
  });
});

describe("master games (PLAN-3 phase 26)", () => {
  it("keeps a study list and resumes a guess-the-move game where it was left", async () => {
    const { addStudy, listStudy, removeStudy, saveGuess, getGuess, listGuesses, worthStudying } = await import("./master-games");
    await addStudy(5, 1234, "Kasparov vs Karpov, 1985");
    await addStudy(5, 1234, "again");
    expect((await listStudy()).map((s) => [s.dbId, s.gameId, s.title])).toEqual([[5, 1234, "Kasparov vs Karpov, 1985"]]);
    await removeStudy(5, 1234);
    expect(await listStudy()).toEqual([]);

    await saveGuess({ ref: "5-1234", title: "K vs K", side: "white", ply: 7, points: 1.5, asked: 2, log: [{ ply: 2, yours: "Nf3", master: "Nf3", credit: 1, loss: null }, { ply: 4, yours: "d3", master: "d4", credit: 0.5, loss: 0.6 }], finished: false });
    expect(await getGuess("5-1234")).toMatchObject({ ply: 7, points: 1.5, finished: false, side: "white" });
    expect((await listGuesses()).map((g) => g.ref)).toEqual(["5-1234"]);

    expect(worthStudying({ result: "1-0", whiteElo: 2450, blackElo: 1900, plies: 60 })).toBe(5);
    expect(worthStudying({ result: "1/2-1/2", whiteElo: 2450, blackElo: 2400, plies: 160 })).toBe(0);
  });
});

describe("deeper openings (PLAN-3 phase 27)", () => {
  const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
  it("previews conflicts, and only replaces your move when you choose to", async () => {
    const { previewMoves, applyMoves } = await import("./deeper");
    const { setRepMove, getRepertoire } = await import("./repertoire");
    const { playUci, positionKey } = await import("@/lib/chess/position");
    const afterE4 = playUci(START, "e2e4")!;
    // Black plays the Sicilian here today; the book suggests the Caro-Kann, and 1...e5 elsewhere is new.
    await setRepMove("black", afterE4, "c7c5", "manual");
    const afterD4 = playUci(START, "d2d4")!;
    const preview = await previewMoves("black", [
      { fen: afterE4, uci: "c7c6", source: "book" },
      { fen: afterD4, uci: "g8f6", source: "book" },
    ]);
    expect(preview.find((p) => p.fen === afterE4)?.existing?.san).toBe("c5");
    expect(preview.find((p) => p.fen === afterD4)).toMatchObject({ san: "Nf6", existing: null, reason: "Develops the knight." });

    // Keep mine: the Sicilian stays, the new move goes in.
    expect(await applyMoves("black", preview.map((p) => ({ fen: p.fen, uci: p.uci, source: "book" })), new Set())).toEqual({ added: 1, replaced: 0, kept: 1 });
    expect((await getRepertoire("black")).get(positionKey(afterE4))?.san).toBe("c5");
    // Take the new one, where chosen.
    expect(await applyMoves("black", [{ fen: afterE4, uci: "c7c6", source: "book" }], new Set([positionKey(afterE4)]))).toEqual({ added: 0, replaced: 1, kept: 0 });
    expect((await getRepertoire("black")).get(positionKey(afterE4))?.san).toBe("c6");
  });

  it("goes deeper from a lesson with its own moves first, each with a reason", async () => {
    const { proposeDeeper } = await import("./deeper");
    const { proposals } = await proposeDeeper({ side: "black", slug: "caro-kann", depth: 3 });
    expect(proposals.length).toBeGreaterThan(0);
    expect(proposals.every((p) => p.source === "lesson" || p.source === "repertoire" || p.reason !== undefined)).toBe(true);
    // Moves already in your repertoire aren't proposed again; the lesson's next moves are, first.
    expect(proposals[0].source).toBe("lesson");
    expect(proposals.map((p) => p.san)).toContain("dxe4");
  });
});

describe("play it out (PLAN-3 phase 28)", () => {
  it("finds a won game you didn't win and a game that turned lost, and keeps a record per position", async () => {
    const { saveGames, gameId } = await import("./games");
    const { db } = await import("@/db/client");
    const { games } = await import("@/db/schema");
    const { eq } = await import("drizzle-orm");
    const { fromYourGames, recordResult, savePosition, library, removePosition, metGoal } = await import("./sparring");
    const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
    const moves = ["e2e4", "e7e5", "g1f3", "b8c6", "f1c4", "g8f6", "d2d3", "d7d6"];
    const g = { source: "lichess" as const, sourceId: "spar0001", sourceUrl: null, white: "player1", black: "rival", whiteRating: 700, blackRating: 700, result: "0-1", playerColor: "white" as const, timeControl: null, openingName: null, eco: null, bookPlies: 0, termination: null, pgn: "x", startFen: START, moves, playedAt: new Date(Date.now() + 86_400_000) };
    await saveGames([g]);
    // White is clearly winning before move 3 (ply 4) and lost the game; it turned clearly lost before move 4 (ply 6).
    const ev = (w: number) => ({ cp: 0, mate: null, whiteWin: w, depth: 16, pv: [] as string[] });
    await db.update(games).set({ analysisStatus: "done", analysis: { version: 1, depth: 16, engine: "t", positions: [ev(50), ev(50), ev(60), ev(60), ev(95), ev(95), ev(5), ev(5), ev(5)] } }).where(eq(games.id, gameId(g)));
    const { winIt, saveIt } = await fromYourGames();
    const win = winIt.find((p) => p.source.startsWith(`game:${gameId(g)}:`))!;
    expect(win).toMatchObject({ source: `game:${gameId(g)}:4`, side: "white", goal: "win", chances: 95, plays: 0 });
    expect(saveIt.find((p) => p.source.startsWith(`game:${gameId(g)}:`))).toMatchObject({ source: `game:${gameId(g)}:6`, goal: "draw" });

    expect(metGoal("win", "white", "1-0")).toBe(true);
    expect(metGoal("draw", "black", "1/2-1/2")).toBe(true);
    expect(metGoal("draw", "black", "1-0")).toBe(false);
    await recordResult({ ...win, success: true, result: "1-0" });
    await recordResult({ ...win, success: false, result: "1/2-1/2" });
    expect((await fromYourGames()).winIt.find((p) => p.source === win.source)).toMatchObject({ plays: 2, successes: 1, lastResult: "1/2-1/2" });

    const source = await savePosition({ fen: START, side: "white", goal: "good", title: "The start" });
    expect((await library()).map((p) => p.source)).toEqual([source]);
    await removePosition(source);
    expect(await library()).toEqual([]);
  });
});

describe("backup", () => {
  const set = async (key: string, value: unknown) => {
    const { db } = await import("@/db/client");
    const { settings } = await import("@/db/schema");
    const row = { key, value, updatedAt: new Date() };
    await db.insert(settings).values(row).onConflictDoUpdate({ target: settings.key, set: row });
  };
  const keys = async () => {
    const { db } = await import("@/db/client");
    const { settings } = await import("@/db/schema");
    return (await db.select().from(settings)).map((r) => r.key).sort();
  };

  it("leaves keys, tokens, engine servers and book paths out, and a restore leaves them alone", async () => {
    const { exportBackup, restoreBackup } = await import("./backup");
    await set("anthropicKey", "sk-ant-test-not-a-real-key");
    await set("lichessToken", "lip_testnotreal");
    await set("engines", { active: "browser", servers: [{ id: "box", name: "Box", url: "ws://127.0.0.1:9", token: "not-a-real-token-123", depth: 20 }] });
    await set("accounts", { chesscom: "someone" });

    const backup = await exportBackup();
    const text = JSON.stringify(backup);
    expect(text).not.toContain("sk-ant-test");
    expect(text).not.toContain("lip_testnotreal");
    expect(text).not.toContain("not-a-real-token");
    // Your accounts and the fetch-on-open choice come along; nothing secret does.
    expect(backup.tables.settings.map((r) => r.key).sort()).toEqual(["accounts", "autoSync", "puzzleBests"]);

    await restoreBackup(JSON.parse(text));
    expect(await keys()).toEqual(["accounts", "anthropicKey", "autoSync", "books", "engines", "lichessToken", "puzzleBests"]);
  });

  it("refuses a damaged file in plain words and changes nothing", async () => {
    const { restoreBackup } = await import("./backup");
    const before = await keys();
    const bad = [
      { app: "outpost", version: 1, tables: null },
      { app: "outpost", version: 1, tables: { games: [null] } },
      { app: "outpost", version: 1, tables: { games: [{ id: "x" }] } },
      { app: "something-else" },
      "text",
    ];
    for (const b of bad) {
      const err = await restoreBackup(b).then(
        () => null,
        (e: Error) => e.message,
      );
      expect(err).toMatch(/isn't a Bastion backup|damaged/);
      expect(err).not.toMatch(/SQLITE|Cannot read|undefined/);
    }
    expect(await keys()).toEqual(before);
  });
});

describe.skipIf(!existsSync(path.join("engine", "target", "release", process.platform === "win32" ? "bastion-engine.exe" : "bastion-engine")))("reference databases (Rust engine)", () => {
  const PGN = `[Event "Wch"]
[White "Kasparov, Garry"]
[Black "Karpov, Anatoly"]
[WhiteElo "2700"]
[BlackElo "2720"]
[Result "1-0"]
[Date "1985.11.09"]
[ECO "B44"]

1.e4 c5 2.Nf3 e6 {a note} 3.d4 cxd4 (3...d5) 4.Nxd4 Nc6 1-0

[Event "Club"]
[White "Smith, Jo"]
[Black "Kasparov, Garry"]
[Result "0-1"]
[Date "1990.??.??"]
[ECO "C50"]

1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 0-1

[Event "Club"]
[White "Jones, Al"]
[Black "Brown, Bo"]
[Result "1/2-1/2"]
[Date "2001.05.01"]

1. e4 c5 2. Nc3 1/2-1/2
`;

  beforeAll(async () => {
    process.env.OUTPOST_REFDB_DIR = path.join(dir, "refdb");
    // Never run these against your own reference databases.
    const { refdbDir } = await import("./engine");
    if (!refdbDir().startsWith(dir)) throw new Error(`Refusing to test against ${refdbDir()}`);
  });

  afterAll(async () => {
    const { stopEngine } = await import("./engine");
    stopEngine();
  });

  const waitUntilReady = async (id: number) => {
    const { listDatabases } = await import("./refdb");
    // Up to a minute: a big import running elsewhere on the machine can slow this small one down.
    for (let i = 0; i < 600; i++) {
      const d = (await listDatabases()).databases.find((x) => x.id === id)!;
      if (d.status === "ready" || d.status === "error" || d.status === "cancelled") return d;
      await new Promise((r) => setTimeout(r, 100));
    }
    throw new Error("import did not finish");
  };

  it("imports a PGN file, then finds games by player, opening, year and rating", { timeout: 90_000 }, async () => {
    const { writeFileSync } = await import("node:fs");
    const { addDatabase, countGames, refGamePgn, searchGames } = await import("./refdb");
    const file = path.join(dir, "sample.pgn");
    writeFileSync(file, `${PGN}\n${PGN.split("\n\n[Event")[0]}\n`);
    const d = await waitUntilReady(await addDatabase(file, "Sample"));
    expect(d).toMatchObject({ status: "ready", games: 3, name: "Sample" });
    // The first game appears twice in the file: the copy is skipped as a duplicate.
    expect(d.skipped.duplicates).toBe(1);

    expect((await searchGames({ player: "Kasparov" })).games.map((g) => g.white)).toEqual(["Smith, Jo", "Kasparov, Garry"]);
    expect((await searchGames({ white: "Kasp" })).games).toHaveLength(1);
    expect((await searchGames({ player: "arry", nameMode: "contains" })).games).toHaveLength(2);
    expect((await searchGames({ ecoFrom: "c5" })).games.map((g) => g.eco)).toEqual(["C50"]);
    expect((await searchGames({ yearFrom: 1986, yearTo: 1995 })).games.map((g) => g.date)).toEqual(["1990.??.??"]);
    expect((await searchGames({ result: "1/2-1/2" })).games).toHaveLength(1);
    expect((await searchGames({ eloFrom: 2600 })).games).toHaveLength(1);
    expect((await searchGames({ sort: "date", dir: "asc" })).games.map((g) => g.date)).toEqual(["1985.11.09", "1990.??.??", "2001.05.01"]);
    expect(await countGames({ player: "Kasparov" })).toBe(2);

    const [first] = (await searchGames({ white: "Kasparov" })).games;
    const pgn = await refGamePgn(first.db, first.id);
    expect(pgn).toContain('[White "Kasparov, Garry"]');
    expect(pgn).toContain("1. e4 c5 2. Nf3 e6 3. d4 cxd4 4. Nxd4 Nc6 1-0");
  });

  it("counts what was played from a position, with results", async () => {
    const { treeAt } = await import("./refdb");
    const { START_FEN, playUci } = await import("@/lib/chess/position");
    const start = await treeAt(START_FEN);
    expect(start.moves).toMatchObject([{ uci: "e2e4", san: "e4", white: 1, draws: 1, black: 1, lastYear: 2001 }]);
    const afterE4 = await treeAt(playUci(START_FEN, "e2e4")!);
    expect(afterE4.moves.map((m) => [m.san, m.white + m.draws + m.black])).toEqual([
      ["c5", 2],
      ["e5", 1],
    ]);
  });

  it("finds games by position, by pieces on squares, and by material", async () => {
    const { patternSearch, positionLookup } = await import("./refdb");
    const { START_FEN, playUci } = await import("@/lib/chess/position");
    // After 1.e4 c5: two games pass through it (Kasparov's and Jones's), continuing 2.Nf3 and 2.Nc3.
    const sicilian = ["e2e4", "c7c5"].reduce((f, m) => playUci(f, m)!, START_FEN);
    const p = await positionLookup(sicilian);
    expect(p.total).toBe(2);
    expect(p.games.map((g) => g.ply)).toEqual([2, 2]);
    expect(p.moves.map((m) => m.san).sort()).toEqual(["Nc3", "Nf3"]);
    // A rating band (PLAN-3 phase 22): only the rated game (2700 and 2720) is in 2600-2800; unrated games never count.
    const strong = await positionLookup(sicilian, { band: [2600, 2800] });
    expect([strong.total, strong.moves.map((m) => m.san)]).toEqual([1, ["Nf3"]]);
    expect((await positionLookup(sicilian, { band: [1, 1500] })).total).toBe(0);
    const { clubLevel } = await import("./refdb");
    expect(await clubLevel(sicilian)).toMatchObject({ total: 0, band: [1, 1700] });
    // Endings (PLAN-3 phase 24): the three games through the start position are short, so none ends in an endgame.
    const { endingsAt } = await import("./refdb");
    expect(await endingsAt(START_FEN)).toMatchObject({ games: 3, endgames: 0, kinds: [] });
    // Master against club player (PLAN-3 phase 26): the one rated game is 2700 against 2720, no mismatch.
    const { mismatchGames } = await import("./refdb");
    expect((await mismatchGames(START_FEN))?.games).toEqual([]);
    // A white pawn on e4 and a black pawn on c5, anything else anywhere.
    const partial = await patternSearch({ pieces: [{ square: "e4", piece: "wP" }, { square: "c5", piece: "bP" }] });
    expect(partial.total).toBe(2);
    // Material: White still has both knights and Black has lost no pawns: true in all three games at the start.
    const material = await patternSearch({ material: { lo: [0, 2, 0, 0, 0, 8, 0, 0, 0, 0] } });
    expect(material.total).toBe(3);
  });

  it("builds player pages, the player list and head to head", async () => {
    const { headToHead, listPlayers, playerPage } = await import("./players");
    const list = await listPlayers({ query: "Kasp" });
    expect(list.players.map((p) => [p.name, p.games])).toEqual([["Kasparov, Garry", 2]]);
    const { page } = await playerPage("kasparov, garry");
    expect(page).toMatchObject({ found: true, name: "Kasparov, Garry", total: { games: 2, wins: 2 }, white: { games: 1 }, black: { games: 1 } });
    if (!page.found) throw new Error("not found");
    expect(page.openings.white[0].moves).toEqual(["e4", "c5", "Nf3", "e6", "d4", "cxd4"]);
    expect(page.opponents.map((o) => o.name).sort()).toEqual(["Karpov, Anatoly", "Smith, Jo"]);
    const h = await headToHead(["Kasparov, Garry"], ["Karpov, Anatoly"]);
    expect(h.score).toMatchObject({ games: 1, wins: 1 });
  });

  it("finds events, ECO counts, statistics, and merges a player's spellings", async () => {
    const { ecoCounts, mergeNames, nameSuggestions, searchStats, searchGames } = await import("./refdb");
    const { eventPage, findEvents } = await import("./events");
    const { listPlayers } = await import("./players");
    const events = (await findEvents({ query: "Wch" })).events;
    expect(events[0]).toMatchObject({ name: "Wch", year: 1985, games: 1 });
    const page = await eventPage(events[0].db, "Wch", 1985);
    expect(page.table.standings.map((s) => [s.name, s.points])).toEqual([
      ["Kasparov, Garry", 1],
      ["Karpov, Anatoly", 0],
    ]);
    expect((await ecoCounts()).ecos.reduce((n, e) => n + e.games, 0)).toBeGreaterThan(0);
    const stats = await searchStats({ player: "Kasparov" });
    expect(stats).toMatchObject({ games: 2, results: { white: 1, black: 1 } });

    // A second spelling of Smith, then merged into the first.
    const db = (await searchGames({ player: "Smith" })).games[0].db;
    expect(db).toBeGreaterThan(0);
    const before = (await listPlayers({ query: "Smith" })).players.map((p) => p.name);
    expect(before).toEqual(["Smith, Jo"]);
    expect((await nameSuggestions("smith")).groups).toEqual([]);
    const moved = await mergeNames(["Smith, Jo"], "Smith, Joanna");
    expect(moved.games).toBeGreaterThan(0);
    expect((await listPlayers({ query: "Smith" })).players.map((p) => [p.name, p.games])).toEqual([["Smith, Joanna", 1]]);
    expect((await searchGames({ player: "Smith, Joanna", nameMode: "exact" })).games).toHaveLength(1);
    await mergeNames(["Smith, Joanna"], "Smith, Jo");

    // "Fix all obvious spellings": a second database spells her "SMITH Jo"; one bulk merge puts both games under "Smith, Jo".
    const { addDatabase, listDatabases, mergeObvious, removeDatabase } = await import("./refdb");
    const second = path.join(dir, "second.pgn");
    writeFileSync(second, `[Event "Club"]\n[White "SMITH Jo"]\n[Black "Brown, Bo"]\n[Result "1-0"]\n[Date "1991.01.01"]\n\n1. d4 d5 1-0\n`);
    const id = await addDatabase(second, "Second");
    for (let i = 0; i < 600 && (await listDatabases()).databases.find((x) => x.id === id)?.status !== "ready"; i++) await new Promise((r) => setTimeout(r, 100));
    expect((await nameSuggestions("smith")).groups.map((g) => g.names.map((n) => n.name))).toEqual([["Smith, Jo", "SMITH Jo"]]);
    const r = await mergeObvious();
    expect(r).toMatchObject({ groups: 1, spellingsRemoved: 1, games: 1 });
    expect((await listPlayers({ query: "Smith" })).players.map((p) => [p.name, p.games])).toEqual([["Smith, Jo", 2]]);
    expect((await mergeObvious()).groups).toBe(0);
    await removeDatabase(id);
  });

  it("merges initials into the one full name they fit, and finds the same game under two spellings", async () => {
    const { addDatabase, findDuplicates, listDatabases, mergeInitials, nameSuggestions, removeDatabase, searchGames } = await import("./refdb");
    const { listPlayers } = await import("./players");
    const moves = "1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 Nf6 5. O-O Be7 6. Re1 b5 7. Bb3 d6 8. c3 O-O 9. h3 Nb8 10. d4 Nbd7 11. Nbd2 Bb7";
    const game = (white: string, black: string, extra: string, body: string) => `[Event "Open"]\n[White "${white}"]\n[Black "${black}"]\n[Result "1-0"]\n[Date "2021.03.01"]\n${extra}\n${body} 1-0\n\n`;
    const third = path.join(dir, "third.pgn");
    writeFileSync(
      third,
      // The same game of 22 half-moves twice: first without ratings and with an initial, then with ratings and the full name.
      game("Vachier Lagrave, M", "Bacrot, E", "", moves) +
        game("Vachier-Lagrave, Maxime", "Bacrot, Etienne", '[WhiteElo "2760"]\n[BlackElo "2680"]\n', moves) +
        // The same four moves by different pairs of players with the same surnames spelt two ways: too short to be sure.
        game("Vachier Lagrave, M", "Bacrot, E", "", "1. e4 e5 2. Nf3 Nc6") +
        game("Vachier-Lagrave, Maxime", "Bacrot, Etienne", "", "1. e4 e5 2. Nf3 Nc6") +
        // Two sisters: the initial fits both, so it is never merged.
        game("Polgar, Susan", "Polgar, Sofia", "", "1. d4 d5") +
        game("Polgar, S", "Bacrot, Etienne", "", "1. c4 c5"),
    );
    const id = await addDatabase(third, "Third");
    for (let i = 0; i < 600 && (await listDatabases()).databases.find((x) => x.id === id)?.status !== "ready"; i++) await new Promise((r) => setTimeout(r, 100));

    // The copy without ratings is the one marked, though it comes first in the file; the short games are left alone.
    expect(await findDuplicates(id)).toBe(1);
    const kept = (await searchGames({ player: "Lagrave", nameMode: "contains" })).games.filter((g) => g.plies === 22);
    expect(kept.map((g) => [g.white, g.whiteElo])).toEqual([["Vachier-Lagrave, Maxime", 2760]]);

    const s = await nameSuggestions("");
    expect(s.initials).toBe(2);
    const r = await mergeInitials();
    expect(r).toMatchObject({ groups: 2, spellingsRemoved: 2 });
    const names = (await listPlayers({ query: "" })).players.map((p) => p.name);
    expect(names).toContain("Bacrot, Etienne");
    expect(names).toContain("Vachier-Lagrave, Maxime");
    expect(names).not.toContain("Bacrot, E");
    expect(names).not.toContain("Vachier Lagrave, M");
    // "Polgar, S" could be either sister.
    expect(names).toContain("Polgar, S");
    expect((await mergeInitials()).groups).toBe(0);
    // Finding duplicates again gives the same answer: the long game is still one game, and the two short ones stay apart
    // (a few moves in common is not enough when the names differed at import).
    expect(await findDuplicates(id)).toBe(1);
    await removeDatabase(id);
  });

  it("keeps saved searches and a clipboard of games", async () => {
    const { addToClipboard, clipboardGamesList, clipboardPgn, clearClipboard, listSavedSearches, saveSearch, searchGames } = await import("./refdb");
    await saveSearch("Kasparov wins", { player: "Kasparov", result: "1-0", page: 3 });
    const [saved] = await listSavedSearches();
    expect(saved).toMatchObject({ name: "Kasparov wins", query: { player: "Kasparov", result: "1-0" } });
    const games = (await searchGames({ player: "Kasparov" })).games;
    await addToClipboard(games.map((g) => [g.db, g.id]));
    await addToClipboard([[games[0].db, games[0].id]]);
    expect((await clipboardGamesList()).map((g) => g.white)).toEqual(games.map((g) => g.white));
    const clipPgn = await clipboardPgn();
    expect(clipPgn.match(/\[Event /g)).toHaveLength(2);
    await clearClipboard();
    expect(await clipboardGamesList()).toEqual([]);
  });

  it("refuses files that aren't PGN, and removes a database cleanly", async () => {
    const { addDatabase, listDatabases, removeDatabase, searchGames } = await import("./refdb");
    await expect(addDatabase(path.join(dir, "games.7z"))).rejects.toThrow(/archive/);
    await expect(addDatabase(path.join(dir, "missing.pgn"))).rejects.toThrow(/Nothing was found/);
    const [d] = (await listDatabases()).databases;
    await removeDatabase(d.id);
    expect((await listDatabases()).databases).toEqual([]);
    expect((await searchGames({})).games).toEqual([]);
  });
});

describe("Maia, the human-like opponent (PLAN-3 phase 29)", () => {
  it("picks among the likeliest moves in proportion to how often people play them", async () => {
    const { pickHuman } = await import("./maia");
    const moves = [
      { uci: "g1f3", p: 0.5, wdl: [400, 100, 500] as [number, number, number] },
      { uci: "d1h5", p: 0.3, wdl: [400, 100, 500] as [number, number, number] },
      { uci: "f1c4", p: 0.2, wdl: [400, 100, 500] as [number, number, number] },
    ];
    expect(pickHuman(moves, 0)).toBe("g1f3");
    expect(pickHuman(moves, 0.49)).toBe("g1f3");
    expect(pickHuman(moves, 0.6)).toBe("d1h5");
    expect(pickHuman(moves, 0.99)).toBe("f1c4");
    expect(pickHuman([], 0.5)).toBeNull();
    // Shares that don't add up to 1 (only the top few are returned) are scaled, not cut off.
    expect(pickHuman(moves.slice(1), 0.99)).toBe("f1c4");
  });

  it("says plainly when Maia isn't installed, and keeps its path out of backups", async () => {
    const { maiaAvailable, maiaPredict, setMaiaSettings, getMaiaSettings } = await import("./maia");
    const real = await getMaiaSettings();
    await setMaiaSettings({ enabled: true, python: path.join(dir, "no-such", "python.exe") });
    expect(await maiaAvailable()).toBe(false);
    await expect(maiaPredict({ fen: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1", elo: 700 })).rejects.toThrow(/isn't installed/);
    await setMaiaSettings({ enabled: false });
    await expect(maiaPredict({ fen: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1", elo: 700 })).rejects.toThrow(/switched off/);
    const { exportBackup } = await import("./backup");
    expect((await exportBackup()).tables.settings.map((r) => r.key)).not.toContain("maia");
    await setMaiaSettings(real);
  });

  // Runs the real model: MAIA=1 npx vitest run src/server/data.db.test.ts -t Maia (needs C:\Chess\maia3, see the README).
  it.skipIf(!process.env.MAIA)(
    "plays like a 700 with the real model: the replies after 1.e4 e5 are human moves with shares",
    async () => {
      const { maiaPredict, setMaiaSettings, stopMaia } = await import("./maia");
      await setMaiaSettings({ enabled: true, model: "maia3-5m" });
      try {
        const start = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
        const r = await maiaPredict({ fen: start, moves: ["e2e4", "e7e5"], elo: 700, top: 5 });
        expect(r.moves.length).toBe(5);
        expect(r.moves.map((m) => m.uci)).toContain("g1f3");
        const sum = r.moves.reduce((n, m) => n + m.p, 0);
        expect(sum).toBeGreaterThan(0.5);
        expect(sum).toBeLessThanOrEqual(1.001);
        expect(r.moves.map((m) => m.uci)).toContain(r.pick);
        // A knight left where two pawns attack it: taking it (with either pawn) is the likeliest move, at 700 too.
        const loose = await maiaPredict({ fen: "r1bqkb1r/pppp1ppp/2n5/4pn2/4P1P1/2N2N2/PPPP1P1P/R1BQKB1R w KQkq - 1 5", elo: 700, top: 3 });
        expect(loose.moves[0].uci.slice(2)).toBe("f5");
        await expect(maiaPredict({ fen: start, moves: ["e2e5"], elo: 700 })).rejects.toThrow(/illegal/);
        // Common mistakes: with no games anywhere (no databases or token here), Maia answers as the last source.
        const { repliesAtLevel } = await import("./common-mistakes");
        const afterE4 = "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1";
        expect(await repliesAtLevel(afterE4, new Map(), 700)).toBeNull();
        const at = await repliesAtLevel(afterE4, new Map(), 700, true);
        expect(at?.source).toBe("maia");
        expect(at?.replies.map((x) => x.san)).toContain("e5");
        expect(at?.replies.every((x) => x.share >= 0.05 && x.games === 0)).toBe(true);
      } finally {
        stopMaia();
      }
    },
    90_000,
  );
});

describe("habits (PLAN-3 phase 30)", () => {
  it("stops every hung piece at first, then less often as you hang fewer, and counts clean games in a row", async () => {
    const { getGate, gateFrequency, recordGateGame, setGateEnabled } = await import("./habits");
    expect((await getGate()).frequency).toBe(1);
    for (let i = 0; i < 4; i++) await recordGateGame({ moves: 30, hung: 1, warned: 1 });
    expect((await getGate()).frequency).toBe(1);
    for (let i = 0; i < 6; i++) await recordGateGame({ moves: 30, hung: 0, warned: 0 });
    const g = await getGate();
    expect(g.frequency).toBe(0.4); // 4 hung in the last 10 games
    expect(g.cleanStreak).toBe(6);
    // A short game doesn't break or extend the streak; a hung piece breaks it.
    await recordGateGame({ moves: 3, hung: 0, warned: 0 });
    expect((await getGate()).cleanStreak).toBe(6);
    await recordGateGame({ moves: 25, hung: 2, warned: 2 });
    expect((await getGate()).cleanStreak).toBe(0);
    expect(gateFrequency(Array.from({ length: 10 }, () => ({ at: 0, moves: 30, hung: 0, warned: 0 })))).toBe(0.25);
    expect((await setGateEnabled(false)).enabled).toBe(false);
    expect((await getGate()).games.length).toBe(12);
    await setGateEnabled(true);
  });

  it("keeps drill scores and records bests", async () => {
    const { getDrills, recordDrill } = await import("./habits");
    expect((await recordDrill({ kind: "coords", mode: "find-white", score: 12 })).record).toBe(true);
    expect((await recordDrill({ kind: "coords", mode: "find-white", score: 9 })).record).toBe(false);
    await recordDrill({ kind: "blunderCheck", positions: 10, perfect: 7, found: 40, total: 46 });
    await recordDrill({ kind: "calculation", right: 8, asked: 10, longest: 5 });
    const d = await getDrills();
    expect(d.coords["find-white"]).toBe(12);
    expect(d.blunderCheck.at(-1)).toMatchObject({ perfect: 7, positions: 10 });
    expect(d.calculation.at(-1)).toMatchObject({ right: 8, longest: 5 });
  });

  it("builds the two game drills from a mistake in an analysed game, and keeps your own look at a game", async () => {
    const { db } = await import("@/db/client");
    const { games } = await import("@/db/schema");
    const { getDrills, getFirstLook, mistakeSequences, movePairs, recordDrill, saveFirstLook } = await import("./habits");
    // Twelve quiet moves; White's seventh (index 12 would be past the end, so the mistake is index 8: 5.Ng5) drops from 55 to 20.
    const moves = ["e2e4", "e7e5", "g1f3", "b8c6", "f1c4", "f8c5", "d2d3", "g8f6", "f3g5", "e8g8", "b1c3", "h7h6"];
    const wins = [52, 52, 52, 52, 52, 53, 53, 54, 55, 20, 20, 21, 21];
    const positions = wins.map((whiteWin, i) => ({ cp: 0, mate: null, whiteWin, depth: 18, pv: i === 8 ? ["c2c3"] : i === 9 ? ["e8g8"] : ["a2a3"] }));
    await db.insert(games).values({
      id: "pgn-drillgame1",
      source: "pgn",
      white: "Me",
      black: "Them",
      result: "0-1",
      playerColor: "white",
      pgn: "",
      importedAt: new Date(),
      playedAt: new Date(),
      moves,
      analysisStatus: "done",
      analysis: { version: 1, depth: 18, engine: "test", positions },
    });
    const [seq] = await mistakeSequences(4, 7);
    expect(seq.ucis).toHaveLength(5);
    expect(seq.ucis[seq.answer]).toBe("f3g5");
    expect(seq.sans[seq.answer]).toBe("Ng5");
    expect(seq.best).toBe("c3");
    expect(seq).toMatchObject({ before: 55, after: 20, mover: "white", href: "/games/pgn-drillgame1?ply=8" });
    const [pair] = await movePairs(4, 7);
    expect(pair.options.map((o) => o.san).sort()).toEqual(["Ng5", "c3"]);
    expect(pair.options[pair.better].san).toBe("c3");
    expect(pair).toMatchObject({ afterBetter: 55, afterWorse: 20, reply: "O-O" });

    await recordDrill({ kind: "spotMistake", right: 5, asked: 8 });
    await recordDrill({ kind: "twoMoves", right: 7, asked: 10 });
    const d = await getDrills();
    expect(d.spotMistake.at(-1)).toMatchObject({ right: 5, asked: 8 });
    expect(d.twoMoves.at(-1)).toMatchObject({ right: 7, asked: 10 });

    expect(await getFirstLook("pgn-drillgame1")).toBeNull();
    await saveFirstLook("pgn-drillgame1", { plan: "  Attack f7  ", turn: 8, worst: 8 });
    expect(await getFirstLook("pgn-drillgame1")).toMatchObject({ plan: "Attack f7", turn: 8, worst: 8 });
  });

  it("asks once after a loss and counts the causes", async () => {
    const { db } = await import("@/db/client");
    const { games } = await import("@/db/schema");
    const { debriefStats, saveDebrief } = await import("./habits");
    const base = { source: "pgn" as const, white: "Me", black: "Them", playerColor: "white" as const, pgn: "", importedAt: new Date(), moves: [] as string[] };
    await db.insert(games).values([
      { ...base, id: "pgn-debrief1", result: "0-1" },
      { ...base, id: "pgn-debrief2", result: "0-1" },
      { ...base, id: "pgn-debrief3", result: "0-1" },
      { ...base, id: "pgn-debrief4", result: "1-0" },
    ]);
    const before = await debriefStats();
    await saveDebrief("pgn-debrief1", { cause: "threat", ply: 20 });
    await saveDebrief("pgn-debrief2", { cause: "other", ply: 14, note: "  Played on autopilot  " });
    await saveDebrief("pgn-debrief3", { cause: "skipped", ply: 9 });
    const s = await debriefStats();
    expect(s.answered).toBe(before.answered + 2);
    expect(s.skipped).toBe(before.skipped + 1);
    expect(s.waiting).toBe(before.waiting - 3);
    expect(s.causes.find((c) => c.cause === "threat")).toMatchObject({ count: 1, recent: 1, label: "Didn't look at their threat" });
    expect(s.notes[0]).toMatchObject({ gameId: "pgn-debrief2", note: "Played on autopilot" });
    await expect(saveDebrief("pgn-debrief4", { cause: "bored" as never, ply: 1 })).rejects.toThrow(/Unknown cause/);
  });

  it("splits sessions at 30-minute gaps and scores games after losses in a row", async () => {
    const { habitsFrom, sessionsOf } = await import("./habits");
    const { clocksOf, timeControlOf } = await import("@/lib/games/clock");
    const t0 = Date.UTC(2026, 10, 18, 21, 0);
    const g = (min: number, score: number, extra: Partial<Parameters<typeof habitsFrom>[0][0]> = {}) => ({ id: `g${min}`, playedAt: t0 + min * 60_000, score, lostOnTime: false, spent: null, at20: null, at30: null, lowest: null, ...extra });
    // Session 1: lost, lost, lost, won (21:00 to 21:15); session 2 starts 45 minutes later: won, lost.
    const list = [g(0, 0), g(5, 0), g(10, 0), g(15, 1), g(60, 1), g(65, 0)];
    expect(sessionsOf(list).map((s) => s.length)).toEqual([4, 2]);
    const h = habitsFrom(list);
    expect(h.sessions.count).toBe(2);
    expect(h.sessions.afterLosses.map((b) => b.games)).toEqual([3, 1, 1, 1]);
    expect(h.sessions.afterLosses[3]).toMatchObject({ games: 1, score: 100, enough: false });
    expect(h.sessions.byNumber.map((b) => b.games)).toEqual([2, 2, 1, 1, 0]);
    expect(h.overall).toBe(33);
    // Clock times: time spent per move, and the low-time split.
    const timed = habitsFrom([g(0, 1, { spent: [{ seconds: 2, mistake: false }, { seconds: 8, mistake: true }], lowest: 12, at20: 100 }), g(5, 0, { spent: [{ seconds: 4, mistake: false }], lowest: 50, at20: 140 })]);
    expect(timed.speed).toMatchObject({ mistakes: 1, others: 2, mistakeSeconds: 8, otherSeconds: 3 });
    expect(timed.clock?.low).toMatchObject({ games: 1, score: 100 });
    expect(timed.clock?.at20).toEqual({ games: 2, median: 120 });
    const pgn = '[TimeControl "180+2"]\n\n1. e4 {[%clk 0:02:58.6]} 1... e5 {[%clk 0:02:59.7]} 2. Nf3 {[%clk 0:01:05]} *';
    expect(clocksOf(pgn, 3)).toEqual([178.6, 179.7, 65]);
    expect(clocksOf(pgn, 4)).toBeNull();
    expect(timeControlOf(pgn)).toEqual({ base: 180, inc: 2 });
  });
});

describe("the level path (PLAN-3 phase 31)", () => {
  it("measures each checklist item from what you've done", async () => {
    const { itemProgress, pathFacts } = await import("./path");
    const { recordCompletion } = await import("./lessons");
    await recordCompletion("basics", "queen-chased", 0);
    await recordCompletion("basics", "knight-kicked", 1);
    const f = await pathFacts();
    expect(itemProgress({ kind: "lessons", slug: "basics", ids: ["queen-chased", "knight-kicked", "bishop-a6"], label: "", href: "" }, f)).toEqual({ done: 2, need: 3 });
    // Drill sessions recorded by the habits tests above count.
    expect(itemProgress({ kind: "drill", drill: "blunderCheck", count: 3, label: "", href: "" }, f)).toEqual({ done: 1, need: 3 });
    // Debriefs: two answered earlier in this file (a skip doesn't count).
    expect(itemProgress({ kind: "debriefs", count: 5, label: "", href: "" }, f).done).toBe(2);
    expect(itemProgress({ kind: "puzzlesSolved", count: 100, label: "", href: "" }, { ...f, puzzlesSolved: 250 })).toEqual({ done: 100, need: 100 });
  });

  it("keeps a pass once earned, and refuses tests that are passed from your record", async () => {
    const { recordTest } = await import("./path");
    expect(await recordTest("mate-kq", false, "Time ran out after 60 seconds.")).toMatchObject({ passed: false, attempts: 1 });
    expect(await recordTest("mate-kq", true, "Checkmate in 11 moves, 38 seconds.")).toMatchObject({ passed: true, attempts: 2 });
    const again = await recordTest("mate-kq", false, "Stalemate.");
    expect(again).toMatchObject({ passed: true, attempts: 3, last: "Stalemate." });
    expect(again.passedAt).toBeGreaterThan(0);
    await expect(recordTest("clean-5", true, "cheat")).rejects.toThrow(/Unknown test/);
    await expect(recordTest("no-such-test", true, "x")).rejects.toThrow(/Unknown test/);
  });

  it("passes record tests from your drills and practice games, and finds your level and next step", async () => {
    const { buildPath, testStatus } = await import("./path");
    const { LEVELS } = await import("@/data/path");
    const p = await buildPath();
    expect(p.current).toBe(0);
    const l1 = p.levels[0];
    expect(l1.tests.find((t) => t.test.id === "mate-kq")?.passed).toBe(true);
    expect(l1.passed).toBe(false);
    // The first unfinished item on level 1 is the piece-safety lessons.
    expect(p.next?.label).toBe(LEVELS[0].items[0].label);
    const clean = LEVELS[0].tests.find((t) => t.kind === "clean")!;
    expect(testStatus(clean, { ...p.facts, cleanStreak: 5 }, {}).passed).toBe(true);
    expect(testStatus(clean, { ...p.facts, cleanStreak: 4 }, {}).passed).toBe(false);
    const calc = LEVELS[2].tests.find((t) => t.kind === "calculation")!;
    // The calculation round recorded earlier: 8 of 10 with a 5-move line.
    expect(testStatus(calc, p.facts, {}).passed).toBe(true);
    const vision = LEVELS[2].tests.find((t) => t.kind === "vision")!;
    expect(testStatus(vision, p.facts, {}).passed).toBe(false);
  });
});

describe("backups of the PLAN-3 tables (phase 31 walkthrough)", () => {
  it("keeps sparring positions, guess-the-move games and the study list through a restore", async () => {
    const { db } = await import("@/db/client");
    const { guessGames, sparringPositions, studyGames } = await import("@/db/schema");
    const { exportBackup, restoreBackup } = await import("./backup");
    const now = new Date();
    await db.insert(sparringPositions).values({ source: "saved:test1", fen: "8/8/8/4k3/8/8/8/R3K3 w - - 0 1", side: "white", goal: "win", title: "Rook mate", saved: true, plays: 3, successes: 1, createdAt: now });
    await db.insert(guessGames).values({ ref: "5-123", title: "A vs B", side: "white", ply: 20, points: 7.5, asked: 10, log: [], finished: true, updatedAt: now });
    await db.insert(studyGames).values({ dbId: 5, gameId: 123, title: "A vs B, 2019", addedAt: now });
    const backup = JSON.parse(JSON.stringify(await exportBackup()));
    const guesses = backup.tables.guess_games.length;
    expect(backup.tables.sparring_positions.some((r: { source: string }) => r.source === "saved:test1")).toBe(true);
    await db.delete(sparringPositions);
    await db.delete(guessGames);
    await db.delete(studyGames);
    const r = await restoreBackup(backup);
    expect(r.restored).toMatchObject({ guess_games: guesses, study_games: backup.tables.study_games.length });
    expect((await db.select().from(sparringPositions)).find((x) => x.source === "saved:test1")).toMatchObject({ plays: 3, successes: 1, saved: true });
    expect((await db.select().from(guessGames)).find((g) => g.ref === "5-123")).toMatchObject({ points: 7.5, finished: true });
    // A backup from before these tables existed leaves them alone.
    delete backup.tables.guess_games;
    await restoreBackup(backup);
    expect(await db.select().from(guessGames)).toHaveLength(guesses);
  });
});

describe("the whole history (PLAN-4 phase 32)", () => {
  it("stores history as seen, leaves chosen games unanalysed, and counts by status", async () => {
    const { gameCounts, saveGames } = await import("./games");
    const { db } = await import("@/db/client");
    const { games } = await import("@/db/schema");
    const { eq } = await import("drizzle-orm");
    const before = await gameCounts();
    const base = { source: "chesscom" as const, sourceUrl: null, white: "me", black: "them", whiteRating: 700, blackRating: 710, result: "1-0", playerColor: "white" as const, openingName: null, eco: null, bookPlies: null, termination: "Checkmate", pgn: "1. e4 e5 *", startFen: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1", moves: ["e2e4", "e7e5"] };
    const r = await saveGames(
      [
        { ...base, sourceId: "hist-blitz-1", timeControl: "Blitz 3+0", playedAt: new Date("2019-05-01T10:00:00Z") },
        { ...base, sourceId: "hist-bullet-1", timeControl: "Bullet 1+0", playedAt: new Date("2019-05-01T10:05:00Z") },
      ],
      { seen: true, skipAnalysis: (g) => /^bullet/i.test(g.timeControl ?? "") },
    );
    expect(r.added).toBe(2);
    const rows = await db.select().from(games).where(eq(games.source, "chesscom"));
    const blitz = rows.find((g) => g.sourceId === "hist-blitz-1")!;
    const bullet = rows.find((g) => g.sourceId === "hist-bullet-1")!;
    expect(blitz.analysisStatus).toBe("pending");
    expect(bullet.analysisStatus).toBe("skipped");
    expect(blitz.viewedAt).not.toBeNull();
    const after = await gameCounts();
    expect(after.total).toBe(before.total + 2);
    expect(after.skipped).toBe(before.skipped + 1);
    // Saving the same games again adds nothing.
    expect((await saveGames([{ ...base, sourceId: "hist-blitz-1", timeControl: "Blitz 3+0", playedAt: new Date() }])).added).toBe(0);
    // Leave the queue as it was for the tests that follow.
    await db.update(games).set({ analysisStatus: "skipped" }).where(eq(games.sourceId, "hist-blitz-1"));
  });

  it("lists the openings you play and face, and which the library covers for your side", async () => {
    const { openingHistory, whoseChoice } = await import("./opening-history");
    const { saveGames } = await import("./games");
    expect(whoseChoice("Vienna Game", "white")).toBe("yours");
    expect(whoseChoice("Caro-Kann Defense", "white")).toBe("theirs");
    expect(whoseChoice("Caro-Kann Defense", "black")).toBe("yours");
    expect(whoseChoice("Italian Game", "black")).toBe("theirs");
    expect(whoseChoice("Hungarian Opening", "black")).toBe("theirs");
    const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
    const g = (id: string, you: "white" | "black", result: string, moves: string[]) => ({ source: "chesscom" as const, sourceId: id, sourceUrl: null, white: "a", black: "b", whiteRating: 700, blackRating: 700, result, playerColor: you, timeControl: "Blitz 3+0", openingName: null, eco: null, bookPlies: null, termination: null, pgn: "*", startFen: START, moves, playedAt: new Date("2020-01-01T00:00:00Z") });
    const italian = ["e2e4", "e7e5", "g1f3", "b8c6", "f1c4", "f8c5"];
    const caro = ["e2e4", "c7c6", "d2d4", "d7d5"];
    // Other tests in this file have stored games too, so everything is measured against what was there before.
    const line = (h: Awaited<ReturnType<typeof openingHistory>>, family: string, as: "white" | "black") => h.lines.find((l) => l.family === family && l.as === as);
    const h0 = await openingHistory("all");
    await saveGames([g("oh-1", "white", "1-0", italian), g("oh-2", "white", "0-1", italian), g("oh-3", "white", "1-0", caro), g("oh-4", "black", "0-1", caro)], { seen: true, skipAnalysis: () => true });
    const h = await openingHistory("all");
    const it = line(h, "Italian Game", "white")!;
    const it0 = line(h0, "Italian Game", "white");
    expect(it.choice).toBe("yours");
    expect(it.games - (it0?.games ?? 0)).toBe(2);
    expect(it.wins - (it0?.wins ?? 0)).toBe(1);
    expect(it.losses - (it0?.losses ?? 0)).toBe(1);
    // The Italian lesson is for White and starts after 3.Bc4: both games pass through it.
    expect(it.lesson?.slug).toBe("italian-game");
    expect(it.covered - (it0?.covered ?? 0)).toBe(2);
    // The Caro-Kann lesson is for Black: it covers your game as Black, not the one where you faced it.
    expect(line(h, "Caro-Kann Defense", "white")).toMatchObject({ choice: "theirs", lesson: null });
    const ck = line(h, "Caro-Kann Defense", "black")!;
    expect(ck.choice).toBe("yours");
    expect(ck.games - (line(h0, "Caro-Kann Defense", "black")?.games ?? 0)).toBe(1);
    expect(ck.lesson?.slug).toBe("caro-kann");
  });
});

describe("the road to 2000 (PLAN-4 phase 33)", () => {
  it("has five milestones that join up from 700 to 2000 and a stretch beyond, each with something to know, tests and courses", async () => {
    const { LEVELS, courseById } = await import("@/data/path");
    expect(LEVELS.map((l) => [l.from, l.to])).toEqual([
      [700, 1000],
      [1000, 1200],
      [1200, 1500],
      [1500, 1800],
      [1800, 2000],
      [2000, 2200],
    ]);
    expect(LEVELS.filter((l) => l.beyond).map((l) => l.id)).toEqual(["l6"]);
    for (const l of LEVELS) {
      expect(l.know.length, l.id).toBeGreaterThanOrEqual(5);
      expect(l.tests.length, l.id).toBeGreaterThanOrEqual(3);
      expect(l.courses.some((c) => c.free), l.id).toBe(true);
      for (const c of l.courses) {
        // Free things are linked; books to buy show a price and are never linked as a file; an owned course says where it is.
        if (c.free) expect(c.url, c.id).toMatch(/^https:\/\//);
        else if (c.owned) expect(c.local, c.id).toBeTruthy();
        else {
          expect(c.url, c.id).toBeNull();
          expect(c.price, c.id).toMatch(/\$|€/);
        }
      }
    }
    const ids = LEVELS.flatMap((l) => [...l.tests.map((t) => t.id), ...l.courses.map((c) => c.id)]);
    expect(new Set(ids).size).toBe(ids.length);
    expect(courseById("kasparov-masterclass")?.courseId).toBe("kasparov-masterclass");
  });

  it("reads your rating from your latest Chess.com games and places you on the road", async () => {
    const { buildPath, currentRatings } = await import("./path");
    const { saveGames } = await import("./games");
    const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
    const g = (id: string, tc: string, rating: number, at: string) => ({ source: "chesscom" as const, sourceId: id, sourceUrl: null, white: "me", black: "x", whiteRating: rating, blackRating: 800, result: "1-0", playerColor: "white" as const, timeControl: tc, openingName: null, eco: null, bookPlies: null, termination: null, pgn: "*", startFen: START, moves: ["e2e4"], playedAt: new Date(at) });
    await saveGames([g("road-1", "Blitz 3+0", 1040, "2031-01-01T10:00:00Z"), g("road-2", "Blitz 3+0", 1010, "2031-01-01T09:00:00Z"), g("road-3", "Rapid 10+0", 900, "2031-01-02T09:00:00Z")], { seen: true, skipAnalysis: () => true });
    const r = await currentRatings();
    // Blitz is the measure, from the latest blitz game; rapid is shown beside it.
    expect(r).toMatchObject({ now: 1040, speed: "Blitz" });
    expect(r.others).toContainEqual({ speed: "Rapid", rating: 900 });
    const p = await buildPath();
    // The rating has passed 1000, but the first milestone's study isn't done: it stays the current one, marked as rating ahead of study.
    expect(p.current).toBe(0);
    expect(p.levels[0]).toMatchObject({ ratingReached: true, studied: false, reached: false });
    expect(p.levels[1].ratingReached).toBe(false);
  });

  it("measures the puzzle rating, and ticks outside courses on and off", async () => {
    const { buildPath, itemProgress, pathFacts, setCourseDone } = await import("./path");
    const f = await pathFacts();
    expect(itemProgress({ kind: "puzzleRating", rating: 1100, label: "", href: "" }, { ...f, puzzleRating: 954 })).toEqual({ done: 954, need: 1100 });
    expect(itemProgress({ kind: "puzzleRating", rating: 1100, label: "", href: "" }, { ...f, puzzleRating: 1300 })).toEqual({ done: 1100, need: 1100 });
    expect(itemProgress({ kind: "puzzleRating", rating: 1100, label: "", href: "" }, { ...f, puzzleRating: null })).toEqual({ done: 0, need: 1100 });
    await setCourseDone("building-habits", true);
    let p = await buildPath();
    expect(p.levels[0].courses.find((c) => c.course.id === "building-habits")?.done).toBe(true);
    expect(p.levels[0].courses.find((c) => c.course.id === "lichess-practice")?.done).toBe(false);
    await setCourseDone("building-habits", false);
    p = await buildPath();
    expect(p.levels[0].courses.find((c) => c.course.id === "building-habits")?.done).toBe(false);
    await expect(setCourseDone("no-such-course", true)).rejects.toThrow(/Unknown course/);
  });
});

// Last in the file: it empties the test database.
describe("start again (PLAN-6, item 8)", () => {
  it("removes what you did, keeps keys and what is installed, and saves a copy first", async () => {
    const { db } = await import("@/db/client");
    const { games, lessonProgress, settings } = await import("@/db/schema");
    const { startAgain, startedAgainAt } = await import("./start-again");
    expect(await startedAgainAt()).toBe(0);
    const set = async (key: string, value: unknown) => {
      const row = { key, value, updatedAt: new Date() };
      await db.insert(settings).values(row).onConflictDoUpdate({ target: settings.key, set: row });
    };
    await set("anthropicKey", { key: "kept" });
    await set("engines", { list: [] });
    await set("accounts", { chesscom: "someone" });
    await set("player", { level: 800 });
    await db.insert(lessonProgress).values({ slug: "italian-game", chapter: "x", completedAt: new Date(), mistakes: 0 }).onConflictDoNothing();
    const before = await db.$count(games);
    expect(before).toBeGreaterThan(0);

    const kept = await startAgain({ games: false });
    expect(kept.backup && existsSync(kept.backup)).toBe(true);
    // Every browser is told the app was started again.
    expect(await startedAgainAt()).toBeGreaterThan(0);
    expect(await db.$count(lessonProgress)).toBe(0);
    const keys = (await db.select({ key: settings.key }).from(settings)).map((r) => r.key).sort();
    // The key, the engines and the usernames stay; the setup answers go.
    expect(keys).toEqual(expect.arrayContaining(["accounts", "anthropicKey", "engines"]));
    expect(keys).not.toContain("player");
    expect(keys.every((k) => ["accounts", "autoSync", "anthropicKey", "geminiKey", "lichessToken", "engines", "books", "maia", "coachConfig", "startedAgain"].includes(k))).toBe(true);
    // Your games stay; practice games and other people's games you kept do not.
    const left = await db.select({ source: games.source, sourceId: games.sourceId }).from(games);
    expect(left.length).toBeGreaterThan(0);
    expect(left.some((g) => g.source === "practice" || /^(broadcast|ref):/.test(g.sourceId ?? ""))).toBe(false);

    const all = await startAgain({ games: true });
    expect(all.removed.games).toBe(left.length);
    expect(await db.$count(games)).toBe(0);
    const after = (await db.select({ key: settings.key }).from(settings)).map((r) => r.key);
    expect(after).toEqual(expect.arrayContaining(["anthropicKey", "engines"]));
    expect(after).not.toContain("accounts");
  });
});

import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { START_FEN } from "@/lib/chess/position";
import type { ImportedGame } from "./import/types";

const dir = mkdtempSync(path.join(os.tmpdir(), "bastion-accounts-test-"));
process.env.OUTPOST_REFDB_DIR = path.join(dir, "refdb");
const url = `file:${path.join(dir, "test.db").replace(/\\/g, "/")}`;

function makeGame(overrides: Partial<ImportedGame>): ImportedGame {
  return {
    source: "chesscom",
    sourceId: "game-1",
    sourceUrl: null,
    white: "PrimaryUser",
    black: "Opponent",
    whiteRating: 1004,
    blackRating: 998,
    result: "1-0",
    playerColor: "white",
    timeControl: "Blitz 5+0",
    openingName: "Italian Game",
    eco: "C50",
    bookPlies: 2,
    termination: null,
    pgn: '[White "PrimaryUser"]\n[Black "Opponent"]\n\n1. e4 e5 *',
    startFen: START_FEN,
    moves: ["e2e4", "e7e5"],
    playedAt: new Date(),
    ...overrides,
  };
}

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
    // Windows keeps the file locked until the process ends.
  }
});

describe("multi-account management and swap protection", () => {
  it("hydrates from legacy settings.accounts, supports up to 2 accounts per site, and blocks a 3rd", async () => {
    const { setAccounts, getAccounts } = await import("./games");
    const { listConnectedAccounts, upsertConnectedAccount, setPrimaryAccount } = await import("./accounts");

    await setAccounts({ chesscom: "PrimaryUser" });
    const hydrated = await listConnectedAccounts();
    expect(hydrated).toHaveLength(1);
    expect(hydrated[0]).toMatchObject({ id: "chesscom:primaryuser", site: "chesscom", username: "PrimaryUser", role: "primary" });

    // Add a 2nd Chess.com account (becomes secondary by default)
    const afterSecond = await upsertConnectedAccount({ site: "chesscom", username: "AltAccount", sitePlayerId: "999002" });
    expect(afterSecond.accounts).toHaveLength(2);
    expect(afterSecond.account.role).toBe("secondary");
    expect((await getAccounts()).chesscom).toBe("PrimaryUser");

    // 3rd Chess.com account is rejected with a clear message
    await expect(upsertConnectedAccount({ site: "chesscom", username: "ThirdAccount" })).rejects.toThrow(/up to 2 Chess\.com accounts/i);

    // Making the alt primary updates legacy settings.accounts too
    const swapped = await setPrimaryAccount("chesscom:altaccount");
    expect(swapped.find((a) => a.id === "chesscom:altaccount")?.role).toBe("primary");
    expect(swapped.find((a) => a.id === "chesscom:primaryuser")?.role).toBe("secondary");
    expect((await getAccounts()).chesscom).toBe("AltAccount");

    // Restore PrimaryUser as primary for subsequent tests
    await setPrimaryAccount("chesscom:primaryuser");
  });

  it("isolates latestRating() to the primary account so alt account ratings never distort Road to 2000", async () => {
    const { saveGames } = await import("./games");
    const { latestRating } = await import("./profile");

    const now = Date.now();
    await saveGames([
      makeGame({
        sourceId: "game-primary-1",
        white: "PrimaryUser",
        black: "Opp1",
        whiteRating: 1004,
        blackRating: 998,
        timeControl: "Blitz 5+0",
        playedAt: new Date(now - 60_000),
      }),
      makeGame({
        sourceId: "game-alt-1",
        white: "AltAccount",
        black: "Opp2",
        whiteRating: 1450,
        blackRating: 1400,
        timeControl: "Blitz 5+0",
        playedAt: new Date(now),
      }),
    ]);

    // AltAccount played more recently at 1450, but PrimaryUser is primary (1004)
    const rating = await latestRating();
    expect(rating?.rating).toBe(1004);
    expect(rating?.speed).toBe("Blitz");
  });

  it("refreshes player names on existing game UUIDs when re-imported after an upstream rename", async () => {
    const { saveGames } = await import("./games");
    const { db } = await import("@/db/client");
    const { games } = await import("@/db/schema");
    const { eq } = await import("drizzle-orm");

    const res = await saveGames([
      makeGame({
        sourceId: "game-primary-1",
        white: "RenamedPrimary",
        black: "Opp1",
      }),
    ]);
    expect(res.added).toBe(0);
    const [row] = await db.select().from(games).where(eq(games.sourceId, "game-primary-1"));
    expect(row.white).toBe("RenamedPrimary");

    // Restore name back to PrimaryUser
    await saveGames([
      makeGame({
        sourceId: "game-primary-1",
        white: "PrimaryUser",
        black: "Opp1",
      }),
    ]);
  });

  it("purges only the removed account's games and mistake cards while preserving other accounts and kept games", async () => {
    const { db } = await import("@/db/client");
    const { games, srsCards } = await import("@/db/schema");
    const { eq } = await import("drizzle-orm");
    const { saveGames } = await import("./games");
    const { accountGameCounts, removeConnectedAccount } = await import("./accounts");

    // Add a kept broadcast game mentioning AltAccount to verify it is never purged
    await saveGames([
      makeGame({
        sourceId: "broadcast:test-1",
        white: "AltAccount",
        black: "GM",
        result: "0-1",
        timeControl: "Rapid 15+10",
      }),
    ]);

    const [altGame] = await db.select().from(games).where(eq(games.sourceId, "game-alt-1"));
    const [primaryGame] = await db.select().from(games).where(eq(games.sourceId, "game-primary-1"));

    // Seed mistake SRS cards for both accounts
    const now = new Date();
    await db.insert(srsCards).values([
      {
        id: "card-alt-1",
        deck: "mistake",
        source: `game:${altGame.id}:4`,
        fen: "rnbqkbnr/pppppppp/8/8/3P4/8/PPP1PPPP/RNBQKBNR b KQkq - 0 1",
        positionKey: "alt-key",
        side: "white",
        uci: "c2c4",
        san: "c4",
        state: { due: now.toISOString(), stability: 1, difficulty: 5, reps: 0, lapses: 0, state: 0 },
        due: now,
        createdAt: now,
      },
      {
        id: "card-primary-1",
        deck: "mistake",
        source: `game:${primaryGame.id}:4`,
        fen: "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1",
        positionKey: "primary-key",
        side: "white",
        uci: "g1f3",
        san: "Nf3",
        state: { due: now.toISOString(), stability: 1, difficulty: 5, reps: 0, lapses: 0, state: 0 },
        due: now,
        createdAt: now,
      },
    ]);

    const countsBefore = await accountGameCounts();
    expect(countsBefore["chesscom:primaryuser"]).toBe(1);
    expect(countsBefore["chesscom:altaccount"]).toBe(1);

    const removed = await removeConnectedAccount("chesscom:altaccount", true);
    expect(removed.purged).toEqual({ deletedGames: 1, deletedCards: 1 });
    expect(removed.accounts.map((a) => a.id)).toEqual(["chesscom:primaryuser"]);

    const remainingGames = await db.select().from(games);
    expect(remainingGames.map((g) => g.sourceId).sort()).toEqual(["broadcast:test-1", "game-primary-1"]);

    const remainingCards = await db.select().from(srsCards);
    expect(remainingCards.map((c) => c.source)).toEqual([`game:${primaryGame.id}:4`]);
  });

  it("isolates buildProgress, resultStats, and myPage peak ratings by account so alt provisional games never hijack peak", async () => {
    const { saveGames } = await import("./games");
    const { resolveAccountFilter, upsertConnectedAccount } = await import("./accounts");
    const { buildProgress } = await import("./insights");
    const { resultStats } = await import("./results");
    const { myPage } = await import("./players");

    await upsertConnectedAccount({ site: "chesscom", username: "AltAccount", sitePlayerId: "999002" });

    // Seed 22 Blitz games for PrimaryUser peaking at 1178 and ending at 1004,
    // plus 5 provisional Blitz games for AltAccount peaking at 1341.
    const base = Date.now() - 30 * 86_400_000;
    const batch = [];
    for (let i = 0; i < 22; i++) {
      const rating = i === 10 ? 1178 : i === 21 ? 1004 : 980 + i * 5;
      batch.push(
        makeGame({
          sourceId: `primary-blitz-${i}`,
          white: "PrimaryUser",
          black: `OppP${i}`,
          whiteRating: rating,
          blackRating: 1000,
          timeControl: "Blitz 5+0",
          playedAt: new Date(base + i * 86_400_000),
        }),
      );
    }
    for (let i = 0; i < 5; i++) {
      batch.push(
        makeGame({
          sourceId: `alt-blitz-${i}`,
          white: "AltAccount",
          black: `OppA${i}`,
          whiteRating: i === 2 ? 1341 : 1200 + i * 20,
          blackRating: 1200,
          timeControl: "Blitz 5+0",
          playedAt: new Date(base + (23 + i) * 86_400_000),
        }),
      );
    }
    await saveGames(batch);

    // Default filter with 2 connected accounts selects Primary
    const def = await resolveAccountFilter();
    expect(def.param).toBe("chesscom:primaryuser");
    expect(def.account?.username).toBe("PrimaryUser");

    // Progress for Primary AND for "all" both isolate rating peak to Primary (1178, not 1341)
    const progPrimary = await buildProgress([], def.account);
    const blitzPrimary = progPrimary.ratings.find((r) => r.speed === "Blitz");
    expect(blitzPrimary?.peak).toBe(1178);
    expect(blitzPrimary?.now).toBe(1004);

    const progAll = await buildProgress([], null);
    expect(progAll.ratingAccount).toBe("PrimaryUser");
    expect(progAll.ratings.find((r) => r.speed === "Blitz")?.peak).toBe(1178);

    // Result stats cleanly scope to Primary vs Alt vs All
    const altFilter = await resolveAccountFilter("chesscom:altaccount");
    const resPrimary = await resultStats("all", def.account);
    const resAlt = await resultStats("all", altFilter.account);
    const resAll = await resultStats("all", null);
    expect(resPrimary.all.games).toBe(23); // 1 earlier + 22 seeded
    expect(resAlt.all.games).toBe(5);
    // resAll also includes the kept broadcast:test-1 row (playerColor = white)
    expect(resAll.all.games).toBeGreaterThanOrEqual(28);

    // Your Page (myPage) keeps peak isolated from Alt's provisional 1341
    const pagePrimary = await myPage(def.account);
    expect(pagePrimary.peak?.rating).toBe(1178);
    const pageAll = await myPage(null);
    expect(pageAll.peak?.rating).toBe(1178);
  });

  it("supports configurable scheduled sync intervals and computes due/nextSyncAt accurately", async () => {
    const { db } = await import("@/db/client");
    const { settings } = await import("@/db/schema");
    const { setSyncEnabled, setSyncInterval, syncStatus, DEFAULT_SYNC_INTERVAL_MINUTES } = await import("./sync");

    await setSyncEnabled(true);
    const initial = await syncStatus();
    expect(initial.intervalMinutes).toBe(DEFAULT_SYNC_INTERVAL_MINUTES);
    expect(initial.due).toBe(true);

    // Reject invalid interval
    await expect(setSyncInterval(7)).rejects.toThrow(/valid sync interval/i);

    // Set to 4 hours (240 min) and record a sync 2 hours ago
    await setSyncInterval(240);
    const now = Date.now();
    const twoHoursAgo = now - 120 * 60_000;
    const row = { key: "autoSync", value: { enabled: true, intervalMinutes: 240, lastSyncAt: twoHoursAgo, last: null }, updatedAt: new Date() };
    await db.insert(settings).values(row).onConflictDoUpdate({ target: settings.key, set: row });

    const at2h = await syncStatus(now);
    expect(at2h.intervalMinutes).toBe(240);
    expect(at2h.due).toBe(false);
    expect(at2h.nextSyncAt).toBe(twoHoursAgo + 240 * 60_000);

    const at4h = await syncStatus(twoHoursAgo + 240 * 60_000);
    expect(at4h.due).toBe(true);
  });
});

import { describe, expect, it } from "vitest";
import { START_FEN, replaySan } from "@/lib/chess/position";
import {
  type GameFact,
  type PlyFact,
  accuracyByPhase,
  baseSeconds,
  clocksFromPgn,
  conversion,
  mistakeTypes,
  openingResults,
  phaseOf,
  styleProfile,
  timeTrouble,
} from "./profile";

/** A game from SAN moves, with optional per-ply overrides. */
function game(id: string, sans: string[], opts: Partial<GameFact> & { at?: Record<number, Partial<PlyFact>> } = {}): GameFact {
  const played = replaySan(START_FEN, sans);
  let fen = START_FEN;
  const plies: PlyFact[] = played.map((m, i) => {
    const p: PlyFact = {
      mover: i % 2 === 0 ? "white" : "black",
      san: sans[i],
      uci: m.uci,
      fenBefore: fen,
      fenAfter: m.fen,
      loss: 0,
      cls: null,
      book: i < 4,
      whiteWin: 50,
      ...(opts.at?.[i] ?? {}),
    };
    fen = m.fen;
    return p;
  });
  return { id, title: id, you: "white", outcome: "draw", playedAt: null, baseSeconds: 180, lostOnTime: false, family: "Italian Game", ...opts, plies };
}

const ITALIAN = ["e4", "e5", "Nf3", "Nc6", "Bc4", "Bc5", "c3", "Nf6", "d3", "d6", "O-O", "O-O"];

describe("phases", () => {
  it("calls the first ten moves the opening and a bare board the endgame", () => {
    expect(phaseOf(START_FEN, 4)).toBe("opening");
    expect(phaseOf(START_FEN, 30)).toBe("middlegame");
    expect(phaseOf("4k3/8/8/8/8/8/4P3/4K3 w - - 0 1", 60)).toBe("endgame");
  });

  it("measures accuracy per phase from your non-book moves", () => {
    const g = game("a", ITALIAN, { at: { 4: { loss: 30 }, 6: { loss: 0 } } });
    const opening = accuracyByPhase([g]).find((p) => p.phase === "opening")!;
    expect(opening.moves).toBe(4); // white plies 4, 6, 8, 10
    expect(opening.accuracy).toBeLessThan(100);
  });
});

describe("mistake types", () => {
  it("groups your mistakes by motif, most frequent first, ignoring the opponent's", () => {
    const hang = { kind: "hangs", square: "c4", role: "bishop", byRole: "pawn", bySquare: "d5", movedPiece: true, undefended: true, lost: 3 } as const;
    const g = game("a", ITALIAN, {
      at: {
        4: { cls: "blunder", motifs: [hang] },
        6: { cls: "mistake", motifs: [hang] },
        8: { cls: "mistake", motifs: [{ kind: "missedMate", inMoves: 1, bestSan: "Qf7#" }] },
        5: { cls: "blunder", motifs: [hang] }, // Black's, not yours
      },
    });
    const t = mistakeTypes([g]);
    expect(t[0]).toMatchObject({ kind: "hangs", count: 2 });
    expect(t[1]).toMatchObject({ kind: "missedMate", count: 1 });
  });
});

describe("openings, conversion and clocks", () => {
  it("scores each opening family by colour", () => {
    const r = openingResults([game("a", ITALIAN, { outcome: "win" }), game("b", ITALIAN, { outcome: "loss" })]);
    expect(r).toEqual([{ family: "Italian Game", as: "white", games: 2, score: 50, afterOpening: null, gameId: "a" }]);
  });

  it("counts won positions thrown away and lost positions saved", () => {
    const win = game("a", ITALIAN, { outcome: "draw", at: { 10: { whiteWin: 90 } } });
    const save = game("b", ITALIAN, { outcome: "draw", at: { 11: { whiteWin: 10 } } });
    expect(conversion([win, save])).toEqual({ winning: 1, converted: 0, losing: 1, saved: 1 });
  });

  it("reads clocks and spots blunders made short of time", () => {
    const pgn = `[TimeControl "180+2"]\n\n1. e4 {[%clk 0:02:59.8]} 1... e5 {[%clk 0:00:12.5]}`;
    expect(clocksFromPgn(pgn)).toEqual([179.8, 12.5]);
    expect(baseSeconds(pgn)).toBe(180);
    const g = game("a", ITALIAN, { at: { 4: { cls: "blunder", clock: 9 }, 6: { cls: "blunder", clock: 120 } } });
    expect(timeTrouble([g])).toEqual({ gamesWithClock: 1, lostOnTime: 0, blunders: 2, blundersShortOfTime: 1 });
  });
});

describe("style", () => {
  it("needs enough games and reads early castling", () => {
    const games = Array.from({ length: 30 }, (_, i) => game(`g${i}`, ITALIAN));
    const s = styleProfile(games);
    expect(s.enough).toBe(true);
    expect(s.castledPct).toBe(100);
    expect(s.castleMove).toBe(6);
    expect(s.tendencies.some((t) => t.includes("castle early"))).toBe(true);
    expect(styleProfile(games.slice(0, 5)).enough).toBe(false);
  });
});

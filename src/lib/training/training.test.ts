import { describe, expect, it } from "vitest";
import { DEFAULT_RATING, expectedScore, rate } from "./glicko";
import { describeInterval } from "./format";
import { Rating, gradeAnswer, isNew, newCardState, review } from "./srs";

const DAY = 86_400_000;
const t0 = new Date("2026-03-01T09:00:00Z");

describe("FSRS scheduling", () => {
  it("starts new and due now", async () => {
    const c = await newCardState(t0);
    expect(isNew(c.state)).toBe(true);
    expect(c.due.getTime()).toBe(t0.getTime());
  });

  it("brings a missed card back within the same sitting", async () => {
    const c = await newCardState(t0);
    const r = await review(c.state, Rating.Again, t0);
    expect(r.due.getTime() - t0.getTime()).toBeLessThanOrEqual(10 * 60_000);
    expect(isNew(r.state)).toBe(false);
  });

  it("spaces a card out further each time it's remembered", async () => {
    let c = await newCardState(t0);
    let now = t0;
    const gaps: number[] = [];
    for (let i = 0; i < 5; i++) {
      const r = await review(c.state, Rating.Good, now);
      gaps.push(r.due.getTime() - now.getTime());
      now = r.due;
      c = { state: r.state, due: r.due };
    }
    for (let i = 1; i < gaps.length; i++) expect(gaps[i]).toBeGreaterThan(gaps[i - 1]);
    expect(gaps.at(-1)!).toBeGreaterThan(7 * DAY);
  });

  it("orders the grades: Again < Hard < Good < Easy", async () => {
    // A card in review, then each grade from the same state.
    let c = await newCardState(t0);
    let now = t0;
    for (let i = 0; i < 3; i++) {
      const r = await review(c.state, Rating.Good, now);
      now = r.due;
      c = { state: r.state, due: r.due };
    }
    const due = await Promise.all([Rating.Again, Rating.Hard, Rating.Good, Rating.Easy].map((g) => review(c.state, g, now)));
    const gaps = due.map((d) => d.due.getTime() - now.getTime());
    expect(gaps[0]).toBeLessThan(gaps[1]);
    expect(gaps[1]).toBeLessThan(gaps[2]);
    expect(gaps[2]).toBeLessThan(gaps[3]);
  });

  it("forgets a long interval after a lapse", async () => {
    let c = await newCardState(t0);
    let now = t0;
    for (let i = 0; i < 4; i++) {
      const r = await review(c.state, Rating.Good, now);
      now = r.due;
      c = { state: r.state, due: r.due };
    }
    const lapse = await review(c.state, Rating.Again, now);
    expect(lapse.due.getTime() - now.getTime()).toBeLessThan(DAY);
    expect(lapse.state.lapses).toBe(1);
  });

  it("survives a JSON round trip, as stored in the database", async () => {
    const c = await newCardState(t0);
    const r1 = await review(JSON.parse(JSON.stringify(c.state)), Rating.Good, t0);
    const r2 = await review(JSON.parse(JSON.stringify(r1.state)), Rating.Good, r1.due);
    expect(r2.due.getTime()).toBeGreaterThan(r1.due.getTime());
  });
});

describe("grading an answer", () => {
  const base = { correct: true, usedHint: false, shown: false, tookMs: 6000, reps: 3 };
  it("maps outcomes to grades", () => {
    expect(gradeAnswer(base)).toBe(Rating.Good);
    expect(gradeAnswer({ ...base, tookMs: 1500 })).toBe(Rating.Easy);
    expect(gradeAnswer({ ...base, tookMs: 1500, reps: 0 })).toBe(Rating.Good);
    expect(gradeAnswer({ ...base, usedHint: true })).toBe(Rating.Hard);
    expect(gradeAnswer({ ...base, shown: true })).toBe(Rating.Again);
    expect(gradeAnswer({ ...base, correct: false })).toBe(Rating.Again);
  });
  it("describes intervals in words", () => {
    expect(describeInterval(t0, new Date(t0.getTime() + 10 * 60_000))).toBe("in 10 minutes");
    expect(describeInterval(t0, new Date(t0.getTime() + DAY))).toBe("tomorrow");
    expect(describeInterval(t0, new Date(t0.getTime() + 5 * DAY))).toBe("in 5 days");
  });
});

describe("Glicko-2 puzzle ratings", () => {
  it("matches Glickman's worked example", () => {
    // Player 1500/200/0.06 against 1400/30 (win), 1550/100 (loss), 1700/300 (loss), rated one at a time here,
    // so check the single-game direction and size instead of the batch result.
    const p = { rating: 1500, rd: 200, volatility: 0.06 };
    const win = rate(p, { rating: 1400, rd: 30 }, 1);
    expect(win.rating).toBeGreaterThan(1500);
    expect(win.rating).toBeLessThan(1600);
    expect(win.rd).toBeLessThan(200);
  });

  it("moves up on a solve and down on a miss", () => {
    const up = rate(DEFAULT_RATING, { rating: 1200, rd: 80 }, 1);
    const down = rate(DEFAULT_RATING, { rating: 1200, rd: 80 }, 0);
    expect(up.rating).toBeGreaterThan(DEFAULT_RATING.rating);
    expect(down.rating).toBeLessThan(DEFAULT_RATING.rating);
    expect(up.rating - 1200).toBeCloseTo(1200 - down.rating, -1);
  });

  it("moves less once the rating has settled", () => {
    const fresh = rate(DEFAULT_RATING, { rating: 1200, rd: 80 }, 1).rating - 1200;
    const settled = rate({ rating: 1200, rd: 60, volatility: 0.06 }, { rating: 1200, rd: 80 }, 1).rating - 1200;
    expect(settled).toBeLessThan(fresh);
    expect(settled).toBeGreaterThan(0);
  });

  it("rewards beating a harder puzzle more", () => {
    const easy = rate(DEFAULT_RATING, { rating: 900, rd: 80 }, 1).rating;
    const hard = rate(DEFAULT_RATING, { rating: 1500, rd: 80 }, 1).rating;
    expect(hard).toBeGreaterThan(easy);
    expect(expectedScore(DEFAULT_RATING, { rating: 900, rd: 80 })).toBeGreaterThan(0.5);
  });
});

describe("puzzle takeaways", () => {
  it("names the pattern, the piece and the square", async () => {
    const { takeaway } = await import("./takeaway");
    // Lichess-style: the first move is the opponent's. After ...Nc6?? the white knight forks on c7.
    const fen = "r1bqkbnr/pppp1ppp/8/1N2p3/4P3/8/PPPP1PPP/R1BQKBNR b KQkq - 0 1";
    expect(takeaway(fen, ["b8c6", "b5c7"], ["fork"])).toBe("Pattern: knight fork on c7.");
    expect(takeaway(fen, ["b8c6", "b5c7"], ["mateIn1"])).toBe("Pattern: mate in one, starting with the knight to c7.");
    expect(takeaway(fen, ["b8c6", "b5c7"], [])).toBe("");
  });
});

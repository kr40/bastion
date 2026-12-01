import { describe, expect, it } from "vitest";
import { type EventGame, crosstable } from "./crosstable";

let id = 0;
const g = (white: string, black: string, result: string, round: string | null = null, we = 2600, be = 2600): EventGame => ({
  db: 1,
  id: ++id,
  white,
  black,
  whiteElo: we,
  blackElo: be,
  whiteTitle: "GM",
  blackTitle: "GM",
  result,
  round,
  date: "2026.01.01",
});

describe("cross-tables", () => {
  it("builds a round robin with standings and Sonneborn-Berger", () => {
    const t = crosstable([
      g("Anna", "Ben", "1-0", "1"),
      g("Cara", "Dan", "1/2-1/2", "1"),
      g("Ben", "Cara", "1-0", "2"),
      g("Dan", "Anna", "1/2-1/2", "2"),
      g("Anna", "Cara", "1-0", "3"),
      g("Ben", "Dan", "0-1", "3"),
    ]);
    expect(t.kind).toBe("round-robin");
    expect(t.standings.map((s) => [s.rank, s.name, s.points])).toEqual([
      [1, "Anna", 2.5],
      [2, "Dan", 2],
      [3, "Ben", 1],
      [4, "Cara", 0.5],
    ]);
    // Anna: beat Ben (1) and Cara (0.5), drew Dan (half of 2) = 2.5.
    expect(t.standings[0].sb).toBe(2.5);
    expect(t.cells[0]).toEqual(["", "½", "1", "1"]);
    expect(t.cells[1][0]).toBe("½");
    expect(t.standings[0].performance).toBe(2600 + Math.round(400 * 2 / 3));
  });

  it("keeps a playoff after the last round out of the standings", () => {
    const players = ["P1", "P2", "P3", "P4", "P5", "P6"];
    const games: EventGame[] = [];
    // Circle-method round robin: 5 rounds of 3 boards, every game drawn.
    const ring = [...players];
    for (let r = 1; r <= 5; r++) {
      for (let b = 0; b < 3; b++) games.push(g(ring[b], ring[5 - b], "1/2-1/2", `${r}.${b + 1}`));
      ring.splice(1, 0, ring.pop()!);
    }
    games.push(g("P1", "P2", "1-0", "6.1"));
    const t = crosstable(games);
    expect(t.kind).toBe("round-robin");
    expect(t.playoff.map((x) => x.round)).toEqual(["6.1"]);
    expect(t.standings.every((s) => s.points === 2.5 && s.games === 5)).toBe(true);
  });

  it("falls back to a Swiss table when not everyone met, ignoring unfinished games", () => {
    const t = crosstable([
      g("A", "B", "1-0", "1.1"),
      g("C", "D", "0-1", "1.2"),
      g("A", "D", "1/2-1/2", "2.1"),
      g("B", "C", "1-0", "2.2"),
      g("A", "C", "*", "3.1"),
    ]);
    expect(t.kind).toBe("swiss");
    expect(t.roundCount).toBe(2);
    expect(t.standings.map((s) => s.name)).toEqual(["A", "D", "B", "C"]);
    expect(t.rounds[0]).toEqual([
      { round: 1, opponent: 3, colour: "w", score: 1 },
      { round: 2, opponent: 2, colour: "w", score: 0.5 },
    ]);
  });
});

describe("knockouts and team events (PLAN-3 phase 31)", () => {
  it("shows a knockout as rounds of matches, with who went through", () => {
    const t = crosstable([
      // Round 1: four two-game matches; Ben and Dan go through after a tiebreak.
      g("Anna", "Ben", "1-0", "1.1"),
      g("Ben", "Anna", "1-0", "1.2"),
      g("Anna", "Ben", "0-1", "1.3"),
      g("Cara", "Dan", "1/2-1/2", "1.1"),
      g("Dan", "Cara", "1-0", "1.2"),
      g("Eve", "Fay", "1-0", "1.1"),
      g("Fay", "Eve", "1/2-1/2", "1.2"),
      g("Gus", "Hal", "0-1", "1.1"),
      g("Hal", "Gus", "1/2-1/2", "1.2"),
      // Semi-finals.
      g("Ben", "Dan", "1-0", "2.1"),
      g("Dan", "Ben", "1/2-1/2", "2.2"),
      g("Eve", "Hal", "1/2-1/2", "2.1"),
      g("Hal", "Eve", "0-1", "2.2"),
      // Final.
      g("Ben", "Eve", "1/2-1/2", "3.1"),
      g("Eve", "Ben", "0-1", "3.2"),
    ]);
    expect(t.kind).toBe("knockout");
    expect(t.knockout!.map((r) => r.matches.length)).toEqual([4, 2, 1]);
    expect(t.knockout![0].matches.find((m) => m.a === "Anna")).toMatchObject({ b: "Ben", aScore: 1, bScore: 2, games: 3, winner: "Ben" });
    expect(t.knockout![2].matches[0]).toMatchObject({ a: "Ben", b: "Eve", aScore: 1.5, bScore: 0.5, winner: "Ben" });
    // Every game counts towards each player's score (no playoff split).
    expect(t.playoff).toEqual([]);
    expect(t.standings[0].name).toBe("Ben");
  });

  it("lets seeds join in a later round", () => {
    const t = crosstable([
      g("A", "B", "1-0", "1.1"),
      g("C", "D", "0-1", "1.1"),
      g("E", "F", "1-0", "1.1"),
      g("G", "H", "1-0", "1.1"),
      // Round 2: the four winners and four seeds who had byes.
      g("A", "S1", "1-0", "2.1"),
      g("D", "S2", "0-1", "2.1"),
      g("E", "S3", "1-0", "2.1"),
      g("G", "S4", "1/2-1/2", "2.1"),
      g("S4", "G", "1-0", "2.2"),
      // Semi-finals and final.
      g("A", "S2", "1-0", "3.1"),
      g("E", "S4", "0-1", "3.1"),
      g("A", "S4", "1-0", "4.1"),
    ]);
    expect(t.knockout!.map((r) => r.matches.length)).toEqual([4, 4, 2, 1]);
  });

  it("doesn't take a Swiss for a knockout", () => {
    const t = crosstable([g("A", "B", "1-0", "1"), g("C", "D", "1-0", "1"), g("A", "C", "1-0", "2"), g("B", "D", "1-0", "2"), g("A", "D", "1-0", "3"), g("B", "C", "1-0", "3")]);
    expect(t.kind).not.toBe("knockout");
  });

  it("marks team events by name and keeps individual scores", () => {
    const t = crosstable([g("A", "B", "1-0", "1.1"), g("C", "D", "1/2-1/2", "1.2"), g("A", "C", "1-0", "2.1"), g("B", "D", "0-1", "2.2")], { name: "Chess Olympiad" });
    expect(t.team).toBe(true);
    expect(t.kind).not.toBe("knockout");
    expect(t.standings.find((s) => s.name === "A")?.points).toBe(2);
    expect(crosstable([g("A", "B", "1-0", "1")], { name: "Tata Steel Masters" }).team).toBe(false);
  });
});

describe("knockouts with messy round labels", () => {
  it("finds the rounds from the dates when the labels can't be trusted", () => {
    const d = (white: string, black: string, result: string, round: string, date: string): EventGame => ({ ...g(white, black, result, round), date });
    const t = crosstable([
      d("A", "B", "1-0", "1.1", "2023.07.30"),
      d("B", "A", "1/2-1/2", "12", "2023.07.31"),
      d("C", "D", "0-1", "1.2", "2023.07.30"),
      d("D", "C", "1/2-1/2", "12", "2023.07.31"),
      d("E", "F", "1/2-1/2", "1.3", "2023.07.30"),
      d("F", "E", "1/2-1/2", "12", "2023.07.31"),
      d("E", "F", "1-0", "13", "2023.08.01"),
      d("G", "H", "1-0", "1.4", "2023.07.30"),
      d("H", "G", "0-1", "12", "2023.07.31"),
      d("A", "D", "1-0", "21", "2023.08.02"),
      d("D", "A", "1/2-1/2", "22", "2023.08.03"),
      d("E", "G", "0-1", "21", "2023.08.02"),
      d("G", "E", "1/2-1/2", "22", "2023.08.03"),
      d("A", "G", "1/2-1/2", "31", "2023.08.05"),
      d("G", "A", "0-1", "32", "2023.08.06"),
    ]);
    expect(t.kind).toBe("knockout");
    expect(t.knockout!.map((r) => r.matches.length)).toEqual([4, 2, 1]);
    expect(t.knockout![0].matches.find((m) => m.a === "E")).toMatchObject({ games: 3, winner: "E" });
    expect(t.knockout![2].matches[0].winner).toBe("A");
  });
});

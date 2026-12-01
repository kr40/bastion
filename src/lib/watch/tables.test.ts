import { describe, expect, it } from "vitest";
import { type ResultGame, type ResultPlayer, type ResultRound, bracket, crossTable, kindOf, metCells, scoreText, stageOf, teamTable } from "./tables";

const p = (name: string, rating = 2500, team: string | null = null): ResultPlayer => ({ name, title: "GM", rating, fed: "IND", team });
let n = 0;
const g = (white: ResultPlayer, black: ResultPlayer, status: string): ResultGame => ({ id: `g${n++}`, white, black, status });
const round = (name: string, games: ResultGame[], finished = true): ResultRound => ({ id: name.replace(/\W/g, ""), name, finished, ongoing: !finished, games });

describe("the crosstable", () => {
  const [a, b, c, d] = [p("A", 2700), p("B", 2600), p("C", 2500), p("D", 2400)];
  const rounds = [round("Round 1", [g(a, b, "1-0"), g(c, d, "1/2-1/2")]), round("Round 2", [g(c, a, "0-1"), g(b, d, "1-0")]), round("Round 3", [g(a, d, "*"), g(b, c, "½-½")], false)];
  const t = crossTable(rounds);

  it("puts the players in order of their points and counts only finished games", () => {
    expect(t.rows.map((r) => [r.player.name, r.score, r.played])).toEqual([
      ["A", 2, 2],
      ["B", 1.5, 3],
      ["C", 1, 3],
      ["D", 0.5, 2],
    ]);
  });

  it("says, for each round, the colour, the opponent's place and the point", () => {
    expect(t.rows[0].rounds.map((cells) => cells.map((x) => [x.colour, x.opponent, x.points]))).toEqual([[["white", 1, 1]], [["black", 2, 1]], [["white", 3, null]]]);
    expect(t.rows[3].rounds[0][0]).toMatchObject({ colour: "black", opponent: 2, points: 0.5 });
  });

  it("knows a small field where everyone meets everyone, and finds the games of a pair", () => {
    expect(t.allPlayAll).toBe(true);
    expect(metCells(t, 1, 0).map((x) => [x.colour, x.points])).toEqual([["black", 0]]);
    expect(metCells(t, 0, 0)).toEqual([]);
  });

  it("does not call a big Swiss all-play-all", () => {
    const many = Array.from({ length: 40 }, (_, i) => p(`P${i}`, 2000 + i));
    const swiss = [round("Round 1", Array.from({ length: 20 }, (_, i) => g(many[i], many[39 - i], "1-0")))];
    expect(crossTable(swiss).allPlayAll).toBe(false);
  });
});

describe("a team event", () => {
  const [x1, x2, y1, y2, z1, z2] = [p("X1", 2600, "Xavier"), p("X2", 2500, "Xavier"), p("Y1", 2600, "Yoke"), p("Y2", 2500, "Yoke"), p("Z1", 2600, "Zeal"), p("Z2", 2500, "Zeal")];
  const t = teamTable([round("Round 1", [g(x1, y1, "1-0"), g(y2, x2, "1/2-1/2")]), round("Round 2", [g(z1, x1, "1/2-1/2"), g(x2, z2, "1/2-1/2")]), round("Round 3", [g(y1, z1, "1-0"), g(z2, y2, "*")], false)])!;

  it("adds the boards of a match up for each team", () => {
    expect(t.matches.map((m) => [m.round, m.a, m.aPoints, m.bPoints, m.b, m.done, m.boards])).toEqual([
      ["Round 1", "Xavier", 1.5, 0.5, "Yoke", 2, 2],
      ["Round 2", "Xavier", 1, 1, "Zeal", 2, 2],
      ["Round 3", "Yoke", 1, 0, "Zeal", 1, 2],
    ]);
  });

  it("ranks the teams by match points, counting a match only when every board is done", () => {
    expect(t.teams.map((r) => [r.team, r.played, r.matchPoints, r.boardPoints])).toEqual([
      ["Xavier", 2, 3, 2.5],
      ["Zeal", 1, 1, 1],
      ["Yoke", 1, 0, 1.5],
    ]);
  });

  it("is nothing for an event without teams", () => {
    expect(teamTable([round("Round 1", [g(p("A"), p("B"), "1-0")])])).toBeNull();
  });
});

describe("a knockout", () => {
  const [a, b, c, d, e, f, h, i] = "ABCDEFHI".split("").map((x) => p(x));
  const rounds = [
    round("Quarterfinals | Game 1", [g(a, b, "1-0"), g(c, d, "1/2-1/2"), g(e, f, "0-1"), g(h, i, "1/2-1/2")]),
    round("Quarterfinals | Game 2", [g(b, a, "1/2-1/2"), g(d, c, "1/2-1/2"), g(f, e, "1-0"), g(i, h, "0-1")]),
    round("Quarterfinals | Armageddon", [g(c, d, "0-1")]),
    round("Semifinals | Game 1", [g(h, f, "1-0"), g(a, d, "1/2-1/2")]),
    round("Semifinals | Game 2", [g(f, h, "1/2-1/2"), g(d, a, "0-1")]),
    round("Finals | Game 1", [g(a, h, "*")], false),
  ];
  const stages = bracket(rounds)!;

  it("names a stage by what its rounds share", () => {
    expect(stageOf("Quarterfinals | Armageddon")).toBe("Quarterfinals");
    expect(stageOf("Round 2.1")).toBe("Round 2");
    expect(stageOf("Semi-final tiebreaks")).toBe("Semi-final");
    expect(stages.map((s) => [s.name, s.matches.length])).toEqual([
      ["Quarterfinals", 4],
      ["Semifinals", 2],
      ["Finals", 1],
    ]);
  });

  it("adds a match's games up and says who went through", () => {
    const cd = stages[0].matches.find((m) => m.a.name === "C")!;
    expect([cd.aPoints, cd.bPoints, cd.winner, cd.games.length]).toEqual([1, 2, "b", 3]);
    expect(stages[2].matches[0].winner).toBeNull();
  });

  it("puts a match beside the two that fed it", () => {
    // The final is A against H: A's half of the tree first, then H's.
    expect(stages[1].matches.map((m) => `${m.a.name}${m.b.name}`)).toEqual(["AD", "HF"]);
    expect(stages[0].matches.map((m) => `${m.a.name}${m.b.name}`)).toEqual(["AB", "CD", "HI", "EF"]);
  });

  it("is not made of the rounds of a league", () => {
    expect(bracket([round("Round 1", [g(a, b, "1-0"), g(c, d, "1-0")]), round("Round 2", [g(a, c, "1-0"), g(b, d, "1-0")])])).toBeNull();
  });

  it("goes by what the broadcast calls the format first", () => {
    expect(kindOf("8-player Knockout", [])).toBe("knockout");
    expect(kindOf("10-player round-robin", [])).toBe("all-play-all");
    expect(kindOf("9-round Swiss", [])).toBe("swiss");
    expect(kindOf("Match", [])).toBe("match");
    expect(kindOf(null, rounds)).toBe("knockout");
  });
});

describe("a score in writing", () => {
  it("uses the half sign", () => {
    expect([0, 0.5, 1, 3.5, 7].map(scoreText)).toEqual(["0", "½", "1", "3½", "7"]);
  });
});

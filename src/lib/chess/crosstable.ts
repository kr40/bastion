/** Standings and a cross-table for one tournament, from its games. */

export interface EventGame {
  db: number;
  id: number;
  white: string;
  black: string;
  whiteElo: number | null;
  blackElo: number | null;
  whiteTitle: string | null;
  blackTitle: string | null;
  result: string;
  round: string | null;
  date: string;
}

export interface Standing {
  rank: number;
  name: string;
  title: string | null;
  rating: number | null;
  points: number;
  games: number;
  wins: number;
  draws: number;
  losses: number;
  /** Sonneborn-Berger: the points of each opponent you beat, plus half of each you drew with. */
  sb: number;
  /** Average opponent rating plus 400 × (wins − losses) / games, when ratings are known. */
  performance: number | null;
}

export interface SwissCell {
  round: number;
  /** Rank of the opponent in the final standings. */
  opponent: number;
  colour: "w" | "b";
  score: number;
}

/** One match of a knockout round: two players, their games, and who went through. */
export interface KnockoutMatch {
  a: string;
  b: string;
  aScore: number;
  bScore: number;
  games: number;
  /** Who played in the next round (or won on points in the last); null when level with no next round. */
  winner: string | null;
  /** The match between the losing semi-finalists. */
  third?: boolean;
}

export interface KnockoutRound {
  round: number;
  matches: KnockoutMatch[];
}

export interface Crosstable {
  kind: "round-robin" | "swiss" | "knockout";
  /** Knockout (PLAN-3 phase 31): matches round by round. */
  knockout?: KnockoutRound[];
  /** The name says it's a team event (an Olympiad, a league): the games carry no team names, so scores are individual. */
  team?: boolean;
  standings: Standing[];
  /** Round robin: cells[i][j] is player i's results against player j ("1", "½", "0", several for double rounds). */
  cells: string[][];
  /** Swiss: each player's games round by round, in standings order. */
  rounds: SwissCell[][];
  roundCount: number;
  /** Games after the last full round with far fewer boards (a playoff or tiebreak): not counted above. */
  playoff: EventGame[];
}

/**
 * Splits off a playoff: trailing rounds with fewer than half the usual number
 * of boards, after at least four full rounds.
 */
export function splitPlayoff(games: EventGame[]): { main: EventGame[]; playoff: EventGame[] } {
  const boards = new Map<number, number>();
  let numbered = 0;
  for (const g of games) {
    const r = roundOf(g.round);
    if (r === null) continue;
    numbered++;
    boards.set(r, (boards.get(r) ?? 0) + 1);
  }
  if (numbered < games.length * 0.8 || boards.size < 5) return { main: games, playoff: [] };
  const counts = [...boards.values()].sort((a, b) => a - b);
  const median = counts[Math.floor(counts.length / 2)];
  const rounds = [...boards.keys()].sort((a, b) => a - b);
  let last = rounds.length - 1;
  while (last > 0 && boards.get(rounds[last])! < median / 2) last--;
  if (last === rounds.length - 1 || last + 1 < 4) return { main: games, playoff: [] };
  const cut = rounds[last];
  return {
    main: games.filter((g) => (roundOf(g.round) ?? 0) <= cut),
    playoff: games.filter((g) => (roundOf(g.round) ?? 0) > cut),
  };
}

const score = (result: string, white: boolean): number | null => {
  if (result === "1-0") return white ? 1 : 0;
  if (result === "0-1") return white ? 0 : 1;
  if (result === "1/2-1/2") return 0.5;
  return null;
};
const mark = (s: number) => (s === 1 ? "1" : s === 0 ? "0" : "½");
const roundOf = (r: string | null) => {
  const n = Number.parseInt((r ?? "").split(".")[0], 10);
  return Number.isFinite(n) && n > 0 ? n : null;
};

/** Event names that mean a team competition. */
export const TEAM_EVENT = /olympiad|team|league|liga|bundesliga|club cup|mannschaft|4ncl|top 12|top12|ch-teams|clubs/i;

/**
 * A knockout: in every round each player meets one opponent only (a match of
 * one or more games), at most one player of each match plays on, and most
 * matches send exactly one through. Seeds may join in a later round (byes).
 * Returns null when the games don't fit that shape.
 */
export function knockoutRounds(games: EventGame[]): KnockoutRound[] | null {
  return knockoutByRound(games) ?? knockoutByDate(games);
}

/** Days since an epoch for a "yyyy.mm.dd" date, or null when any part is unknown. */
const dayOf = (d: string): number | null => {
  const m = d.match(/^(\d{4})\.(\d{2})\.(\d{2})$/);
  return m ? Math.floor(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / 86_400_000) : null;
};

/**
 * The same shape found without trusting round labels (some databases number
 * knockout rounds inconsistently): each pair's games form a match, matches
 * starting within a day of each other form a round, and nobody plays on after
 * losing a match.
 */
export function knockoutByDate(games: EventGame[]): KnockoutRound[] | null {
  const dated = games.map((g) => ({ g, day: dayOf(g.date) }));
  if (dated.some((x) => x.day === null)) return null;
  const pairs = new Map<string, { a: string; b: string; games: { g: EventGame; day: number }[] }>();
  for (const x of dated) {
    const [a, b] = [x.g.white, x.g.black].sort();
    const key = `${a}\u0000${b}`;
    const p = pairs.get(key) ?? { a, b, games: [] };
    p.games.push({ g: x.g, day: x.day! });
    pairs.set(key, p);
  }
  const list = [...pairs.values()];
  // Mostly multi-game matches (a Swiss or round robin pairs players once, or twice far apart).
  if (list.length < 3 || list.filter((p) => p.games.length >= 2).length < list.length * 0.6) return null;
  const matches = list.map((p) => {
    const days = p.games.map((x) => x.day);
    let aScore = 0;
    let bScore = 0;
    for (const { g } of p.games) {
      const sc = score(g.result, g.white === p.a);
      if (sc === null) continue;
      aScore += sc;
      bScore += 1 - sc;
    }
    return { a: p.a, b: p.b, aScore, bScore, games: p.games.length, winner: null as string | null, start: Math.min(...days), end: Math.max(...days) };
  });
  // A match lasts a few days at most.
  if (matches.some((m) => m.end - m.start > 6)) return null;
  // Rounds: matches by start date, a new round when the start moves on by more than a day.
  matches.sort((x, y) => x.start - y.start);
  const rounds: (typeof matches)[] = [];
  for (const m of matches) {
    const cur = rounds.at(-1);
    if (cur && m.start - cur[0].start <= 1) cur.push(m);
    else rounds.push([m]);
  }
  if (rounds.length < 2 || rounds[0].length < 2) return null;
  // A final round of two matches after two semi-finals: the final, and the match for third place between the semi-final losers.
  let third: (typeof matches)[number] | null = null;
  if (rounds.length >= 3 && rounds.at(-1)!.length === 2 && rounds.at(-2)!.length === 2) {
    const winners = rounds.at(-2)!.map((m) => (m.aScore > m.bScore ? m.a : m.bScore > m.aScore ? m.b : null));
    if (winners.includes(null)) return null;
    third = rounds.at(-1)!.find((m) => !winners.includes(m.a) && !winners.includes(m.b)) ?? null;
    if (!third) return null;
  }
  // Each player once per round; a player never plays again after a match they didn't go through.
  const lastRound = new Map<string, number>();
  for (let i = 0; i < rounds.length; i++) {
    const seen = new Set<string>();
    for (const m of rounds[i]) {
      if (m === third) continue;
      for (const p of [m.a, m.b]) {
        if (seen.has(p)) return null;
        seen.add(p);
        lastRound.set(p, i);
      }
    }
  }
  for (let i = 0; i + 1 < rounds.length; i++) {
    let through = 0;
    for (const m of rounds[i]) {
      const on = [m.a, m.b].filter((p) => lastRound.get(p)! > i);
      if (on.length === 2) return null;
      through += on.length;
      m.winner = on[0] ?? null;
    }
    if (through < rounds[i].length * 0.7) return null;
  }
  for (const m of rounds.at(-1)!) m.winner = m.aScore > m.bScore ? m.a : m.bScore > m.aScore ? m.b : null;
  return rounds.map((r, i) => ({
    round: i + 1,
    matches: r
      .map((m) => ({ a: m.a, b: m.b, aScore: m.aScore, bScore: m.bScore, games: m.games, winner: m.winner, ...(m === third ? { third: true } : {}) }))
      .sort((x, y) => Number(!!x.third) - Number(!!y.third) || x.a.localeCompare(y.a)),
  }));
}

function knockoutByRound(games: EventGame[]): KnockoutRound[] | null {
  const byRound = new Map<number, EventGame[]>();
  for (const g of games) {
    const r = roundOf(g.round);
    if (r === null) return null;
    byRound.set(r, [...(byRound.get(r) ?? []), g]);
  }
  if (byRound.size < 2) return null;
  const rounds = [...byRound.keys()].sort((a, b) => a - b);
  const out: KnockoutRound[] = [];
  let prevCount = Infinity;
  for (const r of rounds) {
    const opp = new Map<string, string>();
    for (const g of byRound.get(r)!) {
      for (const [p, o] of [
        [g.white, g.black],
        [g.black, g.white],
      ]) {
        const known = opp.get(p);
        if (known && known !== o) return null;
        opp.set(p, o);
      }
    }
    if (opp.size > prevCount) return null;
    prevCount = opp.size;
    const matches = new Map<string, KnockoutMatch>();
    for (const g of byRound.get(r)!) {
      const [a, b] = [g.white, g.black].sort();
      const key = `${a}\u0000${b}`;
      const m = matches.get(key) ?? { a, b, aScore: 0, bScore: 0, games: 0, winner: null };
      const s = score(g.result, g.white === a);
      if (s !== null) {
        m.aScore += s;
        m.bScore += 1 - s;
      }
      m.games++;
      matches.set(key, m);
    }
    out.push({ round: r, matches: [...matches.values()] });
  }
  if (out.length < 2 || out[0].matches.length < 2) return null;
  // From each match at most one player continues, and most matches send one through.
  for (let i = 0; i + 1 < out.length; i++) {
    const next = new Set(out[i + 1].matches.flatMap((m) => [m.a, m.b]));
    let through = 0;
    for (const m of out[i].matches) {
      const n = (next.has(m.a) ? 1 : 0) + (next.has(m.b) ? 1 : 0);
      if (n === 2) return null;
      through += n;
    }
    if (through < out[i].matches.length * 0.7) return null;
  }
  // Who went through: whoever played the next round; in the last round, the higher score.
  out.forEach((round, i) => {
    const next = out[i + 1] ? new Set(out[i + 1].matches.flatMap((m) => [m.a, m.b])) : null;
    for (const m of round.matches) {
      if (next) m.winner = next.has(m.a) ? m.a : next.has(m.b) ? m.b : null;
      else m.winner = m.aScore > m.bScore ? m.a : m.bScore > m.aScore ? m.b : null;
    }
    round.matches.sort((x, y) => x.a.localeCompare(y.a));
  });
  return out;
}

export function crosstable(all: EventGame[], opts: { name?: string } = {}): Crosstable {
  const team = !!opts.name && TEAM_EVENT.test(opts.name);
  const knockout = team ? null : knockoutRounds(all);
  const { main: games, playoff } = knockout ? { main: all, playoff: [] as EventGame[] } : splitPlayoff(all);
  interface P {
    name: string;
    title: string | null;
    ratings: number[];
    games: { opp: string; score: number; white: boolean; round: number | null }[];
  }
  const players = new Map<string, P>();
  const get = (name: string) => {
    let p = players.get(name);
    if (!p) players.set(name, (p = { name, title: null, ratings: [], games: [] }));
    return p;
  };
  for (const g of games) {
    const w = get(g.white);
    const b = get(g.black);
    if (g.whiteTitle) w.title = g.whiteTitle;
    if (g.blackTitle) b.title = g.blackTitle;
    if (g.whiteElo) w.ratings.push(g.whiteElo);
    if (g.blackElo) b.ratings.push(g.blackElo);
    const s = score(g.result, true);
    if (s === null) continue;
    const round = roundOf(g.round);
    w.games.push({ opp: g.black, score: s, white: true, round });
    b.games.push({ opp: g.white, score: 1 - s, white: false, round });
  }
  const points = new Map([...players.values()].map((p) => [p.name, p.games.reduce((n, x) => n + x.score, 0)]));
  // A player's rating: the one they had most often in the event.
  const ratingOf = (p: P) => {
    if (!p.ratings.length) return null;
    const count = new Map<number, number>();
    for (const r of p.ratings) count.set(r, (count.get(r) ?? 0) + 1);
    return [...count.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0][0];
  };
  const rows = [...players.values()].map((p) => {
    const pts = points.get(p.name)!;
    const sb = p.games.reduce((n, x) => n + x.score * points.get(x.opp)!, 0);
    const oppRatings = p.games.map((x) => ratingOf(players.get(x.opp)!)).filter((r): r is number => r !== null);
    const wins = p.games.filter((x) => x.score === 1).length;
    const losses = p.games.filter((x) => x.score === 0).length;
    const n = p.games.length;
    const performance = n && oppRatings.length === n ? Math.round(oppRatings.reduce((a, b) => a + b, 0) / n + (400 * (wins - losses)) / n) : null;
    return { name: p.name, title: p.title, rating: ratingOf(p), points: pts, games: n, wins, draws: n - wins - losses, losses, sb, performance, rank: 0 };
  });
  rows.sort((a, b) => b.points - a.points || b.sb - a.sb || b.wins - a.wins || a.name.localeCompare(b.name));
  rows.forEach((r, i) => {
    const prev = rows[i - 1];
    r.rank = prev && prev.points === r.points && prev.sb === r.sb ? prev.rank : i + 1;
  });
  const index = new Map(rows.map((r, i) => [r.name, i]));

  // Round robin when everyone met everyone (once or more) and the table stays readable.
  const n = rows.length;
  const pairs = new Set<string>();
  for (const p of players.values()) for (const x of p.games) pairs.add([p.name, x.opp].sort().join("\u0000"));
  const roundRobin = n >= 3 && n <= 24 && pairs.size === (n * (n - 1)) / 2;

  const cells: string[][] = roundRobin ? rows.map(() => rows.map(() => "")) : [];
  const rounds: SwissCell[][] = roundRobin ? [] : rows.map(() => []);
  let roundCount = 0;
  for (const r of rows) {
    const p = players.get(r.name)!;
    const i = index.get(r.name)!;
    p.games.forEach((x, k) => {
      const j = index.get(x.opp)!;
      if (roundRobin) cells[i][j] += mark(x.score);
      else {
        const round = x.round ?? k + 1;
        roundCount = Math.max(roundCount, round);
        rounds[i].push({ round, opponent: j + 1, colour: x.white ? "w" : "b", score: x.score });
      }
    });
    if (!roundRobin) rounds[i].sort((a, b) => a.round - b.round);
  }
  if (roundRobin) roundCount = Math.max(0, ...rows.map((r) => r.games));
  if (knockout) return { kind: "knockout", knockout, standings: rows, cells: [], rounds: [], roundCount: knockout.length, playoff: [] };
  return { kind: roundRobin ? "round-robin" : "swiss", standings: rows, cells, rounds, roundCount, playoff, team };
}

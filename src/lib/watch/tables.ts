/**
 * An event's results turned into the tables people look for (Watch, an event's tabs): the crosstable,
 * the teams' table and matches, and the tree of a knockout. Everything here is worked out from the
 * games of the event's rounds as the broadcast gives them, so it is right for any event that has them.
 */

export interface ResultPlayer {
  name: string;
  title: string | null;
  rating: number | null;
  fed: string | null;
  team: string | null;
}

export interface ResultGame {
  id: string;
  white: ResultPlayer;
  black: ResultPlayer;
  /** "1-0", "0-1", "1/2-1/2" (or with the half sign), "*" for a game not finished. */
  status: string;
}

export interface ResultRound {
  id: string;
  name: string;
  finished: boolean;
  ongoing: boolean;
  games: ResultGame[];
}

/** White's and Black's points for a finished game; null while it is being played or was not played. */
export function pointsOf(status: string): [number, number] | null {
  if (status === "1-0") return [1, 0];
  if (status === "0-1") return [0, 1];
  if (status === "1/2-1/2" || status === "½-½") return [0.5, 0.5];
  return null;
}

/** A score as it is written: 3, 3½, ½. */
export const scoreText = (n: number) => (n % 1 === 0 ? String(n) : n < 1 ? "½" : `${Math.floor(n)}½`);

// ---- The crosstable -------------------------------------------------------------------------------

export interface CrossCell {
  /** The place of the opponent in the table (0 is first). */
  opponent: number;
  colour: "white" | "black";
  /** 1, 0.5 or 0; null while the game is being played. */
  points: number | null;
  roundId: string;
  gameId: string;
}

export interface CrossRow {
  player: ResultPlayer;
  score: number;
  played: number;
  /** One entry a round: the games the player had in it (two in a round with two games, none when they sat out). */
  rounds: CrossCell[][];
}

export interface CrossTable {
  rows: CrossRow[];
  rounds: { id: string; name: string }[];
  /** Everyone met (nearly) everyone and the field is small: the table can also be drawn player against player. */
  allPlayAll: boolean;
}

/**
 * Every player with what they scored in each round and against whom. Players are in order of their
 * points, then of games played (fewer first: the same points from fewer games is the better score),
 * then of rating.
 */
export function crossTable(rounds: ResultRound[]): CrossTable {
  const shown = rounds.filter((r) => r.games.length > 0);
  const byName = new Map<string, { player: ResultPlayer; score: number; played: number; games: { round: number; opp: string; colour: "white" | "black"; points: number | null; roundId: string; gameId: string }[] }>();
  const seat = (p: ResultPlayer) => {
    let x = byName.get(p.name);
    if (!x) byName.set(p.name, (x = { player: p, score: 0, played: 0, games: [] }));
    return x;
  };
  shown.forEach((r, i) => {
    for (const g of r.games) {
      if (!g.white.name || !g.black.name || g.white.name === "?" || g.black.name === "?") continue;
      const pts = pointsOf(g.status);
      const w = seat(g.white);
      const b = seat(g.black);
      w.games.push({ round: i, opp: g.black.name, colour: "white", points: pts ? pts[0] : null, roundId: r.id, gameId: g.id });
      b.games.push({ round: i, opp: g.white.name, colour: "black", points: pts ? pts[1] : null, roundId: r.id, gameId: g.id });
      if (pts) {
        w.score += pts[0];
        b.score += pts[1];
        w.played++;
        b.played++;
      }
    }
  });
  const order = [...byName.values()].sort((a, b) => b.score - a.score || a.played - b.played || (b.player.rating ?? 0) - (a.player.rating ?? 0) || a.player.name.localeCompare(b.player.name));
  const place = new Map(order.map((x, i) => [x.player.name, i]));
  const rows: CrossRow[] = order.map((x) => ({
    player: x.player,
    score: x.score,
    played: x.played,
    rounds: shown.map((_, i) => x.games.filter((g) => g.round === i).map((g) => ({ opponent: place.get(g.opp)!, colour: g.colour, points: g.points, roundId: g.roundId, gameId: g.gameId }))),
  }));
  // All-play-all: a small field in which the pairs that have met are most of the pairs there are.
  const n = rows.length;
  const pairs = new Set<string>();
  for (const x of order) for (const g of x.games) pairs.add([x.player.name, g.opp].sort().join("\u0000"));
  const possible = (n * (n - 1)) / 2;
  const roundsNeeded = n % 2 === 0 ? n - 1 : n;
  const allPlayAll = n >= 3 && n <= 16 && (pairs.size >= possible * 0.6 || (rounds.length >= roundsNeeded && pairs.size >= Math.min(possible, (shown.length * Math.floor(n / 2)) * 0.9)));
  return { rows, rounds: shown.map((r) => ({ id: r.id, name: r.name })), allPlayAll };
}

/** For the player-against-player table: the games row `a` had against row `b`. */
export function metCells(table: CrossTable, a: number, b: number): CrossCell[] {
  return table.rows[a].rounds.flat().filter((c) => c.opponent === b);
}

// ---- Teams ----------------------------------------------------------------------------------------

export interface TeamMatch {
  roundId: string;
  round: string;
  a: string;
  b: string;
  /** Board points of each team in the match, and how many boards are finished of how many. */
  aPoints: number;
  bPoints: number;
  done: number;
  boards: number;
}

export interface TeamRow {
  team: string;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  /** Two for a match won and one for a match drawn. */
  matchPoints: number;
  boardPoints: number;
}

/** A team event: each round's matches with their scores, and the teams in order of match points, then board points. */
export function teamTable(rounds: ResultRound[]): { teams: TeamRow[]; matches: TeamMatch[] } | null {
  const matches: TeamMatch[] = [];
  for (const r of rounds) {
    const byPair = new Map<string, TeamMatch>();
    for (const g of r.games) {
      const [tw, tb] = [g.white.team, g.black.team];
      if (!tw || !tb || tw === tb) continue;
      const [a, b] = [tw, tb].sort();
      let m = byPair.get(`${a}\u0000${b}`);
      if (!m) byPair.set(`${a}\u0000${b}`, (m = { roundId: r.id, round: r.name, a, b, aPoints: 0, bPoints: 0, done: 0, boards: 0 }));
      m.boards++;
      const pts = pointsOf(g.status);
      if (!pts) continue;
      m.done++;
      m.aPoints += tw === a ? pts[0] : pts[1];
      m.bPoints += tw === b ? pts[0] : pts[1];
    }
    matches.push(...byPair.values());
  }
  if (matches.length === 0) return null;
  const rows = new Map<string, TeamRow>();
  const row = (team: string) => {
    let x = rows.get(team);
    if (!x) rows.set(team, (x = { team, played: 0, won: 0, drawn: 0, lost: 0, matchPoints: 0, boardPoints: 0 }));
    return x;
  };
  for (const m of matches) {
    const [a, b] = [row(m.a), row(m.b)];
    a.boardPoints += m.aPoints;
    b.boardPoints += m.bPoints;
    // A match counts once every board of it is finished.
    if (m.done < m.boards || m.boards === 0) continue;
    a.played++;
    b.played++;
    const winner = m.aPoints > m.bPoints ? a : m.bPoints > m.aPoints ? b : null;
    if (winner) {
      const loser = winner === a ? b : a;
      winner.won++;
      winner.matchPoints += 2;
      loser.lost++;
    } else {
      for (const x of [a, b]) {
        x.drawn++;
        x.matchPoints++;
      }
    }
  }
  const teams = [...rows.values()].sort((x, y) => y.matchPoints - x.matchPoints || y.boardPoints - x.boardPoints || x.team.localeCompare(y.team));
  return { teams, matches };
}

// ---- The knockout ---------------------------------------------------------------------------------

export interface BracketMatch {
  a: ResultPlayer;
  b: ResultPlayer;
  aPoints: number;
  bPoints: number;
  /** The games of the match in order, each with who had White and what White and Black scored. */
  games: { roundId: string; gameId: string; round: string; aWhite: boolean; points: [number, number] | null }[];
  /** Who went through: the higher score, or, level on points, whoever is seen in the next stage. Null while undecided. */
  winner: "a" | "b" | null;
}

export interface BracketStage {
  name: string;
  matches: BracketMatch[];
}

/** "Quarterfinals | Game 2" and "Quarterfinals | Armageddon" are the stage "Quarterfinals"; "Round 1.2" is "Round 1". */
export function stageOf(roundName: string): string {
  const head = roundName.split("|")[0].trim();
  if (roundName.includes("|")) return head;
  return (
    head
      .replace(/\s*[-:,]?\s*(game|match|partie|tie-?breaks?|armageddon|play-?offs?|rapid|blitz)\s*\d*\s*$/i, "")
      .replace(/(\d+)\.\d+\s*$/, "$1")
      .trim() || head
  );
}

/**
 * The stages of a knockout, each with its matches and their scores, ordered so that a match sits
 * beside the two that fed it. Null when the rounds don't have the shape of one (the later stages must
 * have fewer matches, and the last stage one or two: the final, or the final and the match for third).
 */
export function bracket(rounds: ResultRound[]): BracketStage[] | null {
  const stages: BracketStage[] = [];
  for (const r of rounds) {
    if (r.games.length === 0) continue;
    const name = stageOf(r.name);
    let stage = stages.find((s) => s.name === name);
    if (!stage) stages.push((stage = { name, matches: [] }));
    for (const g of r.games) {
      if (!g.white.name || !g.black.name) continue;
      let m = stage.matches.find((x) => (x.a.name === g.white.name && x.b.name === g.black.name) || (x.a.name === g.black.name && x.b.name === g.white.name));
      if (!m) stage.matches.push((m = { a: g.white, b: g.black, aPoints: 0, bPoints: 0, games: [], winner: null }));
      const aWhite = m.a.name === g.white.name;
      const pts = pointsOf(g.status);
      m.games.push({ roundId: r.id, gameId: g.id, round: r.name, aWhite, points: pts });
      if (pts) {
        m.aPoints += aWhite ? pts[0] : pts[1];
        m.bPoints += aWhite ? pts[1] : pts[0];
      }
    }
  }
  if (stages.length < 2) return null;
  const counts = stages.map((s) => s.matches.length);
  const last = counts.at(-1)!;
  // The shape of a knockout: fewer matches at each stage. The last may have as many as the one before it,
  // by the match for third place, but only where it is called a final: four players over two rounds of a
  // league have the same shape.
  const narrowing = counts.every((c, i) => i === 0 || c < counts[i - 1] || (i === counts.length - 1 && c === 2 && counts[i - 1] === 2 && /final/i.test(stages[i].name)));
  if (!narrowing || last > 2 || counts[0] < 2) return null;

  // Who went through.
  stages.forEach((s, i) => {
    const next = stages[i + 1];
    const later = new Set(next ? next.matches.flatMap((m) => [m.a.name, m.b.name]) : []);
    for (const m of s.matches) {
      const done = m.games.length > 0 && m.games.every((g) => g.points);
      if (later.has(m.a.name) !== later.has(m.b.name)) m.winner = later.has(m.a.name) ? "a" : "b";
      else if (done && m.aPoints !== m.bPoints) m.winner = m.aPoints > m.bPoints ? "a" : "b";
    }
  });
  // A match is put beside the two that fed it: the last stage keeps its order, and each stage before
  // takes its order from the players of the stage after it.
  for (let i = stages.length - 2; i >= 0; i--) {
    const wanted = stages[i + 1].matches.flatMap((m) => [m.a.name, m.b.name]);
    const left = [...stages[i].matches];
    const ordered: BracketMatch[] = [];
    for (const name of wanted) {
      const at = left.findIndex((m) => m.a.name === name || m.b.name === name);
      if (at >= 0) ordered.push(...left.splice(at, 1));
    }
    stages[i].matches = [...ordered, ...left];
  }
  return stages;
}

/** The word a format is known by, from what the broadcast says of it and from the shape of its rounds. */
export function kindOf(format: string | null, rounds: ResultRound[]): "knockout" | "match" | "all-play-all" | "swiss" | "other" {
  const f = (format ?? "").toLowerCase();
  if (/knock|elimination|k\.?o\b|bracket/.test(f)) return "knockout";
  if (/\bmatch\b/.test(f)) return "match";
  if (/round.?robin|all.?play.?all|berger/.test(f)) return "all-play-all";
  if (/swiss|schweizer|suizo|monrad/.test(f)) return "swiss";
  if (bracket(rounds)) return "knockout";
  return "other";
}

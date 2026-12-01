import "server-only";
import { START_FEN, playUci, positionKey, replaySan, sanToUci, sideToMove, uciToSan } from "@/lib/chess/position";
import type { Color } from "@/lib/chess/types";
import { type FormGame, type OpponentLine, type OpponentReport } from "./prep";
import { playerPage, type Line } from "./players";
import { searchGames } from "./refdb";
import { type RepMove, getRepertoire } from "./repertoire";

/** How one of their favourite lines meets your repertoire. */
export interface Meeting {
  you: Color;
  sans: string[];
  games: number;
  theirScore: number;
  /** covered: you have a move all the way; gap: you have nothing prepared at some point; deviate: your repertoire goes elsewhere first. */
  status: "covered" | "gap" | "deviate" | "none";
  /** 0-based index into `sans` where it stops matching (gap or deviation). */
  at: number | null;
  /** Your repertoire's move where you deviate. */
  yours: string | null;
  /** The position to prepare: where the gap is, or where you'd deviate. */
  fen: string;
}

export interface PlanItem {
  you: Color;
  text: string;
  /** A position to open on the prep board, when there's something to prepare. */
  fen: string | null;
}

export type OpponentFile = OpponentReport & { meetings: Meeting[]; plan: PlanItem[] };

const pct = (n: number, total: number) => (total ? Math.round((n / total) * 100) : 0);
const numbered = (sans: string[]) => sans.map((s, i) => (i % 2 === 0 ? `${i / 2 + 1}.${s}` : s)).join(" ");

/** Walks one of their lines against your repertoire for the other colour. */
export function meetLine(line: OpponentLine, you: Color, rep: Map<string, RepMove>): Meeting {
  const base = { you, sans: line.sans, games: line.games, theirScore: line.theirScore };
  if (rep.size === 0) return { ...base, status: "none", at: null, yours: null, fen: line.fen };
  let fen = START_FEN;
  for (let i = 0; i < line.sans.length; i++) {
    const uci = sanToUci(fen, line.sans[i]);
    if (!uci) break;
    if (sideToMove(fen) === you) {
      const mine = rep.get(positionKey(fen));
      if (!mine) return { ...base, status: "gap", at: i, yours: null, fen };
      if (mine.uci !== uci) return { ...base, status: "deviate", at: i, yours: uciToSan(fen, mine.uci), fen };
    }
    fen = playUci(fen, uci)!;
  }
  return { ...base, status: "covered", at: null, yours: null, fen: line.fen };
}

/** Adds what their play means for you: how their lines meet your repertoire, and a short plan. */
export async function withYourAngle(r: OpponentReport): Promise<OpponentFile> {
  const [repW, repB] = await Promise.all([getRepertoire("white"), getRepertoire("black")]);
  const meetings = [...r.asBlack.lines.map((l) => meetLine(l, "white", repW)), ...r.asWhite.lines.map((l) => meetLine(l, "black", repB))];
  const plan: PlanItem[] = [];

  // You have White: your first move, their usual answer to it, and whether you're ready for it.
  const first = repW.get(positionKey(START_FEN));
  if (first) {
    const replies = first.san === "e4" ? r.asBlack.vsE4 : first.san === "d4" ? r.asBlack.vsD4 : [];
    const total = replies.reduce((n, m) => n + m.games, 0);
    const top = replies[0];
    if (top) {
      const after = playUci(playUci(START_FEN, first.uci)!, top.uci)!;
      const answer = repW.get(positionKey(after));
      plan.push({
        you: "white",
        text: `You open 1.${first.san}; they answer 1…${top.san} in ${pct(top.games, total)}% of their games (scoring ${top.score}%). ${answer ? `Your prepared reply is 2.${answer.san}.` : "You have no reply prepared to it yet."}`,
        fen: answer ? null : after,
      });
    } else plan.push({ you: "white", text: `You open 1.${first.san}. There are no games of theirs against it here to go on.`, fen: null });
  } else plan.push({ you: "white", text: "You have no White repertoire yet, so there's nothing to check their replies against.", fen: null });

  // You have Black: their usual first move and your answer.
  const theirFirst = r.asWhite.firstMoves[0];
  if (theirFirst) {
    const total = r.asWhite.firstMoves.reduce((n, m) => n + m.games, 0);
    const after = playUci(START_FEN, theirFirst.uci)!;
    const answer = repB.get(positionKey(after));
    plan.push({
      you: "black",
      text: `With White they play 1.${theirFirst.san} in ${pct(theirFirst.games, total)}% of their games. ${answer ? `Your answer is 1…${answer.san}.` : "You have no answer prepared to it yet."}`,
      fen: answer ? null : after,
    });
  }

  // The first line of theirs that runs past your preparation, per colour.
  for (const you of ["white", "black"] as const) {
    const gap = meetings.find((m) => m.you === you && m.status === "gap");
    if (gap && gap.at !== null)
      plan.push({
        you,
        text: `Their ${numbered(gap.sans.slice(0, gap.at))} (${gap.games} games) reaches a position where you have nothing prepared. Prepare your move there.`,
        fen: gap.fen,
      });
  }

  // Where they do worst (with enough games to mean something).
  const weak = r.weakSpots.find((w) => w.games >= 3 && w.theirScore < 45);
  if (weak)
    plan.push({
      you: weak.as === "white" ? "black" : "white",
      text: `They score only ${weak.theirScore}% in the ${weak.name} as ${weak.as === "white" ? "White" : "Black"} (${weak.games} games). If the game goes there, their record is poor: know your plan in it.`,
      fen: weak.fen,
    });

  return { ...r, meetings, plan };
}

/** First moves (or replies at a given depth) from a player's top lines, merged. */
function movesAt(lines: Line[], prefix: string[]): { uci: string; san: string; games: number; score: number }[] {
  const by = new Map<string, { games: number; points: number }>();
  for (const l of lines) {
    if (l.moves.length <= prefix.length || prefix.some((m, i) => l.moves[i] !== m)) continue;
    const san = l.moves[prefix.length];
    const cur = by.get(san) ?? { games: 0, points: 0 };
    cur.games += l.games;
    cur.points += (l.score / 100) * l.games;
    by.set(san, cur);
  }
  const fen = replaySan(START_FEN, prefix).at(-1)?.fen ?? START_FEN;
  return [...by.entries()]
    .map(([san, v]) => ({ uci: sanToUci(fen, san) ?? "", san, games: v.games, score: Math.round((v.points / v.games) * 100) }))
    .filter((m) => m.uci)
    .sort((a, b) => b.games - a.games)
    .slice(0, 4);
}

/** The same report for a player in your reference databases, from every game of theirs there. */
export async function scoutFromDatabase(name: string): Promise<OpponentReport | null> {
  const { page } = await playerPage(name);
  if (!("found" in page) || !page.found) return null;
  const p = page as Exclude<typeof page, { found: false }>;
  const toLine = (l: Line): OpponentLine => ({ sans: l.moves, fen: l.fen, games: l.games, theirScore: Math.round(l.score) });
  const lines = (side: Color) => (side === "white" ? p.openings.white : p.openings.black);
  const weak = (["white", "black"] as const)
    .flatMap((as) => lines(as).filter((l) => l.games >= 3).map((l) => ({ name: numbered(l.moves), as, games: l.games, theirScore: Math.round(l.score), fen: l.fen })))
    .sort((a, b) => a.theirScore - b.theirScore)
    .slice(0, 4);
  const res = await searchGames({ player: p.name, nameMode: "exact", sort: "date", dir: "desc", pageSize: 10 }).catch(() => ({ games: [] }));
  const recent: FormGame[] = res.games.map((g) => {
    const colour: Color = g.white === p.name ? "white" : "black";
    const won = g.result === (colour === "white" ? "1-0" : "0-1");
    const lost = g.result === (colour === "white" ? "0-1" : "1-0");
    return {
      result: won ? "win" : lost ? "loss" : "draw",
      colour,
      opponent: colour === "white" ? g.black : g.white,
      date: g.date?.replace(/\.\?\?/g, "") || null,
      opening: g.eco,
      href: `/analysis?ref=${g.db}-${g.id}`,
    };
  });
  return {
    name: p.name,
    site: "database",
    games: p.total.games,
    recent,
    asWhite: { firstMoves: movesAt(lines("white"), []), lines: lines("white").slice(0, 5).map(toLine) },
    asBlack: { vsE4: movesAt(lines("black"), ["e4"]), vsD4: movesAt(lines("black"), ["d4"]), lines: lines("black").slice(0, 5).map(toLine) },
    weakSpots: weak,
  };
}

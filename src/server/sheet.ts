import "server-only";
import { isNotNull } from "drizzle-orm";
import { db } from "@/db/client";
import { games } from "@/db/schema";
import { OPENINGS } from "@/data/openings";
import { START_FEN, gamePositions, playUci, positionKey, replaySan, uciToSan } from "@/lib/chess/position";
import { outcomeOf } from "@/lib/games/outcome";
import type { Opening } from "@/lib/openings/types";
import { bandsFor, explore } from "./openings/explorer";
import { playerRating } from "./profile";
import { getRepertoire, repertoireTree } from "./repertoire";

export interface SheetReply {
  san: string;
  share: number;
  /** Your prepared answer, from your repertoire or the opening's lessons. */
  answer: string | null;
  answerSource: "repertoire" | "lesson" | null;
  fenAfter: string;
}

import { type CommonMistake, listCommonMistakes } from "./common-mistakes";

export interface PrepSheet {
  fen: string;
  mainLine: string[];
  replies: SheetReply[];
  replySource: "your level" | "masters" | null;
  traps: { opening: Opening; role: "set" | "avoid" }[];
  modelGame: { id: string; title: string; year: number } | null;
  record: { games: number; wins: number; draws: number; losses: number };
  /** Your repertoire from this opening's position on, as a compact tree: moves after the tabiya, your move, your note. */
  yourLines: { after: string[]; san: string; note: string | null; depth: number }[];
  /** Common mistakes at your level found in your lines from this opening's position (PLAN-3 phase 22). */
  common: CommonMistake[];
}

export async function buildSheet(o: Opening): Promise<PrepSheet> {
  const tabiya = replaySan(START_FEN, o.tabiya);
  const fen = tabiya.at(-1)!.fen;
  const main = o.chapters.find((c) => c.side === o.side && (c.kind === "main" || c.kind === "play")) ?? o.chapters[0];
  const rep = await getRepertoire(o.side);

  // Lesson answers: our move right after the opponent's reply, wherever a chapter goes through the tabiya.
  const lessonAnswers = new Map<string, string>();
  for (const c of o.chapters.filter((ch) => ch.side === o.side)) {
    const pos = [START_FEN, ...replaySan(START_FEN, c.line.map((s) => s.san)).map((p) => p.fen)];
    pos.forEach((p, i) => {
      if (i < pos.length - 1 && c.line[i]) lessonAnswers.set(positionKey(p), c.line[i].san);
    });
  }

  // Which replies to expect: players at your level if possible, else masters.
  const rating = await playerRating();
  let r = await explore("lichess", fen, { ratings: bandsFor(rating) });
  let replySource: PrepSheet["replySource"] = "your level";
  if (!r.ok) {
    r = await explore("masters", fen);
    replySource = r.ok ? "masters" : null;
  }
  const replies: SheetReply[] = [];
  let modelGame: PrepSheet["modelGame"] = null;
  if (r.ok) {
    const total = r.data.moves.reduce((n, m) => n + m.white + m.draws + m.black, 0) || 1;
    for (const m of r.data.moves.slice(0, 3)) {
      const after = playUci(fen, m.uci);
      if (!after) continue;
      const mine = rep.get(positionKey(after));
      const lesson = lessonAnswers.get(positionKey(after));
      replies.push({
        san: m.san,
        share: (m.white + m.draws + m.black) / total,
        answer: mine ? uciToSan(after, mine.uci) : (lesson ?? null),
        answerSource: mine ? "repertoire" : lesson ? "lesson" : null,
        fenAfter: after,
      });
    }
  }
  const masters = replySource === "masters" ? r : await explore("masters", fen);
  if (masters.ok && masters.data.topGames[0]) {
    const g = masters.data.topGames[0];
    modelGame = { id: g.id, title: `${g.white.name} vs ${g.black.name}`, year: g.year };
  }

  // Traps that start from this opening.
  const prefix = `${o.tabiya.join(" ")} `;
  const traps = OPENINGS.filter((t) => t.category === "trap" && t.slug !== o.slug && `${t.tabiya.join(" ")} `.startsWith(prefix)).map((t) => ({
    opening: t,
    role: (t.trap?.springs === o.side ? "set" : "avoid") as "set" | "avoid",
  }));

  // Your record in games that reached the opening's position with your side.
  const key = positionKey(fen);
  const rows = await db.select({ startFen: games.startFen, moves: games.moves, result: games.result, playerColor: games.playerColor }).from(games).where(isNotNull(games.playerColor));
  const record = { games: 0, wins: 0, draws: 0, losses: 0 };
  for (const g of rows) {
    if (g.playerColor !== o.side || g.startFen !== START_FEN) continue;
    const reached = gamePositions(g.startFen, g.moves.slice(0, o.tabiya.length)).some((p) => positionKey(p) === key);
    if (!reached) continue;
    // Unfinished games have no result to count.
    const outcome = outcomeOf(g.result, o.side);
    if (!outcome) continue;
    record.games++;
    if (outcome === "draw") record.draws++;
    else if (outcome === "win") record.wins++;
    else record.losses++;
  }

  // Your lines that pass through the opening's position.
  const tree = await repertoireTree(o.side);
  const yourLines = tree
    .filter((row) => row.line.length >= o.tabiya.length && o.tabiya.every((m, i) => row.line[i] === m))
    .slice(0, 40)
    .map((row) => ({ after: row.line.slice(o.tabiya.length), san: row.san, note: row.note, depth: row.depth }));
  const base = yourLines.length ? Math.min(...yourLines.map((l) => l.depth)) : 0;

  const start = tabiya.map((t) => t.uci);
  const common = (await listCommonMistakes(o.side)).filter((m) => m.path && start.every((u, i) => m.path![i] === u));
  return { fen, mainLine: main.line.map((s) => s.san), replies, replySource, traps, modelGame, record, yourLines: yourLines.map((l) => ({ ...l, depth: l.depth - base })), common };
}

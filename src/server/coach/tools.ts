import "server-only";
import type Anthropic from "@anthropic-ai/sdk";
import { OPENINGS } from "@/data/openings";
import { detectMotifs } from "@/lib/analysis/motifs";
import { describeEval, moveNumberLabel } from "@/lib/chess/analysis";
import { outcomeOf } from "@/lib/games/outcome";
import { masterGameHref } from "@/lib/openings/master-game";
import { START_FEN, legalUcis, playUci, positionKey, replaySan, sanToUci, sideToMove, uciToSan, validateFen } from "@/lib/chess/position";
import type { ScoredLine } from "@/lib/engine/uci";
import { getGame, listGames } from "../games";
import { bandsFor, explore, getLichessToken } from "../openings/explorer";
import { openingAt } from "../openings/names";
import { openingLeaks, openingsYouFace } from "../prep";
import { latestRating, playerRating } from "../profile";
import { puzzleStats } from "../puzzles";
import { reviewFromGame } from "../review-data";
import { deckCounts } from "../training";
import { analyse } from "./engine";

/** What a tool run adds besides its text: moves it verified, positions it looked at, and UI directives. */
export interface ToolEffects {
  sans: string[];
  positions: string[];
  board?: { fen: string; arrows: { from: string; to: string }[]; caption: string };
  proposal?: { fen: string; uci: string; san: string; why: string };
}

type Json = Record<string, unknown>;

// Inputs are validated here because eager input streaming skips the server's checks.
const str = (v: unknown, max = 200): string | null => (typeof v === "string" && v.length <= max ? v : null);

function fenArg(v: unknown): string | null {
  const s = str(v, 120);
  if (!s) return null;
  const r = validateFen(s);
  return "error" in r ? null : r.fen;
}

/** A move as SAN or UCI, resolved to UCI in this position. */
function moveArg(fen: string, v: unknown): string | null {
  const s = str(v, 12)?.trim().replace(/[+#!?]+$/, "");
  if (!s) return null;
  const fromSan = sanToUci(fen, s);
  if (fromSan) return fromSan;
  return /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(s) && playUci(fen, s) ? s : null;
}

/** "12.Nf3 Nc6 13.Bb5": SAN with move numbers, recording every move as verified. */
function line(fen: string, pv: string[], fx: ToolEffects, max = 8): string {
  const parts: string[] = [];
  let pos = fen;
  const startPly = (Number(fen.split(" ")[5] ?? 1) - 1) * 2 + (sideToMove(fen) === "black" ? 1 : 0);
  for (const [i, u] of pv.slice(0, max).entries()) {
    const san = uciToSan(pos, u);
    const next = playUci(pos, u);
    if (!san || !next) break;
    fx.sans.push(san);
    const ply = startPly + i;
    parts.push(ply % 2 === 0 || i === 0 ? `${moveNumberLabel(ply)}${san}` : san);
    pos = next;
  }
  return parts.join(" ");
}

const pct = (n: number) => `${Math.round(n)}%`;
const moverView = (fen: string, whiteWin: number) => (sideToMove(fen) === "white" ? whiteWin : 100 - whiteWin);

function linesText(fen: string, lines: ScoredLine[], fx: ToolEffects) {
  return lines.map((l, i) => ({
    rank: i + 1,
    line: line(fen, l.pv, fx),
    eval: describeEval(l),
    moverWinChance: pct(moverView(fen, l.whiteWin)),
  }));
}

export const TOOLS: Anthropic.Beta.Messages.BetaTool[] = [
  {
    name: "analyze_position",
    description:
      "Stockfish analysis of a position: the three best lines with move numbers in SAN, an evaluation in plain words, and the side to move's winning chances. Use it before stating any evaluation or best move.",
    input_schema: {
      type: "object",
      properties: { fen: { type: "string", description: "Full FEN of the position." } },
      required: ["fen"],
      additionalProperties: false,
    },
  },
  {
    name: "evaluate_move",
    description:
      "How one move compares with the engine's best in a position: winning chances before and after, the best move instead, the reply the move allows, and tactical facts (hanging pieces, forks, missed mates). Use it whenever the question is whether a move is good or why it was a mistake.",
    input_schema: {
      type: "object",
      properties: {
        fen: { type: "string", description: "FEN of the position before the move." },
        move: { type: "string", description: "The move in SAN (Nf3) or UCI (g1f3)." },
      },
      required: ["fen", "move"],
      additionalProperties: false,
    },
  },
  {
    name: "opening_stats",
    description:
      "What players play in a position and how each move scores, from the Lichess opening explorer. 'my_level' means online players near the user's rating (falls back to masters if unavailable).",
    input_schema: {
      type: "object",
      properties: {
        fen: { type: "string" },
        players: { type: "string", enum: ["masters", "my_level"] },
      },
      required: ["fen", "players"],
      additionalProperties: false,
    },
  },
  {
    name: "master_games",
    description: "Strong players' games that reached a position, with the move they played next.",
    input_schema: {
      type: "object",
      properties: { fen: { type: "string" } },
      required: ["fen"],
      additionalProperties: false,
    },
  },
  {
    name: "lookup_opening",
    description:
      "Looks up an opening in the app's lesson library by name (for example 'Caro-Kann', 'London', 'Fried Liver') or names the opening of a FEN. Returns the idea, plans, the main line in SAN, gambit or trap details, and the lesson link.",
    input_schema: {
      type: "object",
      properties: { query: { type: "string", description: "An opening name, or a FEN." } },
      required: ["query"],
      additionalProperties: false,
    },
  },
  {
    name: "my_stats",
    description:
      "The user's own numbers: rating, results, the openings they face most and how they score, their biggest opening leaks, puzzle rating and weakest puzzle themes, and training due today.",
    input_schema: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "my_games",
    description:
      "The user's imported games, newest first, optionally filtered by opening name or opponent. Each game lists its key mistakes with the position (FEN), the move played and the engine's move, so you can evaluate them.",
    input_schema: {
      type: "object",
      properties: {
        filter: { type: "string", description: "Part of an opening or opponent name, or an empty string for the latest games." },
      },
      required: ["filter"],
      additionalProperties: false,
    },
  },
  {
    name: "show_on_board",
    description:
      "Shows a position on a board inside the chat, with up to four arrows. Use it when a picture makes the point clearer: the position you're discussing, or where a piece should go.",
    input_schema: {
      type: "object",
      properties: {
        fen: { type: "string" },
        arrows: {
          type: "array",
          items: {
            type: "object",
            properties: { from: { type: "string" }, to: { type: "string" } },
            required: ["from", "to"],
            additionalProperties: false,
          },
        },
        caption: { type: "string", description: "One short sentence under the board." },
      },
      required: ["fen", "arrows", "caption"],
      additionalProperties: false,
    },
  },
  {
    name: "add_to_training",
    description:
      "Offers to add a position and the move to play there to the user's spaced-repetition review. The user confirms in the chat; nothing is added until they do. Only offer moves the engine or the user's repertoire supports.",
    input_schema: {
      type: "object",
      properties: {
        fen: { type: "string" },
        move: { type: "string", description: "The move to remember, SAN or UCI." },
        why: { type: "string", description: "One sentence on why this move." },
      },
      required: ["fen", "move", "why"],
      additionalProperties: false,
    },
  },
].map((t) => ({ ...t, eager_input_streaming: true }) as Anthropic.Beta.Messages.BetaTool);

class ToolInputError extends Error {}

export async function runTool(name: string, input: unknown): Promise<{ text: string; effects: ToolEffects; isError: boolean }> {
  const fx: ToolEffects = { sans: [], positions: [] };
  const args = (typeof input === "object" && input !== null ? input : {}) as Json;
  try {
    const result = await dispatch(name, args, fx);
    return { text: JSON.stringify(result), effects: fx, isError: false };
  } catch (e) {
    const message = e instanceof ToolInputError ? e.message : `The tool failed: ${(e as Error).message}`;
    return { text: JSON.stringify({ error: message }), effects: fx, isError: true };
  }
}

async function dispatch(name: string, a: Json, fx: ToolEffects): Promise<Json> {
  switch (name) {
    case "analyze_position": {
      const fen = fenArg(a.fen);
      if (!fen) throw new ToolInputError("fen is not a valid position.");
      fx.positions.push(fen);
      const { lines, depth } = await analyse(fen, { multiPv: 3 });
      return {
        sideToMove: sideToMove(fen),
        opening: openingAt(fen)?.name ?? null,
        depth,
        bestLines: linesText(fen, lines, fx),
      };
    }

    case "evaluate_move": {
      const fen = fenArg(a.fen);
      if (!fen) throw new ToolInputError("fen is not a valid position.");
      const uci = moveArg(fen, a.move);
      if (!uci) throw new ToolInputError(`${String(a.move)} is not a legal move in that position.`);
      fx.positions.push(fen);
      const after = playUci(fen, uci)!;
      fx.positions.push(after);
      const [b, af] = await Promise.all([analyse(fen, { multiPv: 3 }), analyse(after, { multiPv: 1 })]);
      const best = b.lines[0];
      const reply = af.lines[0];
      const mover = sideToMove(fen);
      const beforeWin = best ? moverView(fen, best.whiteWin) : 50;
      const afterWin = reply ? (mover === "white" ? reply.whiteWin : 100 - reply.whiteWin) : beforeWin;
      const loss = Math.max(0, beforeWin - afterWin);
      const san = uciToSan(fen, uci)!;
      fx.sans.push(san);
      const toEval = (l: ScoredLine | undefined) => ({ cp: l?.cp ?? null, mate: l?.mate ?? null, whiteWin: l?.whiteWin ?? 50, depth: l?.depth ?? 0, pv: l?.pv ?? [] });
      const motifs = best && reply ? detectMotifs({ fenBefore: fen, fenAfter: after, playedUci: uci, mover, before: toEval(best), after: toEval(reply) }) : [];
      const isBest = best ? uciToSan(fen, best.pv[0]) === san : false;
      return {
        move: san,
        isEngineBest: isBest,
        winChanceBefore: pct(beforeWin),
        winChanceAfter: pct(afterWin),
        pointsLost: Math.round(loss),
        verdict: loss >= 20 ? "blunder" : loss >= 10 ? "mistake" : loss >= 5 ? "inaccuracy" : "fine",
        bestLine: best ? line(fen, best.pv, fx) : null,
        otherGoodLines: linesText(fen, b.lines.slice(1), fx),
        lineAfterTheMove: reply ? line(after, reply.pv, fx) : null,
        evalAfter: reply ? describeEval(reply) : null,
        facts: motifs,
      };
    }

    case "opening_stats": {
      const fen = fenArg(a.fen);
      if (!fen) throw new ToolInputError("fen is not a valid position.");
      fx.positions.push(fen);
      const wantLevel = a.players === "my_level";
      const rating = await playerRating();
      let source = "masters";
      let r = await explore("masters", fen);
      if (wantLevel && (await getLichessToken())) {
        const lv = await explore("lichess", fen, { ratings: bandsFor(rating) });
        if (lv.ok) {
          r = lv;
          source = `Lichess players rated around ${rating}`;
        }
      }
      if (!r.ok) return { error: "The opening explorer is unavailable right now." };
      const total = r.data.white + r.data.draws + r.data.black;
      const mover = sideToMove(fen);
      return {
        source,
        games: total,
        opening: r.data.opening?.name ?? openingAt(fen)?.name ?? null,
        moves: r.data.moves.slice(0, 6).map((m) => {
          const n = m.white + m.draws + m.black;
          const score = n ? ((mover === "white" ? m.white : m.black) + m.draws / 2) / n : 0;
          const san = uciToSan(fen, m.uci) ?? m.san;
          fx.sans.push(san);
          return { move: san, share: pct((n / (total || 1)) * 100), games: n, scoreForMover: pct(score * 100) };
        }),
      };
    }

    case "master_games": {
      const fen = fenArg(a.fen);
      if (!fen) throw new ToolInputError("fen is not a valid position.");
      fx.positions.push(fen);
      const r = await explore("masters", fen);
      if (!r.ok) return { error: "The opening explorer is unavailable right now." };
      return {
        games: r.data.topGames.slice(0, 6).map((g) => {
          // Games from your own databases come without the move played here.
          const san = g.uci ? uciToSan(fen, g.uci) : null;
          if (san) fx.sans.push(san);
          return {
            white: `${g.white.name} (${g.white.rating})`,
            black: `${g.black.name} (${g.black.rating})`,
            year: g.year,
            result: g.winner === "white" ? "1-0" : g.winner === "black" ? "0-1" : "draw",
            movePlayedHere: san,
            link: masterGameHref(g.id),
          };
        }),
      };
    }

    case "lookup_opening": {
      const q = str(a.query, 120)?.trim() ?? "";
      const asFen = fenArg(q);
      if (asFen) {
        fx.positions.push(asFen);
        const named = openingAt(asFen);
        const key = positionKey(asFen);
        const lessons = OPENINGS.filter((o) => {
          let f = START_FEN;
          for (const m of replaySan(START_FEN, o.chapters[0]?.line.map((s) => s.san) ?? [])) {
            if (positionKey(f) === key) return true;
            f = m.fen;
          }
          return positionKey(f) === key;
        });
        return { name: named?.name ?? null, eco: named?.eco ?? null, lessonsThroughThisPosition: lessons.map((o) => ({ name: o.name, link: `/learn/${o.slug}` })) };
      }
      const words = q.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2);
      const found = OPENINGS.map((o) => ({ o, hits: words.filter((w) => `${o.name} ${o.slug}`.toLowerCase().includes(w)).length }))
        .filter((x) => x.hits > 0)
        // On a tie the shorter name is the closer match ("Caro-Kann" before "Against the Caro-Kann").
        .sort((x, y) => y.hits - x.hits || x.o.name.length - y.o.name.length)
        .slice(0, 3);
      if (!found.length) return { found: false, inLibrary: OPENINGS.map((o) => o.name) };
      return {
        found: true,
        openings: found.map(({ o }) => {
          const main = o.chapters.find((c) => c.kind === "main" || c.kind === "play" || c.kind === "spring") ?? o.chapters[0];
          const startFen = replaySan(START_FEN, o.tabiya).at(-1)!.fen;
          fx.positions.push(startFen);
          const mainUcis = replaySan(START_FEN, main.line.map((s) => s.san)).map((m) => m.uci);
          return {
            name: o.name,
            youPlay: o.side,
            category: o.category,
            idea: o.idea.replace(/\[\[(\w+)\]\]/g, "$1"),
            plans: o.plans,
            startingMoves: line(START_FEN, replaySan(START_FEN, o.tabiya).map((m) => m.uci), fx, 30),
            startingFen: startFen,
            mainLine: line(START_FEN, mainUcis, fx, 40),
            gambit: o.gambit ?? null,
            trap: o.trap ? { bait: o.trap.bait, punishment: o.trap.punish } : null,
            lesson: `/learn/${o.slug}`,
          };
        }),
      };
    }

    case "my_stats": {
      const [rating, facing, leaks, puzzles, openings, mistakes, recent] = await Promise.all([
        latestRating(),
        openingsYouFace(),
        openingLeaks(3),
        puzzleStats(),
        deckCounts("opening"),
        deckCounts("mistake"),
        listGames(200),
      ]);
      let won = 0;
      let drawn = 0;
      let lost = 0;
      for (const g of recent) {
        const outcome = outcomeOf(g.result, g.playerColor);
        if (outcome === "draw") drawn++;
        else if (outcome === "win") won++;
        else if (outcome === "loss") lost++;
      }
      for (const l of leaks) fx.sans.push(l.played, l.best);
      return {
        rating: rating ? { speed: rating.speed, rating: rating.rating, change30days: rating.change30d } : "No games imported yet.",
        results: { games: won + drawn + lost, won, drawn, lost },
        openingsFacedMost: facing.slice(0, 5).map((f) => ({ name: f.name, as: f.as, games: f.games, yourScore: pct(f.score) })),
        biggestOpeningLeaks: leaks.map((l) => ({ position: l.fen, atMove: l.moveLabel, youPlayed: l.played, engineMove: l.best, times: l.times, avgPointsLost: Math.round(l.avgLoss) })),
        puzzles: { rating: puzzles.rating, provisional: puzzles.provisional, played: puzzles.played, weakestThemes: puzzles.themes.slice(0, 3) },
        trainingDue: { openingReviews: openings.due + openings.newAvailable, mistakesToReview: mistakes.due + mistakes.newAvailable },
      };
    }

    case "my_games": {
      const filter = (str(a.filter, 80) ?? "").toLowerCase().trim();
      const list = (await listGames(200)).filter(
        (g) => !filter || `${g.openingName ?? ""} ${g.white} ${g.black}`.toLowerCase().includes(filter),
      );
      const out = [];
      for (const g of list.slice(0, 6)) {
        const row = await getGame(g.id);
        const review = row ? reviewFromGame(row) : null;
        const moments = (review?.moments ?? []).map((m) => {
          const p = review!.plies[m.ply];
          fx.positions.push(p.fenBefore);
          fx.sans.push(p.san);
          if (p.best) fx.sans.push(p.best);
          return { move: `${moveNumberLabel(m.ply)}${p.san}`, kind: m.kind, title: m.title, fenBefore: p.fenBefore, engineMove: p.best };
        });
        out.push({
          id: g.id,
          title: review?.title ?? `${g.white} vs ${g.black}`,
          youPlayed: g.playerColor,
          opening: g.openingName,
          result: g.result,
          date: g.playedAt?.toISOString().slice(0, 10) ?? null,
          link: `/games/${g.id}`,
          analysed: g.analysisStatus === "done",
          keyMoments: moments,
        });
      }
      return { games: out, total: list.length };
    }

    case "show_on_board": {
      const fen = fenArg(a.fen);
      if (!fen) throw new ToolInputError("fen is not a valid position.");
      const arrows = (Array.isArray(a.arrows) ? a.arrows : [])
        .slice(0, 4)
        .map((x) => x as Json)
        .filter((x) => /^[a-h][1-8]$/.test(String(x.from)) && /^[a-h][1-8]$/.test(String(x.to)))
        .map((x) => ({ from: String(x.from), to: String(x.to) }));
      fx.positions.push(fen);
      fx.board = { fen, arrows, caption: str(a.caption, 300) ?? "" };
      return { shown: true };
    }

    case "add_to_training": {
      const fen = fenArg(a.fen);
      if (!fen) throw new ToolInputError("fen is not a valid position.");
      const uci = moveArg(fen, a.move);
      if (!uci || !legalUcis(fen).length) throw new ToolInputError(`${String(a.move)} is not a legal move in that position.`);
      const san = uciToSan(fen, uci)!;
      fx.sans.push(san);
      fx.positions.push(fen);
      fx.proposal = { fen, uci, san, why: str(a.why, 300) ?? "" };
      return { offered: true, note: "The user sees an Add button; nothing is added until they press it." };
    }

    default:
      throw new ToolInputError(`Unknown tool ${name}.`);
  }
}

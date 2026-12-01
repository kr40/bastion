import "server-only";
import { asc, desc, eq } from "drizzle-orm";
import { db } from "@/db/client";
import { coachMessages, coachThreads } from "@/db/schema";
import { describeEval, moveNumberLabel } from "@/lib/chess/analysis";
import { START_FEN, playUci, sideToMove, uciToSan, validateFen } from "@/lib/chess/position";
import { checkMoves, extractMoves, legalSans } from "@/lib/coach/legality";
import type { CoachBoard, CoachEvent, CoachMessage, CoachProposal, ScreenContext } from "@/lib/coach/types";
import { getGame } from "../games";
import { latestRating } from "../profile";
import { reviewFromGame } from "../review-data";
import { analyse } from "./engine";
import { currentSetup, describeError, openSession } from "./providers";
import { runTool } from "./tools";

const MAX_STEPS = 10;

function sanLine(startFen: string, ucis: string[]): { text: string; sans: string[]; positions: string[] } {
  let fen = startFen;
  const parts: string[] = [];
  const sans: string[] = [];
  const positions = [fen];
  for (const [i, u] of ucis.entries()) {
    const san = uciToSan(fen, u);
    const next = playUci(fen, u);
    if (!san || !next) break;
    sans.push(san);
    parts.push(i % 2 === 0 ? `${moveNumberLabel(i)}${san}` : san);
    fen = next;
    positions.push(fen);
  }
  return { text: parts.join(" "), sans, positions };
}

/** The screen and the user's level, as text for this turn. Also returns the moves and positions it mentions. */
async function describeContext(ctx: ScreenContext | null) {
  const sans: string[] = [];
  const positions: string[] = [];
  const parts: string[] = [];
  const rating = await latestRating().catch(() => null);
  parts.push(rating ? `The user's rating: about ${rating.rating} (${rating.speed}).` : "The user's rating isn't known yet; assume a beginner.");
  if (ctx) {
    parts.push(`They are on the ${ctx.screen} screen.`);
    if (ctx.gameId) {
      const g = await getGame(ctx.gameId).catch(() => null);
      const r = g ? reviewFromGame(g) : null;
      if (g) {
        const l = sanLine(g.startFen, g.moves);
        sans.push(...l.sans);
        positions.push(...l.positions);
        parts.push(
          `Game: ${r?.title ?? `${g.white} vs ${g.black}`}${g.playerColor ? `, the user played ${g.playerColor}` : ""}, result ${g.result}, id ${g.id}.`,
          `Moves: ${l.text}`,
        );
        if (r?.moments.length) {
          parts.push(`Key moments the review flagged: ${r.moments.map((m) => `${moveNumberLabel(m.ply)}${r.plies[m.ply].san} (${m.kind}: ${m.title})`).join("; ")}.`);
        }
      }
    }
    if (ctx.fen) {
      const v = validateFen(ctx.fen);
      if (!("error" in v)) {
        positions.push(v.fen);
        parts.push(`Position on their board (FEN): ${v.fen}. ${sideToMove(v.fen) === "white" ? "White" : "Black"} to move.`);
        if (ctx.moves?.length && !ctx.gameId) {
          const l = sanLine(START_FEN, ctx.moves.slice(0, 300));
          sans.push(...l.sans);
          positions.push(...l.positions);
          parts.push(`Moves leading to it: ${l.text}`);
        }
        if (ctx.orientation) parts.push(`They are looking at it from ${ctx.orientation}'s side.`);
      }
    }
    if (ctx.opening) parts.push(`Opening or lesson open: ${ctx.opening}.`);
    if (ctx.note) parts.push(ctx.note.slice(0, 400));
  }
  return { text: `[Context, added by the app]\n${parts.join("\n")}`, sans, positions };
}

/** A safe answer when the coach's reply can't be verified twice in a row. */
async function fallbackAnswer(ctx: ScreenContext | null, question: string): Promise<string> {
  const fen = ctx?.fen && !("error" in validateFen(ctx.fen)) ? ctx.fen : null;
  if (!fen) return "I couldn't double-check every move in my answer, so I won't show it. Try asking about a position on the board.";
  // The question itself may name a move that can't be played here; say that plainly.
  const legal = legalSans(fen);
  const asked = extractMoves(question).filter((m) => !legal.has(m));
  if (asked.length) {
    const { lines } = await analyse(fen, { multiPv: 1 }).catch(() => ({ lines: [] }));
    const best = lines[0] ? sanLine(fen, lines[0].pv.slice(0, 1)).sans[0] : null;
    return `No: that move isn't legal in this position${best ? `. The engine's best move here is **${best}**` : ""}.`;
  }
  const { lines } = await analyse(fen, { multiPv: 1 }).catch(() => ({ lines: [] }));
  const best = lines[0];
  if (!best) return "I couldn't double-check every move in my answer, so I won't show it.";
  const l = sanLine(fen, best.pv.slice(0, 1));
  return `I couldn't double-check every move in my answer, so here's what the engine says instead: ${describeEval(best)}, and the best move here is **${l.sans[0]}**.`;
}

export async function listThreads() {
  return db.select({ id: coachThreads.id, title: coachThreads.title, updatedAt: coachThreads.updatedAt }).from(coachThreads).orderBy(desc(coachThreads.updatedAt)).limit(30);
}

export async function threadMessages(id: string): Promise<CoachMessage[]> {
  const rows = await db.select().from(coachMessages).where(eq(coachMessages.threadId, id)).orderBy(asc(coachMessages.id));
  return rows.map((r) => ({
    id: r.id,
    role: r.role,
    text: r.text,
    boards: (r.extras?.boards as CoachBoard[] | undefined) ?? undefined,
    proposals: (r.extras?.proposals as CoachProposal[] | undefined) ?? undefined,
    screen: (r.extras?.screen as string | undefined) ?? undefined,
  }));
}

export async function deleteThread(id: string) {
  await db.delete(coachMessages).where(eq(coachMessages.threadId, id));
  await db.delete(coachThreads).where(eq(coachThreads.id, id));
}

/**
 * One question to the coach: a tool-using loop on Claude, streamed as events.
 * The reply's moves are checked before it's kept; a failed check gets one
 * rewrite, then falls back to a plain engine answer.
 */
export async function ask(
  input: { threadId: string | null; question: string; context: ScreenContext | null },
  emit: (e: CoachEvent) => void,
  signal?: AbortSignal,
) {
  const setup = await currentSetup();
  if (!setup) return emit({ type: "error", message: "The coach needs an API key. Add one in Settings." });

  const now = new Date();
  let thread = input.threadId ? (await db.select().from(coachThreads).where(eq(coachThreads.id, input.threadId)))[0] : undefined;
  // A conversation can't move between providers; switching starts a new one.
  if (!thread || thread.provider !== setup.provider) {
    thread = {
      id: crypto.randomUUID(),
      title: input.question.slice(0, 80),
      history: [],
      provider: setup.provider,
      known: { sans: [], positions: [] },
      createdAt: now,
      updatedAt: now,
    };
    await db.insert(coachThreads).values(thread);
  }
  emit({ type: "thread", id: thread.id });

  const session = openSession(setup, [...thread.history]);
  const known = { sans: new Set(thread.known.sans), positions: new Set(thread.known.positions) };
  const context = await describeContext(input.context);
  context.sans.forEach((s) => known.sans.add(s));
  context.positions.forEach((p) => known.positions.add(p));
  session.addUser([context.text, input.question]);

  const boards: CoachBoard[] = [];
  const proposals: CoachProposal[] = [];
  let answer = "";
  let rewrites = 0;
  let finalText: string | null = null;

  try {
    for (let step = 0; step < MAX_STEPS && finalText === null; step++) {
      const result = await session.turn((delta) => {
        answer += delta;
        emit({ type: "text", delta });
      }, signal);

      if (result.stop === "refusal") {
        finalText = answer || "I can't help with that one.";
        break;
      }
      if (result.stop === "tool") {
        if (answer && !/\s$/.test(answer)) {
          answer += "\n\n";
          emit({ type: "text", delta: "\n\n" });
        }
        emit({ type: "status", text: statusFor(result.toolCalls[0].name) });
        const outputs = await Promise.all(result.toolCalls.map((t) => runTool(t.name, t.input)));
        session.addToolResults(
          outputs.map((r, i) => {
            r.effects.sans.forEach((s) => known.sans.add(s));
            r.effects.positions.forEach((p) => known.positions.add(p));
            if (r.effects.board) {
              boards.push(r.effects.board);
              emit({ type: "board", board: r.effects.board });
            }
            if (r.effects.proposal) {
              proposals.push(r.effects.proposal);
              emit({ type: "proposal", proposal: r.effects.proposal });
            }
            return { call: result.toolCalls[i], text: r.text, isError: r.isError };
          }),
        );
        continue;
      }

      // The answer is complete: check every move in it.
      const check = checkMoves(answer, { sans: known.sans, positions: known.positions });
      if (check.ok) {
        finalText = answer;
        break;
      }
      if (rewrites === 0) {
        rewrites++;
        emit({ type: "reset", reason: "Double-checking a move…" });
        answer = "";
        session.addUser([
          `[Automatic check, not from the user] Your reply mentioned moves that aren't legal in the positions discussed or weren't verified by a tool: ${check.unverified.join(", ")}. Check them with the tools, then write your whole reply again. If one of them is a move the user asked about that isn't legal, say so in words without writing the move in notation.`,
        ]);
        continue;
      }
      emit({ type: "reset", reason: "Falling back to the engine." });
      finalText = await fallbackAnswer(input.context, input.question);
      emit({ type: "text", delta: finalText });
    }
    finalText ??= answer || "I ran out of steps on that one. Try asking a narrower question.";
  } catch (e) {
    if (signal?.aborted) return;
    emit({ type: "error", message: describeError(e, setup.provider) });
    return;
  }

  await db
    .update(coachThreads)
    .set({
      history: session.history,
      known: { sans: [...known.sans].slice(-2000), positions: [...known.positions].slice(-500) },
      updatedAt: new Date(),
    })
    .where(eq(coachThreads.id, thread.id));
  await db.insert(coachMessages).values([
    { threadId: thread.id, role: "user", text: input.question, extras: input.context ? { screen: input.context.screen } : null, createdAt: now },
    {
      threadId: thread.id,
      role: "assistant",
      text: finalText,
      extras: { boards, proposals, model: session.model },
      createdAt: new Date(),
    },
  ]);
  emit({ type: "done", text: finalText });
}

function statusFor(tool: string): string {
  switch (tool) {
    case "analyze_position":
    case "evaluate_move":
      return "Checking with the engine…";
    case "opening_stats":
    case "master_games":
      return "Looking up the opening database…";
    case "lookup_opening":
      return "Looking in the lesson library…";
    case "my_stats":
    case "my_games":
      return "Looking at your games…";
    default:
      return "Working on it…";
  }
}

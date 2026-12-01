import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db/client";
import { explanations } from "@/db/schema";
import { playUci, positionKey, sanToUci, uciToSan } from "@/lib/chess/position";
import { checkMoves } from "@/lib/coach/legality";
import { latestRating } from "../profile";
import { currentSetup, structuredJson } from "./providers";
import { runTool } from "./tools";

export interface Explanation {
  explanation: string;
  /** The idea in a few words: "Loose pieces drop off", "Develop before attacking". */
  concept: string;
  arrows: { from: string; to: string }[];
}

const SCHEMA = {
  type: "object" as const,
  properties: {
    explanation: { type: "string", description: "Two to four short sentences for a beginner. Moves in SAN." },
    concept: { type: "string", description: "The idea behind it in two to six words." },
    arrows: {
      type: "array",
      description: "Up to three arrows that show the point on the board.",
      items: {
        type: "object",
        properties: { from: { type: "string" }, to: { type: "string" } },
        required: ["from", "to"],
        additionalProperties: false,
      },
    },
  },
  required: ["explanation", "concept", "arrows"],
  additionalProperties: false,
};

const SYSTEM = `You explain one chess move to a newer player (roughly 400 to 1600), using only the facts you are given: an engine comparison, tactical facts and the opening name. Never add a move, line or evaluation that isn't in the facts. Write moves in standard algebraic notation. Short sentences, one idea, define any term you use. Say what was wrong with the move (or why it was good), what the better move does, and the lesson to take into the next game.`;

const bandOf = (r: number | null) => (r === null ? "unknown" : r < 900 ? "beginner" : r < 1300 ? "novice" : r < 1700 ? "club" : "strong");

/** The cache key for a move's explanation at your level, or null when the move isn't legal there. */
async function cacheKey(fen: string, move: string): Promise<{ key: string; uci: string; rating: number | null; level: string } | null> {
  const uci = sanToUci(fen, move) ?? (playUci(fen, move) ? move : null);
  if (!uci) return null;
  const rating = (await latestRating().catch(() => null))?.rating ?? null;
  const level = bandOf(rating);
  return { key: `${positionKey(fen)}|${uci}|${level}`, uci, rating, level };
}

/** True when the coach has already written (and checked) this move's explanation. */
export async function hasExplanation(fen: string, move: string): Promise<boolean> {
  const k = await cacheKey(fen, move);
  return !!k && !!(await db.query.explanations.findFirst({ where: eq(explanations.key, k.key) }));
}

/**
 * A coach explanation of one move (PLAN.md 6.5): engine and motif facts in,
 * structured teaching out, cached by position + move + level. Returns null
 * when there's no key or the explanation can't be verified, so the caller
 * keeps the written template.
 */
export async function explainMove(fen: string, move: string): Promise<Explanation | null> {
  const setup = await currentSetup();
  if (!setup) return null;
  const k = await cacheKey(fen, move);
  if (!k) return null;
  const { key, uci, rating, level } = k;
  const hit = await db.query.explanations.findFirst({ where: eq(explanations.key, key) });
  if (hit) return hit.data as Explanation;

  const facts = await runTool("evaluate_move", { fen, move: uci });
  if (facts.isError) return null;
  const known = { sans: facts.effects.sans, positions: [fen, ...facts.effects.positions] };
  let prompt = `Level: ${level}${rating ? ` (about ${rating})` : ""}.
Position (FEN): ${fen}
Move played: ${uciToSan(fen, uci)}
Facts (from the engine and the app):
${facts.text}`;

  for (let attempt = 0; attempt < 2; attempt++) {
    let r: { data: Explanation; model: string } | null;
    try {
      r = await structuredJson<Explanation>(setup, SYSTEM, prompt, SCHEMA);
    } catch {
      return null;
    }
    if (!r || typeof r.data?.explanation !== "string" || typeof r.data.concept !== "string") return null;
    const out: Explanation = {
      explanation: r.data.explanation,
      concept: r.data.concept,
      arrows: (Array.isArray(r.data.arrows) ? r.data.arrows : []).filter((a) => /^[a-h][1-8]$/.test(a?.from) && /^[a-h][1-8]$/.test(a?.to)).slice(0, 3),
    };
    const check = checkMoves(`${out.explanation} ${out.concept}`, known);
    if (check.ok) {
      await db.insert(explanations).values({ key, data: out, model: r.model, createdAt: new Date() }).onConflictDoNothing();
      return out;
    }
    prompt += `

Your previous answer mentioned moves that aren't in the facts or aren't legal here: ${check.unverified.join(", ")}. Use only moves from the facts.`;
  }
  return null;
}

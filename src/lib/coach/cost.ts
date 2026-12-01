/**
 * Rough cost of a batch of coach explanations, shown before anything is sent
 * (PLAN-3 phase 21: the coach never runs without you seeing this first).
 * Per-token prices for the Claude models, from Anthropic's published price
 * list (US dollars per million tokens). Gemini prices aren't listed here, so
 * those show tokens only.
 */
export const CLAUDE_PRICES: Record<string, { input: number; output: number }> = {
  "claude-opus-5-5": { input: 4, output: 20 },
  "claude-sonnet-5-5": { input: 2, output: 10 },
  "claude-haiku-5-5": { input: 0.1, output: 0.5 },
};

/** One explanation: the facts and instructions in, a short answer (and the model's thinking) out. */
export const PER_EXPLANATION = { input: 1_500, output: 1_500 };

export interface PassEstimate {
  calls: number;
  inputTokens: number;
  outputTokens: number;
  /** Dollars for the expected calls; an answer that names an unchecked move is asked for once more, so it can reach twice this. */
  usd: number | null;
}

export function estimatePass(model: string, explanations: number): PassEstimate {
  const inputTokens = explanations * PER_EXPLANATION.input;
  const outputTokens = explanations * PER_EXPLANATION.output;
  const price = CLAUDE_PRICES[model];
  const usd = price ? (inputTokens * price.input + outputTokens * price.output) / 1_000_000 : null;
  return { calls: explanations, inputTokens, outputTokens, usd };
}

/** "$0.04", or "under a cent". */
export function formatUsd(usd: number): string {
  if (usd < 0.01) return "under a cent";
  return `$${usd.toFixed(2)}`;
}

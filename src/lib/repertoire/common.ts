/** Where the numbers behind a common mistake come from (PLAN-3 section 4: "at your level" has three sources; phase 29 adds Maia). */
export type CommonSource = "mine" | "club" | "lichess" | "maia";

export const SOURCE_LABEL: Record<CommonSource, string> = {
  mine: "your opponents",
  club: "club players in your databases",
  lichess: "Lichess players at your rating",
  maia: "players at your rating, by Maia's prediction,",
};

/** "7% of club players in your databases play 4…Nxe4 here." */
export function shareSentence(share: number, source: string, san: string, moveLabel: string): string {
  const pct = Math.max(1, Math.round(share * 100));
  return `${pct}% of ${SOURCE_LABEL[source as CommonSource] ?? source} play ${moveLabel}${san} here.`;
}

/** "The engine rates it 1.5 pawns worse than the best reply." */
export function lossSentence(loss: number): string {
  return loss >= 15 ? "The engine says it loses by force." : `The engine rates it ${loss.toFixed(1)} pawns worse than the best reply.`;
}

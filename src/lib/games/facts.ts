import { resultOverlay } from "./result";

/** One fact of a game, as shown under its title: a coloured tag, some words, and a figure in bold, any of the three. */
export interface GameFact {
  /** The result as a tag: "Won", "Lost", "Draw", "1-0". */
  pill?: string;
  tone?: "good" | "bad" | "draw";
  text?: string;
  /** The figure that matters in this fact (a rating), set in bold. */
  strong?: string;
}

/** How a game ended, as it reads after the tag: "Won by checkmate", "Lost on time". */
const AFTER_TAG: Record<string, string> = { Checkmate: "by checkmate", Resignation: "by resignation", Stalemate: "by stalemate", "Time ran out": "on time" };

/**
 * The facts of one of your games or of someone else's, in the order they are read: the result and how
 * it came, when and where, the time control, then each player with their rating. In your own game the
 * opponent is named: "against 613" said a rating and left out whose it was.
 */
export function gameFacts(g: {
  white: string;
  black: string;
  whiteRating: number | null;
  blackRating: number | null;
  result: string;
  termination: string | null;
  you: "white" | "black" | null;
  /** "Friday", "20 Nov", or nothing when the day isn't known. */
  day: string | null;
  /** "Chess.com", "Lichess", "a PGN file". */
  site: string | null;
  timeControl: string | null;
  /** The event of a game that is not yours, with its year. */
  event?: string | null;
}): GameFact[] {
  const out: GameFact[] = [];
  const how = g.termination?.trim() || null;
  if (g.you) {
    const won = (g.result === "1-0" && g.you === "white") || (g.result === "0-1" && g.you === "black");
    const drawn = g.result === "1/2-1/2";
    const lost = !won && !drawn && (g.result === "1-0" || g.result === "0-1");
    const word = won ? "Won" : drawn ? "Draw" : lost ? "Lost" : null;
    // How it ended, after the tag, in small letters: "Draw by repetition" after a "Draw" tag doesn't say the word twice.
    const said = how && word && how.toLowerCase().startsWith(word.toLowerCase());
    const rest = how ? (said ? how.slice(word!.length).replace(/^[,\s]+/, "") : (AFTER_TAG[how] ?? `${how.charAt(0).toLowerCase()}${how.slice(1)}`)) : null;
    if (word) out.push({ pill: word, tone: won ? "good" : drawn ? "draw" : "bad", text: rest || undefined });
    else if (how) out.push({ text: how });
  } else {
    // Someone else's game: the score as the tag, then who won and how, as the result drawn over the board says it.
    const r = resultOverlay(g.result, { white: g.white, black: g.black }, null, how);
    if (r) out.push({ pill: r.score, tone: "draw", text: r.words });
    if (g.event) out.push({ text: g.event });
  }
  const when = [g.day, g.site].filter(Boolean).join(g.day && g.site ? " on " : "");
  if (when) out.push({ text: when });
  if (g.timeControl) out.push({ text: g.timeControl });
  if (g.you) {
    const mine = g.you === "white" ? g.whiteRating : g.blackRating;
    const theirs = g.you === "white" ? g.blackRating : g.whiteRating;
    out.push({ text: `You, ${g.you === "white" ? "White" : "Black"}`, strong: mine ? String(mine) : undefined });
    out.push({ text: g.you === "white" ? g.black : g.white, strong: theirs ? String(theirs) : undefined });
  } else {
    // The names are the title; a player is said again here only with a rating to go with the name.
    if (g.whiteRating) out.push({ text: g.white, strong: String(g.whiteRating) });
    if (g.blackRating) out.push({ text: g.black, strong: String(g.blackRating) });
  }
  return out;
}

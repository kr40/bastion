import type { ReactNode } from "react";
import { MoveText } from "@/components/board/MoveText";
import type { MoveKind } from "@/lib/chess/types";
import { splitMoves } from "@/lib/text/moves";
import { splitNumbers } from "@/lib/text/numbers";
import { MoveIcon } from "./MoveIcon";

/**
 * What a line of text IS (PLAN-9, "easy to scan"). A panel is read in one glance or not at all, so every
 * panel has one thing read first, at most two read second, and the rest is quiet. A screen says which
 * a line is by using one of these; how each looks is decided here and nowhere else.
 *
 *   Fact    read first: the task or the answer ("Find the winning move for Black", "You won")
 *   Value   read second: the fact that explains it (the opening's name, a count, the opponent's move)
 *   Label   quiet: the name of a value, a unit, where something came from
 *   Hint    quiet: an explanation, a tip, anything that can be skipped
 *   Move    a move, the same face and weight wherever it is written, with its sign when it has one
 *   Num     a number inside a sentence: strong, so the sentence around it can be quiet
 *   Meaning colour that says good, bad or take care; colour is used for nothing else
 *   Stat    a label over its value
 *
 * The rules they keep: a label never looks like its value; a move always looks like a move; colour
 * means something or is not used; and none of them changes the height of a line, so a panel that
 * takes them up does not move.
 */
export const TEXT = {
  /** Read first. One per panel. */
  fact: "font-display text-lead font-semibold text-ink",
  /** Read second. At most two per panel. */
  value: "font-semibold text-ink",
  /** The name of a value, a unit, a source. */
  label: "text-caption text-ink-soft",
  /** An explanation or a tip. */
  hint: "text-small text-ink-soft",
  /** A number in a sentence. */
  num: "tabular font-semibold text-ink",
  /** A move, wherever it is written. */
  move: "font-semibold text-ink",
} as const;

/** The name of a control: a legend over a group of buttons, the label of a field. Quiet; the choice made is the value. */
export const FIELD_LABEL = "text-small text-ink-soft";

/**
 * The name of a row in a list where every row is a link (an opening, a course, a game). Strong ink, and it
 * underlines under the pointer: a column of brass names leaves the eye nowhere to land, and brass is kept
 * for the one action on the page.
 */
export const ROW_LINK = "font-semibold text-ink underline-offset-2 hover:underline";

/**
 * A small action repeated on every row of a list ("Open", "Lesson", "Games"). Quiet, and underlined so that it
 * still reads as a link without colour: brass on every row is a column of brass.
 */
export const ROW_ACTION = "font-semibold text-ink-soft underline decoration-line-strong underline-offset-2 hover:text-ink hover:decoration-ink";

/**
 * A heading over a group of rows inside a page or a panel ("As White", "Their games", "Back up"). A size
 * larger than a row and in full ink, so that the eye finds the groups before it reads the rows: at the size
 * of a row it was lost among them.
 */
export const GROUP_HEAD = "font-sans text-lead font-semibold text-ink";

const TONE = { good: "text-good", bad: "text-blunder", care: "text-inaccuracy" } as const;
export type Tone = keyof typeof TONE;

type Line = { children: ReactNode; className?: string; id?: string };

/** Read first: the task or the answer. Alone on its line, one per panel. */
export function Fact({ children, className = "", id, as: As = "p", big = false }: Line & { as?: "p" | "h2" | "h3" | "div"; /** A final result, a size larger. */ big?: boolean }) {
  return (
    <As id={id} className={`font-display font-semibold text-ink ${big ? "text-h3" : "text-lead"} ${className}`}>
      {children}
    </As>
  );
}

/** Read second: the fact that explains the first. `tone` only when the value itself is good or bad news. */
export function Value({ children, className = "", id, tone, as: As = "span" }: Line & { tone?: Tone; as?: "span" | "p" | "h2" | "h3" | "dd" | "div" }) {
  return (
    <As id={id} className={`font-semibold ${tone ? TONE[tone] : "text-ink"} ${className}`}>
      {children}
    </As>
  );
}

/** Quiet: the name of a value, a unit, where something came from. */
export function Label({ children, className = "", id, as: As = "span" }: Line & { as?: "span" | "p" | "dt" | "div" }) {
  return (
    <As id={id} className={`${TEXT.label} ${className}`}>
      {children}
    </As>
  );
}

/** Quiet: an explanation or a tip. Longer than two lines, it belongs behind a "?" instead. */
export function Hint({ children, className = "", id, as: As = "p" }: Line & { as?: "p" | "span" | "div" }) {
  return (
    <As id={id} className={`${TEXT.hint} ${className}`}>
      {children}
    </As>
  );
}

/** A number inside a sentence: "you punished 121 of 166 chances". */
export function Num({ children, tone }: { children: ReactNode; tone?: Tone }) {
  return <span className={`tabular font-semibold ${tone ? TONE[tone] : "text-ink"}`}>{children}</span>;
}

/** Good news, bad news or a warning, said in colour. The words must say it too: colour is never the only sign. */
export function Meaning({ tone, children, className = "" }: { tone: Tone; children: ReactNode; className?: string }) {
  return <span className={`font-semibold ${TONE[tone]} ${className}`}>{children}</span>;
}

/**
 * A move inside a sentence or a list: "8…Ng4", with the sign of its kind when it has one. The number is
 * quiet and the move is strong, so the eye finds the move.
 */
export function Move({ san, number, kind, className = "" }: { san: string; /** "8." or "8…" */ number?: string | false | null; kind?: MoveKind; className?: string }) {
  return (
    <span className={`whitespace-nowrap ${className}`}>
      {number && <span className="chess-mono text-ink-faint">{number}</span>}
      <MoveText san={san} className={TEXT.move} />
      {kind && (
        <span className="ml-1 inline-block align-[-0.2em]">
          <MoveIcon kind={kind} size={16} />
        </span>
      )}
    </span>
  );
}

/**
 * A label over its value, for a number that has a name ("Rating 1058", "Games 50"). In a row of several,
 * put them in a <dl>; alone, it stands as it is. `strong` makes the value the thing read first on its panel.
 */
export function Stat({ label, value, tone, strong = false, title, className = "" }: { label: ReactNode; value: ReactNode; tone?: Tone; strong?: boolean; title?: string; className?: string }) {
  return (
    <div title={title} className={`min-w-0 ${className}`}>
      <dt className={TEXT.label}>{label}</dt>
      <dd className={`tabular font-semibold leading-tight ${strong ? "font-display text-lead" : "text-body"} ${tone ? TONE[tone] : "text-ink"}`}>{value}</dd>
    </div>
  );
}

/**
 * Words with the moves in them drawn as moves: "Your opponent just played Ng4. Punish it." Many
 * sentences in the app are made on the server as plain words; this finds the moves in them
 * (src/lib/text/moves.ts) so that they look like moves all the same.
 */
export function WithMoves({ text }: { text: string }) {
  return (
    <>
      {splitMoves(text).map((piece, i) => (typeof piece === "string" ? piece : <Move key={i} san={piece.san} number={piece.number} />))}
    </>
  );
}

/**
 * Words with the figures in them drawn strong: "After two losses in a row you score 37% (8 games)". For a
 * sentence the server made as plain words; one written in a screen puts its figures in a Num itself.
 * The finder (src/lib/text/numbers.ts) leaves moves, squares and years alone.
 */
export function WithNumbers({ text }: { text: string }) {
  return (
    <>
      {splitNumbers(text).map((piece, i) => (typeof piece === "string" ? piece : <Num key={i}>{piece.n}</Num>))}
    </>
  );
}

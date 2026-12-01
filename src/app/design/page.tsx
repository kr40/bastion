import type { Metadata } from "next";
import { RotateCcw } from "lucide-react";
import type { ReactNode } from "react";
import { Board } from "@/components/board/Board";
import { BoardSkeleton } from "@/components/board/BoardSkeleton";
import { MoveText } from "@/components/board/MoveText";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { MoveBadge } from "@/components/ui/MoveBadge";
import { MOVE_KINDS } from "@/lib/chess/types";
import { More, Why } from "@/components/ui/More";
import { Pips, ProgressBar, ProgressDots, ProgressRing, ShareBar } from "@/components/ui/Progress";
import { Term } from "@/components/ui/Term";
import { Fact, Hint, Label, Meaning, Move, Num, Stat, Value, WithMoves } from "@/components/ui/Text";
import { describeAdvantageNeutral } from "@/lib/chess/analysis";

export const metadata: Metadata = { title: "Design system" };

const SWATCHES = [
  ["paper", "App background"],
  ["surface", "Raised panels"],
  ["ink", "Text"],
  ["ink-soft", "Secondary text"],
  ["line", "Hairlines"],
  ["brass", "The one accent"],
  ["square-light", "Board, buff"],
  ["square-dark", "Board, green"],
  ["frame", "Board frame"],
  ["good", "Good move"],
  ["inaccuracy", "Inaccuracy"],
  ["mistake", "Mistake"],
  ["blunder", "Blunder"],
] as const;

const TYPE = [
  ["text-h1 font-display", "Heading 1", "Your session for today"],
  ["text-h2 font-display", "Heading 2", "Lost to rookpusher_88"],
  ["text-h3 font-display", "Heading 3", "Three moments worth a look"],
  ["text-lead", "Lead", "You walked into the Fried Liver Attack on move 6."],
  ["text-body", "Body", "Block the bishop and strike back in the center. This is the main move, and it gains time."],
  ["text-small text-ink-soft", "Small", "Tuesday on Lichess, Rapid 10+0."],
  ["text-caption text-ink-faint", "Caption", "Your winning chances"],
] as const;

function Section({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <section className="border-t border-line pt-8">
      <h2 className="text-h3">{title}</h2>
      {note && <p className="mt-1 max-w-[60ch] text-small text-ink-soft">{note}</p>}
      <div className="mt-6">{children}</div>
    </section>
  );
}

export default function DesignPage() {
  return (
    <div className="mx-auto flex max-w-[1100px] flex-col gap-12">
      <header>
        <h1 className="text-[2.25rem] leading-[1.08] sm:text-h1">Design system</h1>
        <p className="mt-3 max-w-[60ch] text-lead text-ink-soft">
          Every component and state in one place. New screens are built from these. The reasoning lives in docs/DESIGN.md.
        </p>
      </header>

      <Section title="Color" note="Switch the theme in the navigation to check both. Move-quality colors always come with an icon and a word.">
        <ul className="grid grid-cols-2 gap-4 sm:grid-cols-4 lg:grid-cols-7">
          {SWATCHES.map(([token, use]) => (
            <li key={token}>
              <span
                className="block h-14 rounded-control border border-line"
                style={{ background: `var(--${token})` }}
              />
              <span className="mt-2 block text-small font-semibold">{token}</span>
              <span className="block text-caption text-ink-soft">{use}</span>
            </li>
          ))}
        </ul>
      </Section>

      <Section title="Type" note="Geist for everything read as words, headings included. JetBrains Mono for everything read as chess: moves, clocks, evaluations, the board’s letters. Young Serif and other text faces can be chosen in Settings.">
        <ul className="flex flex-col gap-5">
          {TYPE.map(([cls, name, sample]) => (
            <li key={name} className="grid gap-1 sm:grid-cols-[8rem_1fr] sm:items-baseline">
              <span className="text-caption text-ink-faint">{name}</span>
              <span className={cls}>{sample}</span>
            </li>
          ))}
          <li className="grid gap-1 sm:grid-cols-[8rem_1fr] sm:items-baseline">
            <span className="text-caption text-ink-faint">Notation</span>
            <span className="text-body">
              <MoveText san="Nxd5" /> <MoveText san="Bb5+" /> <MoveText san="Qxe5+" /> <MoveText san="Rf4" />{" "}
              <MoveText san="Kxf7" /> <MoveText san="O-O-O" /> <MoveText san="exd5" />
            </span>
          </li>
          <li className="grid gap-1 sm:grid-cols-[8rem_1fr] sm:items-baseline">
            <span className="text-caption text-ink-faint">Glossary term</span>
            <span className="text-body">
              White can win a piece with a <Term k="fork" />, because your bishop is caught in a <Term k="pin" />.
            </span>
          </li>
        </ul>
      </Section>

      <Section
        title="What a line is"
        note="Every panel has one thing read first, at most two read second, and the rest is quiet. A screen says which a line is with one of these pieces (components/ui/Text.tsx); how each looks is decided there. Color is kept for meaning: good, bad, take care, and the one action to take."
      >
        <ul className="flex flex-col gap-4">
          {(
            [
              ["Fact", "Read first: the task or the answer", <Fact key="f">Find the winning move for Black</Fact>],
              ["Value", "Read second: the fact that explains it", <Value key="v">Scandinavian Defense</Value>],
              ["Label", "Quiet: the name of a value, a source", <Label key="l">From your game against HAKAN0640</Label>],
              ["Hint", "Quiet: an explanation, a tip", <Hint key="h">A hint shows which piece to move; a puzzle solved with one is not rated.</Hint>],
              [
                "Move",
                "A move, the same wherever it is written",
                <span key="m" className="text-body text-ink-soft">
                  Your opponent just played <Move san="Ng4" number="8." />. In the game you played <Move san="f5" number="8…" kind="blunder" />.
                </span>,
              ],
              [
                "Num",
                "A number in a sentence",
                <span key="n" className="text-small text-ink-soft">
                  In your games you punished <Num>121</Num> of <Num>166</Num> chances like this.
                </span>,
              ],
              [
                "Meaning",
                "Color that says good, bad or take care",
                <span key="g" className="flex flex-wrap gap-x-5 text-body">
                  <Meaning tone="good">You found it</Meaning>
                  <Meaning tone="bad">The chance went by</Meaning>
                  <Meaning tone="care">Seen twice this month</Meaning>
                </span>,
              ],
              ["WithMoves", "Plain words from the server, moves found in them", <span key="w" className="text-body text-ink-soft"><WithMoves text="Punish 8.Ng4 with 8…Qxf2+, and castle with O-O after that." /></span>],
            ] as const
          ).map(([name, what, sample]) => (
            <li key={name} className="grid gap-1 sm:grid-cols-[8rem_16rem_1fr] sm:items-baseline">
              <span className="chess-mono text-caption text-ink">{name}</span>
              <span className="text-caption text-ink-faint">{what}</span>
              <span>{sample}</span>
            </li>
          ))}
        </ul>
        <dl className="mt-8 flex flex-wrap gap-x-10 gap-y-4">
          <Stat label="Rating" value="1058" strong />
          <Stat label="Games" value="50" />
          <Stat label="Won" value="62%" tone="good" />
          <Stat label="Lost on time" value="7" tone="bad" />
        </dl>
        <div className="mt-8 grid gap-6 lg:grid-cols-2">
          <div>
            <Label as="p">Before: every line the same weight, and the heading under the task larger than the task</Label>
            <div className="mt-2 rounded-panel border border-line p-4">
              <p className="font-display text-lead">Find the winning move for Black</p>
              <p className="mt-1.5 text-body">Your opponent just played Ng4. Punish it.</p>
              <p className="mt-5 text-small text-ink-soft">From Beat HAKAN0640</p>
              <p className="mt-1 font-display text-h3">Punish 8.Ng4</p>
              <p className="mt-1 text-small text-ink-soft">In your games you punished 121 of 166 chances like this.</p>
              <p className="mt-2 text-body text-ink-soft">In the game you found it.</p>
            </div>
          </div>
          <div>
            <Label as="p">After: the task first, the move and the numbers second, the rest quiet, green for the good news</Label>
            <div className="mt-2 rounded-panel border border-line p-4">
              <Fact>Find the winning move for Black</Fact>
              <p className="mt-1.5 text-body text-ink-soft">
                Your opponent just played <Move san="Ng4" number="8." />. Punish it.
              </p>
              <Label as="p" className="mt-5">
                From your win against HAKAN0640
              </Label>
              <Hint className="mt-1">
                You punished <Num>121</Num> of <Num>166</Num> chances like this. <Meaning tone="good">In the game you found it.</Meaning>
              </Hint>
            </div>
          </div>
        </div>
      </Section>

      <Section title="Buttons" note="One brass button per screen: the next step. Everything else is secondary or quiet.">
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="primary" size="lg">
            Start today&apos;s session
          </Button>
          <Button variant="primary" icon={<RotateCcw aria-hidden className="size-4" />}>
            Try this position again
          </Button>
          <Button variant="secondary">Connect an account</Button>
          <Button variant="quiet">Show the solution</Button>
          <Button variant="secondary" disabled>
            Unavailable
          </Button>
        </div>
      </Section>

      <Section title="Move quality">
        <div className="flex flex-wrap gap-x-5 gap-y-2">
          {MOVE_KINDS.map((k) => (
            <MoveBadge key={k} kind={k} />
          ))}
        </div>
      </Section>

      <Section
        title="Board"
        note="The printed tournament frame is the signature element. Brass arrows for ideas, green for the better move, red for what went wrong."
      >
        <div className="grid gap-10 md:grid-cols-2">
          <figure>
            <Board
              fen="r1bqkb1r/ppp2ppp/2n2n2/3Pp1N1/2B5/8/PPPP1PPP/RNBQK2R b KQkq - 0 5"
              orientation="black"
              lastMove={["e4", "d5"]}
              arrows={[
                { from: "f6", to: "d5", tone: "bad" },
                { from: "c6", to: "a5", tone: "good" },
                { from: "g5", to: "f7", tone: "muted" },
              ]}
              whiteWin={51.4}
              label="Arrows example"
            />
            <figcaption className="mt-2 text-small text-ink-soft">
              Review arrows, Black at the bottom, evaluation bar. {describeAdvantageNeutral(51.4)}.
            </figcaption>
          </figure>
          <figure>
            <Board
              fen="r1bqkb1r/pppp1ppp/2n2n2/4p1N1/2B1P3/8/PPPP1PPP/RNBQK2R b KQkq - 5 4"
              lastMove={["f3", "g5"]}
              marks={[
                { square: "f7", tone: "bad" },
                { square: "g5", tone: "focus" },
              ]}
              arrows={[{ from: "c4", to: "f7", tone: "brass" }]}
              label="Square marks example"
            />
            <figcaption className="mt-2 text-small text-ink-soft">Square marks: a weak square and a piece to look at.</figcaption>
          </figure>
          <figure>
            <Board
              fen="rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"
              interactive
              label="Playable board"
            />
            <figcaption className="mt-2 text-small text-ink-soft">
              Playable: click or drag. Legal moves only, shown as dots.
            </figcaption>
          </figure>
          <figure>
            <BoardSkeleton />
            <figcaption className="mt-2 text-small text-ink-soft">Loading: same frame and size, no layout shift.</figcaption>
          </figure>
        </div>
      </Section>

      <Section title="Numbers as pictures" note="Progress is drawn, not written. Each of these carries its sentence for a screen reader. A list row is a name, a state and one of these; the explanation is behind More.">
        <div className="grid gap-x-10 gap-y-6 sm:grid-cols-2">
          <div className="flex flex-col gap-3">
            <p className="flex items-center justify-between gap-4 text-small">
              Five to do, two done <ProgressDots done={2} total={5} current={2} label="2 of 5 done" />
            </p>
            <p className="flex items-center justify-between gap-4 text-small">
              A round of answers <ProgressDots done={6} total={10} results={[true, true, false, true, true, false]} current={6} label="Question 7 of 10, 4 right so far" />
            </p>
            <p className="flex items-center justify-between gap-4 text-small">
              Skill tests <Pips on={1} total={3} label="1 of 3 skill tests passed" />
            </p>
            <p className="flex items-center gap-4 text-small">
              <span className="shrink-0">A chapter</span> <ProgressBar done={7} total={20} count label="7 of 20 solved" className="flex-1" />
            </p>
            <p className="flex items-center gap-4 text-small">
              <span className="shrink-0">A share</span> <ShareBar count part={501} whole={1541} label="501 of 1,541 mistakes" className="flex-1" />
            </p>
          </div>
          <div className="flex flex-col gap-4">
            <div className="flex items-center gap-3">
              <ProgressRing percent={10} label="10% of the checklist" />
              <ProgressRing percent={64} label="64% of the course" />
              <ProgressRing percent={100} tone="good" label="Finished" />
            </div>
            <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-small">
              <span className="font-semibold text-brass-text">Practice spotting free pieces</span>
              <Why>The sentence that explains the thing beside it. It opens under the line and closes again.</Why>
            </p>
            <More label="How this is counted">A few lines that used to sit on the page. They open here, in place, and close again.</More>
          </div>
        </div>
      </Section>

      <Section title="Empty and loading states">
        <div className="grid gap-8 md:grid-cols-[1.2fr_1fr]">
          <EmptyState
            title="No games yet"
            body="Connect your Lichess or Chess.com username and your recent games will appear here, already reviewed."
            action={<Button variant="secondary">Connect an account</Button>}
          />
          <div className="flex flex-col gap-3" aria-busy aria-label="Loading example">
            <div className="skeleton h-7 w-2/3" />
            <div className="skeleton h-4 w-full" />
            <div className="skeleton h-4 w-5/6" />
            <div className="skeleton mt-3 h-12 w-full" />
            <div className="skeleton h-12 w-full" />
          </div>
        </div>
      </Section>
    </div>
  );
}

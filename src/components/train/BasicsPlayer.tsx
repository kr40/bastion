"use client";

import { Lightbulb, RotateCcw } from "lucide-react";
import Link from "next/link";
import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import { Board } from "@/components/board/Board";
import { BoardControls, useBrowse } from "@/components/board/BoardControls";
import { PlayerBar } from "@/components/board/PlayerBar";
import { useBoardKeys } from "@/components/workspace/useBoardKeys";
import { MoveText } from "@/components/board/MoveText";
import { Button, ButtonLink } from "@/components/ui/Button";
import type { BasicsItem, EndgameItem, MateItem, SafetyItem } from "@/data/basics";
import { gameEnd, playUci, sideToMove, uciSquares, uciToSan } from "@/lib/chess/position";
import { forcingMates, toughestReply } from "@/lib/chess/safety";
import type { BoardArrow, SquareMark } from "@/lib/chess/types";
import { getActiveEngine } from "@/lib/engine/active";
import { engineMove } from "@/lib/engine/play";
import { useCoachScreen } from "@/lib/coach/screen";
import { Workspace } from "@/components/workspace/Workspace";
import { PromptCard } from "@/components/train/DrillFrame";

const ROLE_NAME: Record<string, string> = { p: "Pawn", n: "Knight", b: "Bishop", r: "Rook", q: "Queen" };

const GOAL_TITLE: Record<EndgameItem["goal"], string> = { mate: "Checkmate the king", promote: "Make a queen", win: "Win it", draw: "Hold the draw" };

/** Queens of one side on the board. */
const queens = (fen: string, side: "white" | "black") => [...fen.split(" ")[0]].filter((c) => c === (side === "white" ? "Q" : "q")).length;

/** Only a king left for that side. */
const bareKing = (fen: string, side: "white" | "black") => ![...fen.split(" ")[0]].some((c) => (side === "white" ? /[PNBRQ]/ : /[pnbrq]/).test(c));

function saveDone(id: string, slug = "basics") {
  void fetch("/api/lessons", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ slug, chapter: id, mistakes: 0 }),
  }).catch(() => {});
}

/** Your winning chances (0-100) in a position, from a quick engine look; null if the engine can't answer. */
async function chancesFor(fen: string, you: "white" | "black"): Promise<number | null> {
  try {
    const { engine } = await getActiveEngine();
    const r = await engine.analyse(fen, { depth: 16, movetime: 2500, multiPv: 1 });
    const w = r?.lines[0]?.whiteWin;
    return w === undefined ? null : you === "white" ? w : 100 - w;
  } catch {
    return null;
  }
}

/** The exercise's section and title, for the workspace header each kind of exercise draws. */
const Heading = createContext<{ section: string; title: string; course?: boolean }>({ section: "", title: "" });

export function BasicsPlayer({
  item,
  section,
  next,
  slug = "basics",
}: {
  item: BasicsItem;
  section: string;
  next: { id: string; title: string; href?: string } | null;
  /** Where progress is saved: "basics", or "endgames" for the endgame course. */
  slug?: string;
}) {
  return (
    <Heading.Provider value={{ section, title: item.title, course: slug === "endgames" }}>
      {item.kind === "mate" && <MatePlayer item={item} next={next} />}
      {item.kind === "endgame" && <EndgamePlayer item={item} next={next} slug={slug} />}
      {item.kind === "safety" && <SafetyPlayer item={item} next={next} />}
    </Heading.Provider>
  );
}

function Layout({ board, children, underBoard, boardTop, boardBottom }: { board: React.ReactNode; children: React.ReactNode; underBoard?: React.ReactNode; boardTop?: React.ReactNode; boardBottom?: React.ReactNode }) {
  const h = useContext(Heading);
  return (
    <Workspace back={h.course ? { href: "/learn/endgames", label: "Endgames" } : { href: "/train/basics", label: "Checkmates and tactics" }} eyebrow={h.section} title={h.title} board={board} underBoard={underBoard} boardTop={boardTop} boardBottom={boardBottom} live>
      {children}
    </Workspace>
  );
}

function NextButtons({ next, onAgain }: { next: { id: string; title: string; href?: string } | null; onAgain: () => void }) {
  const heading = useContext(Heading);
  const course = !!heading.course;
  return (
    <div className="mt-4 flex flex-wrap gap-2">
      {next ? (
        <ButtonLink href={next.href ?? `/train/basics/${next.id}`} variant="primary">
          Next: {next.title}
        </ButtonLink>
      ) : (
        <ButtonLink href={course ? "/learn/endgames" : "/train/basics"} variant="primary">
          {course ? "Back to the endgame course" : "Back to the basics"}
        </ButtonLink>
      )}
      <ButtonLink href="/" variant="secondary">
        Back to today&apos;s session
      </ButtonLink>
      <Button variant="quiet" onClick={onAgain} icon={<RotateCcw aria-hidden className="size-4" />}>
        Do it again
      </Button>
    </div>
  );
}

const sideName = (fen: string) => (sideToMove(fen) === "white" ? "White" : "Black");

/** A mate lesson: the shape first, then (when the lesson has one) a second example of how it comes about. */
function MatePlayer({ item, next }: { item: MateItem; next: { id: string; title: string } | null }) {
  const [second, setSecond] = useState(false);
  const again = item.again;
  const shown: MateItem = second && again ? { ...item, fen: again.fen, mateIn: again.mateIn, intro: again.intro, hint: again.hint, outro: again.outro } : item;
  return (
    <MateBoard
      key={second ? "second" : "first"}
      item={shown}
      next={next}
      step={again ? (second ? 2 : 1) : 0}
      onSecond={again && !second ? () => setSecond(true) : undefined}
      onFirst={second ? () => setSecond(false) : undefined}
      theme={item.theme}
    />
  );
}

function MateBoard({
  item,
  next,
  step,
  onSecond,
  onFirst,
  theme,
}: {
  item: MateItem;
  next: { id: string; title: string } | null;
  /** 1 or 2 when the lesson has two examples, 0 when it has one. */
  step: 0 | 1 | 2;
  /** Set on the first of two examples: goes on to the second. The lesson is done only after the last one. */
  onSecond?: () => void;
  onFirst?: () => void;
  theme?: string;
}) {
  const you = sideToMove(item.fen);
  const firstMoves = useMemo(() => forcingMates(item.fen, item.mateIn), [item]);
  const [fens, setFens] = useState([item.fen]);
  const [last, setLast] = useState<string | null>(null);
  const [status, setStatus] = useState<"play" | "wrong" | "done">("play");
  const [hint, setHint] = useState<"none" | "text" | "arrow">("none");
  const [token, setToken] = useState(0);
  const fen = fens.at(-1)!;
  const nav = useBrowse(fens.length, token);
  const [orientation, setOrientation] = useState(you);
  const flip = () => setOrientation((o) => (o === "white" ? "black" : "white"));
  useBoardKeys({ prev: nav.prev, next: nav.next, first: nav.first, last: nav.last, flip });
  useCoachScreen({
    screen: "Basics exercise",
    fen,
    orientation: you,
    opening: item.title,
    note: status === "done" ? undefined : "They're working on this exercise. Hint rather than give the answer, unless they ask.",
  });

  const reset = () => {
    setFens([item.fen]);
    setLast(null);
    setStatus("play");
    setHint("none");
    setToken((t) => t + 1);
  };

  const onMove = (uci: string) => {
    const after = playUci(fen, uci);
    if (!after) return;
    if (gameEnd(after)?.kind === "checkmate") {
      setFens([...fens, after]);
      setLast(uci);
      setStatus("done");
      if (!onSecond) saveDone(item.id);
      return;
    }
    if (item.mateIn === 2 && fens.length === 1 && firstMoves.some((m) => uciToSan(fen, m) === uciToSan(fen, uci))) {
      setFens([...fens, after]);
      setLast(uci);
      // The defence replies after a beat.
      const reply = toughestReply(after);
      setTimeout(() => {
        if (!reply) return;
        setFens((f) => [...f, playUci(after, reply)!]);
        setLast(reply);
      }, 600);
      return;
    }
    setStatus("wrong");
    setToken((t) => t + 1);
  };

  const arrows: BoardArrow[] = hint === "arrow" && fens.length === 1 && firstMoves[0] ? [{ from: firstMoves[0].slice(0, 2), to: firstMoves[0].slice(2, 4), tone: "brass" }] : [];
  const yourTurn = status !== "done" && sideToMove(fen) === you;

  return (
    <Layout
      underBoard={<BoardControls fen={fens[nav.index]} orientation={orientation} onFlip={flip} nav={nav} backToLive={!nav.live ? nav.last : undefined} />}
      board={
        <Board
          fen={fens[nav.index]}
          orientation={orientation}
          lastMove={last && nav.live ? uciSquares(last) : undefined}
          arrows={nav.live ? arrows : []}
          interactive={yourTurn && nav.live}
          onWheelStep={(d) => (d < 0 ? nav.prev() : nav.next())}
          onMove={onMove}
          resetToken={token}
          label={`${item.title}. ${sideName(item.fen)} to play.`}
        />
      }
    >
      {step > 0 && <p className="mb-1 text-small text-ink-soft">{step === 1 ? "Example 1 of 2: the shape" : "Example 2 of 2: how it comes about"}</p>}
      <p className="max-w-[60ch] text-lead text-ink-soft">{item.intro}</p>
      {/* The puzzles of this mate, there on every step of the lesson and not only at its end. */}
      {theme && (
        <p className="mt-2 text-small">
          <Link href={`/train/puzzles?theme=${theme}`} className="font-semibold text-brass-text underline-offset-2 hover:underline">
            Puzzles that end in this mate
          </Link>
          <span className="mx-2 text-ink-faint">|</span>
          <Link href={`/train/tactics/${theme}`} className="font-semibold text-brass-text underline-offset-2 hover:underline">
            Eight examples from real games
          </Link>
        </p>
      )}
      {status === "done" ? (
        <PromptCard stacked tone="good" title="Checkmate">
          {item.outro}
          {onSecond ? (
            <div className="mt-4 flex flex-wrap gap-2">
              <Button variant="primary" onClick={onSecond}>
                Second example
              </Button>
              <Button variant="quiet" onClick={reset} icon={<RotateCcw aria-hidden className="size-4" />}>
                Do it again
              </Button>
            </div>
          ) : (
            <>
              {theme && (
                <div className="mt-4">
                  <ButtonLink href={`/train/tactics/${theme}`} variant="secondary">
                    Next: eight examples from real games
                  </ButtonLink>
                </div>
              )}
              <NextButtons next={next} onAgain={onFirst ?? reset} />
            </>
          )}
        </PromptCard>
      ) : (
        <PromptCard stacked tone={status === "wrong" ? "bad" : undefined} title={status === "wrong" ? "Not mate yet" : `Mate in ${item.mateIn === 1 ? "one" : "two"}`}>
          {status === "wrong" ? "That doesn't force mate. Try again." : `Find ${sideName(item.fen)}'s ${item.mateIn === 1 ? "mating move" : "first move"}.`}
          {hint !== "none" && (
            <p className="mt-3 flex gap-2 text-ink-soft">
              <Lightbulb aria-hidden className="mt-1 size-4 shrink-0 text-brass-text" />
              {item.hint}
            </p>
          )}
          <div className="mt-4 flex flex-wrap gap-2">
            {hint === "none" && (
              <Button variant="secondary" onClick={() => setHint("text")} icon={<Lightbulb aria-hidden className="size-4" />}>
                Give me a hint
              </Button>
            )}
            {hint !== "arrow" && fens.length === 1 && (
              <Button variant="quiet" onClick={() => setHint("arrow")}>
                Show the solution
              </Button>
            )}
            {fens.length > 1 && (
              <Button variant="quiet" onClick={reset} icon={<RotateCcw aria-hidden className="size-4" />}>
                Start again
              </Button>
            )}
          </div>
        </PromptCard>
      )}
    </Layout>
  );
}

function EndgamePlayer({ item, next, slug }: { item: EndgameItem; next: { id: string; title: string; href?: string } | null; slug: string }) {
  const you = sideToMove(item.fen);
  const [fens, setFens] = useState([item.fen]);
  const [last, setLast] = useState<string | null>(null);
  const [status, setStatus] = useState<"play" | "thinking" | "won" | "lost">("play");
  const [why, setWhy] = useState("");
  const [token, setToken] = useState(0);
  const run = useRef(0);
  const fen = fens.at(-1)!;
  const nav = useBrowse(fens.length, token);
  const [orientation, setOrientation] = useState(you);
  const flip = () => setOrientation((o) => (o === "white" ? "black" : "white"));
  useBoardKeys({ prev: nav.prev, next: nav.next, first: nav.first, last: nav.last, flip });
  const them = you === "white" ? "black" : "white";
  const bar = (c: "white" | "black") => <PlayerBar colour={c} fen={fens[nav.index]} name={c === you ? "You" : "Computer"} toMove={sideToMove(fens[nav.index]) === c} note={c === them && status === "thinking" ? "thinking…" : null} />;
  useCoachScreen({
    screen: "Endgame exercise",
    fen,
    orientation: you,
    opening: item.title,
    note: "They're playing this ending against the engine. Explain the technique; don't play the moves for them unless they ask.",
  });
  const used = Math.floor(fens.length / 2);

  const reset = () => {
    run.current++;
    setFens([item.fen]);
    setLast(null);
    setStatus("play");
    setWhy("");
    setToken((t) => t + 1);
  };

  const check = (after: string, uci: string): "won" | "lost" | null => {
    const end = gameEnd(after);
    if (end?.kind === "checkmate") {
      if (end.winner === you) return "won";
      setWhy("You were checkmated.");
      return "lost";
    }
    // Holding a draw: stalemate, too little material or a repetition all count as done.
    if (item.goal === "draw" && end) return "won";
    if (item.goal === "win" && bareKing(after, them)) return "won";
    if (end?.kind === "stalemate") {
      setWhy("Stalemate: Black has no legal move but isn't in check, so it's a draw. Leave the king a square until you can mate.");
      return "lost";
    }
    if (end?.kind === "insufficient") {
      setWhy("Your last piece was taken, so nobody can win. Keep your pieces protected or far from the king.");
      return "lost";
    }
    if (item.goal === "promote" && uci.length === 5) {
      return uci[4] === "q" ? "won" : null;
    }
    return null;
  };

  const onMove = async (uci: string) => {
    const after = playUci(fen, uci);
    if (!after || status !== "play") return;
    const list = [...fens, after];
    setFens(list);
    setLast(uci);
    const outcome = check(after, uci);
    if (outcome) {
      setStatus(outcome);
      if (outcome === "won") saveDone(item.id, slug);
      return;
    }
    if (Math.ceil(list.length / 2) > item.moves) {
      await finishOnTime(after);
      return;
    }
    setStatus("thinking");
    const myRun = run.current;
    const reply = await engineMove(after, "best").catch(() => null);
    if (myRun !== run.current || !reply) {
      if (!reply) setStatus("play");
      return;
    }
    const next2 = playUci(after, reply)!;
    setFens([...list, next2]);
    setLast(reply);
    const o2 = check(next2, reply);
    // Black capturing the pawn or queen ends it.
    if (item.goal === "promote" && !next2.split(" ")[0].match(/[PQ]/)) {
      setWhy("Black won your pawn. Keep your king next to it.");
      setStatus("lost");
      return;
    }
    // Winning: a new queen counts once it has survived the reply.
    if (item.goal === "win" && !o2 && uci.length === 5 && uci[4] === "q" && queens(next2, you) >= queens(after, you)) {
      setStatus("won");
      saveDone(item.id, slug);
      return;
    }
    if (o2 === "won") saveDone(item.id, slug);
    if (!o2 && item.goal === "draw" && Math.ceil([...list, next2].length / 2) > item.moves) {
      await finishOnTime(next2);
      return;
    }
    setStatus(o2 ?? "play");
  };

  /** The moves are used up: a draw held, or a win reached, counts if the engine agrees. */
  const finishOnTime = async (at: string) => {
    if (item.goal === "draw" || item.goal === "win") {
      setStatus("thinking");
      const myRun = run.current;
      const c = await chancesFor(at, you);
      if (myRun !== run.current) return;
      const ok = c !== null && (item.goal === "draw" ? c >= 25 : c >= 95);
      if (ok) {
        setStatus("won");
        saveDone(item.id, slug);
        return;
      }
      setWhy(item.goal === "draw" ? `After ${item.moves} moves the engine says you're losing. Have another go, using the tips.` : `After ${item.moves} moves it isn't won yet. Have another go, using the tips.`);
      setStatus("lost");
      return;
    }
    setWhy(`That's ${item.moves} moves. Have another go, using the tips.`);
    setStatus("lost");
  };

  return (
    <Layout
      underBoard={<BoardControls fen={fens[nav.index]} orientation={orientation} onFlip={flip} nav={nav} backToLive={!nav.live ? nav.last : undefined} />}
      boardTop={bar(orientation === "white" ? "black" : "white")}
      boardBottom={bar(orientation)}
      board={
        <Board
          fen={fens[nav.index]}
          orientation={orientation}
          lastMove={last && nav.live ? uciSquares(last) : undefined}
          interactive={status === "play" && sideToMove(fen) === you && nav.live}
          player={nav.live && status !== "won" && status !== "lost" ? you : undefined}
          onWheelStep={(d) => (d < 0 ? nav.prev() : nav.next())}
          onMove={(u) => void onMove(u)}
          resetToken={token}
          label={`${item.title}. ${status === "thinking" ? "Black is thinking." : "Your move."}`}
        />
      }
    >
      <p className="max-w-[60ch] text-lead text-ink-soft">{item.intro}</p>
      {status === "won" ? (
        <PromptCard stacked tone="good" title={item.goal === "mate" ? "Checkmate" : item.goal === "promote" ? "New queen" : item.goal === "draw" ? "Held" : "Won"}>
          {`Done in ${used} ${used === 1 ? "move" : "moves"}. ${item.outro}`}
          <NextButtons next={next} onAgain={reset} />
        </PromptCard>
      ) : status === "lost" ? (
        <PromptCard stacked tone="bad" title="Not this time">
          {why}
          <div className="mt-4">
            <Button variant="primary" onClick={reset} icon={<RotateCcw aria-hidden className="size-4" />}>
              Try again
            </Button>
          </div>
        </PromptCard>
      ) : (
        <PromptCard stacked title={GOAL_TITLE[item.goal]}>
          <p className="tabular text-ink-soft">
            {status === "thinking" ? "The engine is thinking…" : `Move ${used + 1} of ${item.moves}.`}
          </p>
          {used > 0 && (
            <div className="mt-3">
              <Button variant="quiet" onClick={reset} icon={<RotateCcw aria-hidden className="size-4" />}>
                Start again
              </Button>
            </div>
          )}
        </PromptCard>
      )}
      <p className="mt-4 text-small">
        <Link
          href={`/train/practice?${new URLSearchParams({ fen: item.fen, side: you, spar: `lesson:${item.id}`, goal: item.goal === "draw" ? "draw" : "win", title: item.title })}`}
          className="font-semibold text-brass-text underline-offset-2 hover:underline"
        >
          Play it out as a sparring position
        </Link>
        <span className="text-ink-soft">: against the engine at a strength you choose, with your record kept.</span>
      </p>
      <h2 className="mt-8 text-h3">How to do it</h2>
      <ul className="mt-2 flex max-w-[60ch] list-disc flex-col gap-1.5 pl-5 text-body marker:text-brass">
        {item.tips.map((t) => (
          <li key={t}>{t}</li>
        ))}
      </ul>
    </Layout>
  );
}

function SafetyPlayer({ item, next }: { item: SafetyItem; next: { id: string; title: string } | null }) {
  const mover = sideToMove(item.fen);
  const color = item.ask === "yours" ? mover : mover === "white" ? "black" : "white";
  const [wrong, setWrong] = useState<string[]>([]);
  const [done, setDone] = useState(false);
  const [showing, setShowing] = useState(false);
  useCoachScreen({
    screen: "Piece-safety exercise",
    fen: item.fen,
    orientation: mover,
    note: done ? undefined : "They're asked which piece is in danger. Hint rather than name it, unless they ask.",
  });

  // The pieces you can pick: everything of that colour except the king, biggest first.
  const pieces = useMemo(() => {
    const rows = item.fen.split(" ")[0].split("/");
    const out: { square: string; role: string }[] = [];
    rows.forEach((row, r) => {
      let file = 0;
      for (const ch of row) {
        if (/\d/.test(ch)) {
          file += Number(ch);
          continue;
        }
        const isWhite = ch === ch.toUpperCase();
        if ((isWhite ? "white" : "black") === color && ch.toLowerCase() !== "k") {
          out.push({ square: `${"abcdefgh"[file]}${8 - r}`, role: ch.toLowerCase() });
        }
        file++;
      }
    });
    const order = "qrbnp";
    return out.sort((a, b) => order.indexOf(a.role) - order.indexOf(b.role) || a.square.localeCompare(b.square));
  }, [item.fen, color]);

  const pick = (square: string) => {
    if (done || !pieces.some((p) => p.square === square)) return;
    if (square === item.answer) {
      setDone(true);
      if (wrong.length === 0 && !showing) saveDone(item.id);
    } else if (!wrong.includes(square)) {
      setWrong([...wrong, square]);
    }
  };

  useEffect(() => {
    if (wrong.length >= 2) {
      const t = setTimeout(() => setShowing(true), 0);
      return () => clearTimeout(t);
    }
  }, [wrong.length]);

  const marks: SquareMark[] = [
    ...wrong.map((s) => ({ square: s, tone: "bad" as const })),
    ...(done || showing ? [{ square: item.answer, tone: done ? ("good" as const) : ("focus" as const) }] : []),
  ];

  return (
    <Layout
      board={<Board fen={item.fen} orientation={mover} marks={marks} onSquareClick={pick} sound={false} label={`${item.title}. ${sideName(item.fen)} to move.`} />}
    >
      <p className="max-w-[60ch] text-lead text-ink-soft">{item.intro}</p>
      {done ? (
        <PromptCard stacked tone="good" title="That's the one">
          {item.outro}
          <NextButtons
            next={next}
            onAgain={() => {
              setDone(false);
              setWrong([]);
              setShowing(false);
            }}
          />
        </PromptCard>
      ) : (
        <PromptCard stacked tone={wrong.length ? "bad" : undefined} title={item.ask === "yours" ? "Which of your pieces is in danger?" : "Which piece can you win?"}>
          {wrong.length === 0
            ? "Click it on the board, or pick it from the list."
            : showing
              ? "It's the highlighted piece. Click it to see why."
              : "That one is safe. Look at what each enemy piece attacks."}
        </PromptCard>
      )}
      {!done && (
        <div className="mt-5 flex flex-wrap gap-2" role="group" aria-label="Pieces">
          {pieces.map((p) => (
            <button
              key={p.square}
              type="button"
              onClick={() => pick(p.square)}
              disabled={wrong.includes(p.square)}
              className="inline-flex h-10 items-center gap-1.5 rounded-control border border-line-strong bg-surface px-3 text-small font-semibold hover:border-ink-soft disabled:opacity-40"
            >
              <MoveText san={`${p.role === "p" ? "" : p.role.toUpperCase()}${p.square}`} />
              <span className="sr-only">{ROLE_NAME[p.role]}</span>
            </button>
          ))}
        </div>
      )}
    </Layout>
  );
}

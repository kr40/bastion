"use client";

import { SecondScreenButton } from "@/components/prep/SecondScreenButton";
import { SectionTabs } from "@/components/ui/SectionTabs";
import { RunMove } from "@/components/board/RunMove";
import { Check, EyeOff, Lightbulb } from "lucide-react";
import { PromptCard } from "./DrillFrame";
import { BackLink } from "@/components/ui/BackLink";
import { Hint, Label, Meaning, Move, Num, Value, WithMoves, Fact } from "@/components/ui/Text";
import { useCallback, useEffect, useRef, useState } from "react";
import { Board } from "@/components/board/Board";
import { BoardControls, useBrowse } from "@/components/board/BoardControls";
import { useBoardKeys } from "@/components/workspace/useBoardKeys";
import { BoardPageSkeleton } from "@/components/board/BoardPageSkeleton";
import { MoveText } from "@/components/board/MoveText";
import { Button, ButtonLink } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { moveNumberLabel } from "@/lib/chess/analysis";
import { START_FEN, playUci, replaySan, uciSquares, uciToSan } from "@/lib/chess/position";
import type { BoardArrow, SquareMark } from "@/lib/chess/types";
import { getActiveEngine } from "@/lib/engine/active";
import { describeInterval } from "@/lib/training/format";
import type { DeckCounts, DrillCard } from "@/server/training";
import { useCoachScreen } from "@/lib/coach/screen";
import { playSound } from "@/lib/sound";
import { Workspace } from "@/components/workspace/Workspace";
import { type Demo, WhyPanel } from "./WhyPanel";

type Deck = "opening" | "mistake" | "punish";
/** The piece a SAN move starts with; castling moves the king. Anything else is a pawn. */
const PIECE_NAME: Record<string, string> = { K: "king", Q: "queen", R: "rook", B: "bishop", N: "knight", O: "king" };
type Phase =
  | { kind: "ask" }
  | { kind: "checking"; uci: string }
  | { kind: "wrong"; played: string }
  | { kind: "right"; again: string; alt?: boolean }
  | { kind: "fix"; again: string };

function formatGameSource(gameTitle?: string | null): string {
  if (!gameTitle) return "From one of your games";
  if (/^Lost to /i.test(gameTitle)) return `From your loss to ${gameTitle.slice(8)}`;
  if (/^Beat /i.test(gameTitle)) return `From your win vs ${gameTitle.slice(5)}`;
  if (/^Drew with /i.test(gameTitle)) return `From your draw with ${gameTitle.slice(10)}`;
  return `From ${gameTitle}`;
}

const TEXT = {
  opening: {
    title: "Opening review",
    back: { href: "/learn/repertoire", label: "My repertoire" },
    emptyTitle: "No opening moves to review",
    emptyBody: "Add an opening to your repertoire or finish a lesson chapter, and its moves come here to be reviewed just before you'd forget them.",
    emptyAction: { href: "/learn", label: "Find an opening" },
  },
  mistake: {
    title: "Your mistakes",
    back: { href: "/", label: "Today" },
    emptyTitle: "No mistakes to review",
    emptyBody: "Import and review some of your games. Each mistake you made becomes a position to solve, so the same idea doesn't catch you twice.",
    emptyAction: { href: "/games", label: "Go to My Games" },
  },
  punish: {
    title: "Their mistakes",
    back: { href: "/", label: "Today" },
    emptyTitle: "No chances to review yet",
    emptyBody: "When your opponents slip in your analyzed games and leave something to win, each moment comes here: their move is on the board, and you find the reply.",
    emptyAction: { href: "/games", label: "Go to My Games" },
  },
} as const;

type Session = { cards: DrillCard[]; counts: DeckCounts; punished?: { total: number; found: number } };

async function fetchSession(deck: Deck, scope?: { line?: string; side?: string; game?: string }): Promise<Session> {
  const q = new URLSearchParams({ deck });
  if (scope?.line !== undefined && scope.side) {
    q.set("line", scope.line);
    q.set("side", scope.side);
  }
  const game = scope?.game ?? (deck === "mistake" && typeof window !== "undefined" ? (new URLSearchParams(window.location.search).get("game") ?? undefined) : undefined);
  if (game) q.set("game", game);
  const res = await fetch(`/api/train/session?${q}`);
  if (!res.ok) throw new Error(String(res.status));
  return (await res.json()) as Session;
}

/** Is `uci` within a few points of the engine's best move here? Used when a mistake card has more than one good answer. */
async function alsoGood(fen: string, uci: string, best: string): Promise<boolean> {
  const check = async (): Promise<boolean> => {
    try {
      const { engine } = await getActiveEngine();
      const r = await engine.analyse(fen, { depth: 14, movetime: 2000, multiPv: 4 });
      if (!r) return false;
      const white = fen.split(" ")[1] === "w";
      const score = (w: number) => (white ? w : 100 - w);
      const top = r.lines.find((l) => uciToSan(fen, l.pv[0]) === uciToSan(fen, best)) ?? r.lines[0];
      const mine = r.lines.find((l) => uciToSan(fen, l.pv[0]) === uciToSan(fen, uci));
      return !!top && !!mine && score(top.whiteWin) - score(mine.whiteWin) <= 3;
    } catch {
      return false;
    }
  };
  return Promise.race([check(), new Promise<boolean>((r) => setTimeout(() => r(false), 3000))]);
}

/** The moves that led to a card's position (when known), then the answer once shown: every position can be stepped through. */
function drillHistory(card: DrillCard | undefined, answered: boolean): { history: string[]; ucis: string[] } {
  if (!card) return { history: [START_FEN], ucis: [] };
  const before = card.line ? replaySan(START_FEN, card.line) : [];
  const same = (a: string, b: string) => a.split(" ").slice(0, 2).join(" ") === b.split(" ").slice(0, 2).join(" ");
  const known = before.length > 0 && same(before.at(-1)!.fen, card.fen);
  const history = known ? [START_FEN, ...before.map((b) => b.fen)] : [card.fen];
  const ucis = known ? before.map((b) => b.uci) : [];
  if (answered) {
    history.push(playUci(card.fen, card.uci) ?? card.fen);
    ucis.push(card.uci);
  }
  return { history, ucis };
}

/** Seconds per card in a timed round. */
const TIMED = 10;

export function DrillSession({ deck, line, side: lineSide, timed = false }: { deck: Deck; line?: string; side?: "white" | "black"; timed?: boolean }) {
  const t = TEXT[deck];
  const scope = line !== undefined && lineSide ? { line, side: lineSide } : undefined;
  const [left, setLeft] = useState(TIMED);
  const [cards, setCards] = useState<DrillCard[] | null>(null);
  const [counts, setCounts] = useState<DeckCounts | null>(null);
  const [punished, setPunished] = useState<Session["punished"] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [i, setI] = useState(0);
  const [phase, setPhase] = useState<Phase>({ kind: "ask" });
  const [usedHint, setUsedHint] = useState(false);
  const [shown, setShown] = useState(false);
  const [missed, setMissed] = useState(false);
  const [resetToken, setResetToken] = useState(0);
  const [tally, setTally] = useState({ done: 0, firstTry: 0 });
  const [round, setRound] = useState(1);
  /** The card you just chose to stop seeing, so it can be undone. */
  const [justHidden, setJustHidden] = useState<DrillCard | null>(null);
  /** A line from the "why" panel, playing on the board in place of the card. */
  const [demo, setDemo] = useState<Demo | null>(null);
  const started = useRef(0);
  const activeCardId = useRef<string | null>(null);
  const missedInRound = useRef<DrillCard[]>([]);

  const apply = useCallback((j: Session) => {
    setCards(j.cards);
    setCounts(j.counts);
    setPunished(j.punished ?? null);
    setI(0);
    setPhase({ kind: "ask" });
    setUsedHint(false);
    setShown(false);
    setMissed(false);
    setDemo(null);
    missedInRound.current = [];
    started.current = performance.now();
  }, []);
  const fail = () => setError("Couldn't load your cards. Check that the app's server is running, then try again.");

  const load = useCallback(() => {
    setError(null);
    fetchSession(deck, scope).then(apply, fail);
    // scope comes from the page's address and doesn't change while it's open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deck, apply]);

  useEffect(() => {
    let live = true;
    fetchSession(deck, scope).then(
      (j) => live && apply(j),
      () => live && fail(),
    );
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deck, apply]);

  const card = cards?.[i];
  useEffect(() => {
    activeCardId.current = card?.id ?? null;
  }, [card?.id]);
  // A timed round: the answer shows itself when the time runs out.
  useEffect(() => {
    if (!timed || !card || phase.kind !== "ask") return;
    const startedAt = performance.now();
    const tick = setInterval(() => {
      const remaining = Math.max(0, TIMED - (performance.now() - startedAt) / 1000);
      setLeft(Math.ceil(remaining));
      if (remaining <= 0) {
        clearInterval(tick);
        setShown(true);
        setPhase({ kind: "wrong", played: "" });
      }
    }, 200);
    return () => clearInterval(tick);
  }, [timed, card, phase.kind]);
  const nav = useBrowse(drillHistory(card, phase.kind === "right" || phase.kind === "fix").history.length, `${card?.id ?? ""}-${round}-${phase.kind}`);
  const activeNav = demo
    ? {
        prev: () => setDemo((d) => (d ? { ...d, at: Math.max(0, d.at - 1) } : null)),
        next: () => setDemo((d) => (d ? { ...d, at: Math.min(d.fens.length - 1, d.at + 1) } : null)),
        first: () => setDemo((d) => (d ? { ...d, at: 0 } : null)),
        last: () => setDemo((d) => (d ? { ...d, at: d.fens.length - 1 } : null)),
        canPrev: demo.at > 0,
        canNext: demo.at < demo.fens.length - 1,
      }
    : nav;
  const [orientation, setOrientation] = useState<"white" | "black" | null>(null);
  useBoardKeys({
    prev: activeNav.prev,
    next: activeNav.next,
    first: activeNav.first,
    last: activeNav.last,
    flip: () => card && setOrientation((o) => ((o ?? card.side) === "white" ? "black" : "white")),
  });
  useCoachScreen(
    card
      ? {
          screen: deck === "opening" ? "Opening review" : "Mistakes review",
          fen: card.fen,
          orientation: card.side,
          note: "They're being quizzed on this position. Don't give the answer unless they ask for it; hint instead.",
        }
      : null,
  );

  const submit = useCallback(
    async (outcome: { correct: boolean; usedHint: boolean; shown: boolean }) => {
      if (!card) return "";
      try {
        const res = await fetch("/api/train/answer", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ id: card.id, ...outcome, tookMs: performance.now() - started.current }),
        });
        const j = (await res.json()) as { due?: string };
        return j.due ? describeInterval(new Date(), new Date(j.due)) : "";
      } catch {
        return "";
      }
    },
    [card],
  );

  const hasLineScope = line !== undefined && !!lineSide;
  const next = useCallback(() => {
    if (!cards) return;
    const isScoped =
      hasLineScope ||
      (deck === "mistake" && typeof window !== "undefined" && Boolean(new URLSearchParams(window.location.search).get("game")));
    const current = cards[i];
    if (isScoped && current && (missed || shown) && !missedInRound.current.some((c) => c.id === current.id)) {
      missedInRound.current.push(current);
    }
    setTally((x) => ({ done: x.done + 1, firstTry: x.firstTry + (!missed && !shown && !usedHint ? 1 : 0) }));
    setPhase({ kind: "ask" });
    setDemo(null);
    setUsedHint(false);
    setShown(false);
    setMissed(false);
    started.current = performance.now();
    if (i + 1 < cards.length) setI(i + 1);
    else if (isScoped) {
      // Scoped drills (one game's mistakes or one opening line) repeat only missed cards, then finish cleanly.
      const retry = missedInRound.current;
      missedInRound.current = [];
      if (retry.length > 0) {
        setRound((r) => r + 1);
        setCards(retry);
        setI(0);
      } else {
        setCards([]);
      }
    } else {
      // Cards you missed come back after a few minutes; pick them up if they're due already.
      setRound((r) => r + 1);
      load();
    }
  }, [cards, deck, hasLineScope, i, load, missed, shown, usedHint]);

  // A clean answer moves on by itself.
  const hasWhy = deck !== "opening" && !!card?.why;
  useEffect(() => {
    if (phase.kind !== "right" || missed || shown || usedHint || hasWhy) return;
    const timer = setTimeout(next, 1400);
    return () => clearTimeout(timer);
  }, [phase, missed, shown, usedHint, next, hasWhy]);

  const onMove = async (uci: string) => {
    if (!card) return;
    const cardId = card.id;
    const san = uciToSan(card.fen, uci);
    const correct = san === card.san;
    if (phase.kind === "wrong" || phase.kind === "ask") {
      if (correct) {
        if (missed || shown) {
          // Played the right move after a miss: graded Again, already counted.
          playSound("correct");
          const again = await submit({ correct: false, usedHint, shown: true });
          if (activeCardId.current !== cardId) return;
          setPhase({ kind: "fix", again });
        } else {
          playSound("correct");
          const again = await submit({ correct: true, usedHint, shown: false });
          if (activeCardId.current !== cardId) return;
          setPhase({ kind: "right", again });
        }
        return;
      }
      // If they replayed the exact mistake from their game, give immediate wrong-move feedback without engine wait.
      const repeatedBlunder = !!san && !!card.note?.played && san === card.note.played;
      if (deck !== "opening" && !missed && !shown && !repeatedBlunder) {
        setPhase({ kind: "checking", uci });
        const ok = await alsoGood(card.fen, uci, card.uci);
        if (activeCardId.current !== cardId) return;
        if (ok) {
          playSound("correct");
          const again = await submit({ correct: true, usedHint, shown: false });
          if (activeCardId.current !== cardId) return;
          setPhase({ kind: "right", again, alt: true });
          return;
        }
      }
      playSound("wrong");
      setMissed(true);
      setPhase({ kind: "wrong", played: san ?? uci });
      setResetToken((r) => r + 1);
    }
  };

  const post = (body: Record<string, unknown>) =>
    fetch("/api/train/answer", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

  const hide = async (c: DrillCard) => {
    if (!cards) return;
    await post({ id: c.id, action: "suspend" });
    setJustHidden(c);
    const rest = cards.filter((x) => x.id !== c.id);
    // Hiding the last card of the sitting: fetch what's left, which may be nothing.
    if (i >= rest.length) return load();
    setCards(rest);
    setCounts((n) => (n ? { ...n, hidden: n.hidden + 1 } : n));
    setPhase({ kind: "ask" });
    setDemo(null);
    setUsedHint(false);
    setShown(false);
    setMissed(false);
    started.current = performance.now();
  };

  const bringBack = async (body: Record<string, unknown>) => {
    await post(body);
    setJustHidden(null);
    load();
  };

  const linkButton = "font-semibold text-brass-text underline-offset-4 hover:underline";
  /** Says what was hidden and offers the way back. `all` also offers every hidden card, on the screens between sittings. */
  const hiddenNote = (all: boolean) =>
    justHidden ? (
      <p role="status" className="text-small text-ink-soft">
        Hidden: <MoveText san={justHidden.san} />
        {justHidden.note ? ` from ${justHidden.note.gameTitle}` : ""}. You won&apos;t be asked it again.{" "}
        <button type="button" className={linkButton} onClick={() => void bringBack({ id: justHidden.id, action: "unsuspend" })}>
          Undo
        </button>
      </p>
    ) : all && counts && counts.hidden > 0 ? (
      <p className="text-small text-ink-soft">
        {counts.hidden} hidden {counts.hidden === 1 ? "card" : "cards"} you asked not to see.{" "}
        <button type="button" className={linkButton} onClick={() => void bringBack({ deck, action: "unsuspendAll" })}>
          Bring {counts.hidden === 1 ? "it" : "them"} back
        </button>
      </p>
    ) : null;

  if (error) {
    return (
      <Shell title={t.title} back={t.back}>
        <p className="mt-6 text-body text-blunder">{error}</p>
        <Button className="mt-4" onClick={load}>
          Try again
        </Button>
      </Shell>
    );
  }
  if (!cards) return <BoardPageSkeleton title={deck === "opening" ? "Opening review" : deck === "punish" ? "Their mistakes" : "My mistakes"} />;
  if (cards.length === 0) {
    if (tally.done > 0 || (counts && counts.total > 0)) {
      return <Done deck={deck} tally={tally} nextDue={counts?.nextDue ?? null} note={hiddenNote(true)} />;
    }
    return (
      <Shell title={t.title} back={t.back}>
        <div className="mt-8">
          <EmptyState
            title={t.emptyTitle}
            body={t.emptyBody}
            action={
              <ButtonLink href={t.emptyAction.href} variant="primary">
                {t.emptyAction.label}
              </ButtonLink>
            }
          />
        </div>
      </Shell>
    );
  }
  // Never leave the page empty: a card index past the end means the list changed under us.
  if (!card) return <Done deck={deck} tally={tally} nextDue={counts?.nextDue ?? null} note={hiddenNote(true)} />;

  const [from, to] = uciSquares(card.uci);
  const arrows: BoardArrow[] = shown || missed ? [{ from, to, tone: "brass" }] : [];
  const marks: SquareMark[] = usedHint && !shown && !missed ? [{ square: from, tone: "focus" }] : [];
  const asking = phase.kind === "ask" || phase.kind === "wrong";
  const answered = phase.kind === "right" || phase.kind === "fix";
  // Keep the player's attempted move on the board while checking, and show the right move once answered.
  const boardFen = answered
    ? (playUci(card.fen, card.uci) ?? card.fen)
    : phase.kind === "checking"
      ? (playUci(card.fen, phase.uci) ?? card.fen)
      : card.fen;
  const boardLast = answered
    ? uciSquares(card.uci)
    : phase.kind === "checking"
      ? uciSquares(phase.uci)
      : card.lastMove
        ? uciSquares(card.lastMove)
        : undefined;
  const side = card.side === "white" ? "White" : "Black";
  const plyBefore = card.line ? card.line.length : null;
  const { history, ucis: historyUcis } = drillHistory(card, answered);

  return (
    <Workspace
      back={t.back}
      // The other parts of the same page: your mistakes and theirs; a review, one line, a timed round.
      eyebrow={<SectionTabs of={deck === "opening" ? "/train/openings" : "/train/mistakes"} />}
      // The Theirs tab trains the mistakes your opponents made: it is not titled "My mistakes".
      title={deck === "opening" ? "Opening review" : deck === "punish" ? "Their mistakes" : "My mistakes"}
      actions={
        <span className="tabular text-small text-ink-soft">
          {timed && phase.kind === "ask" && <span className={`mr-3 font-semibold ${left <= 3 ? "text-blunder" : "text-ink"}`}>{left} s</span>}
          {round > 1 ? "Second look: " : ""}
          {i + 1} of {cards.length}
        </span>
      }
      underBoard={
        <BoardControls
          fen={demo ? demo.fens[demo.at] : nav.live ? boardFen : history[nav.index]}
          orientation={orientation ?? card.side}
          onFlip={() => setOrientation((o) => ((o ?? card.side) === "white" ? "black" : "white"))}
          nav={activeNav}
          backToLive={demo ? () => setDemo(null) : !nav.live ? nav.last : undefined}
        />
      }
      top={
        <div className="h-1 overflow-hidden rounded-full bg-line" aria-hidden>
          <div className="h-full rounded-full bg-brass transition-[width] duration-300" style={{ width: `${(i / cards.length) * 100}%` }} />
        </div>
      }
      board={
        <Board
          fen={demo ? demo.fens[demo.at] : nav.live ? boardFen : history[nav.index]}
          orientation={orientation ?? card.side}
          lastMove={
            demo
              ? demo.at > 0
                ? uciSquares(demo.ucis[demo.at - 1])
                : undefined
              : nav.live
                ? boardLast
                : nav.index > 0 && historyUcis[nav.index - 1]
                  ? uciSquares(historyUcis[nav.index - 1])
                  : undefined
          }
          arrows={
            demo
              ? demo.at < demo.ucis.length
                ? [{ from: uciSquares(demo.ucis[demo.at])[0], to: uciSquares(demo.ucis[demo.at])[1], tone: demo.kind === "punish" ? "bad" : "good" }]
                : []
              : answered || !nav.live
                ? []
                : arrows
          }
          marks={nav.live && !demo ? marks : []}
          interactive={asking && nav.live && !demo}
          onWheelStep={(d) => (d < 0 ? activeNav.prev() : activeNav.next())}
          onMove={(u) => void onMove(u)}
          resetToken={resetToken + i * 1000}
          label={`${side} to move. ${asking ? "Your move." : ""}`}
        />
      }
    >
      {/* What to do comes first, in the same place as on every other trainer; where the position is from sits under it. */}
          <div aria-live="polite">
            {phase.kind === "ask" && (
              <PromptCard
                title={deck === "opening" ? `Your repertoire move for ${side}` : deck === "punish" ? `Find the winning move for ${side}` : `Find a better move for ${side}`}
                actions={
                  <>
                    {!usedHint && (
                      <Button variant="secondary" onClick={() => setUsedHint(true)} icon={<Lightbulb aria-hidden className="size-4" />}>
                        Give me a hint
                      </Button>
                    )}
                    <Button
                      variant="quiet"
                      onClick={() => {
                        setShown(true);
                        setPhase({ kind: "wrong", played: "" });
                      }}
                    >
                      Show the solution
                    </Button>
                  </>
                }
              >
                {deck === "punish" && card.note?.their ? (
                  <>
                    Your opponent just played <Move san={card.note.their} />. Punish it.
                  </>
                ) : deck === "opening" ? (
                  "Play the move you chose for this position."
                ) : (
                  <Hint as="span">Take your time. There&apos;s no clock.</Hint>
                )}
                {/* The highlight on the board says the same, but not to everyone. */}
                {usedHint && (
                  <>
                    {" "}
                    Hint: move the {PIECE_NAME[card.san[0]] ?? "pawn"} on <Value>{from}</Value>.
                  </>
                )}
              </PromptCard>
            )}
            {phase.kind === "checking" && (
              <PromptCard title="Checking that move">
                <Hint as="span">Asking the engine whether it&apos;s just as good…</Hint>
              </PromptCard>
            )}
            {phase.kind === "wrong" && (
              <PromptCard tone="bad" title={phase.played ? "Not this time" : "Here it is"}>
                {phase.played && (
                  <>
                    <Move san={phase.played} /> {deck === "opening" ? "isn't the move you chose for this position." : "isn't the strongest move here."}{" "}
                  </>
                )}
                {deck === "opening" ? "Your repertoire plays " : "The best move was "}
                <Move san={card.san} />. <Hint as="span">Play it on the board to lock it in.</Hint>
              </PromptCard>
            )}
            {phase.kind === "right" && (
              <PromptCard
                tone="good"
                title={phase.alt ? "That works too" : "Right"}
                actions={
                  (missed || shown || usedHint || phase.alt || hasWhy) && (
                    <Button variant="primary" onClick={next}>
                      Next
                    </Button>
                  )
                }
              >
                {phase.alt && (
                  <>
                    The engine&apos;s first choice was <Move san={card.san} />, but yours is just as good.{" "}
                  </>
                )}
                {phase.again && <Hint as="span">You&apos;ll see this again {phase.again}.</Hint>}
              </PromptCard>
            )}
            {phase.kind === "fix" && (
              <PromptCard
                tone="good"
                title="Got it"
                actions={
                  <Button variant="primary" onClick={next}>
                    Next
                  </Button>
                }
              >
                <Hint as="span">This one comes back {phase.again || "soon"} so it sticks.</Hint>
              </PromptCard>
            )}
          </div>
          {deck !== "opening" && card.why && card.note && (answered || (phase.kind === "wrong" && (missed || shown))) && (
            <WhyPanel fen={card.fen} played={card.note.played} why={card.why} demo={demo} onDemo={setDemo} />
          )}
      <div className="mt-6">
        {deck === "opening" ? (
          <div>
            <Label as="p">{card.isNew ? "New move" : "Review"}</Label>
            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-2">
              <Value as="h2" className="min-w-0 flex-1 text-body">
                {card.opening ?? (card.line?.length === 0 ? "Your first move" : "Your repertoire")}
              </Value>
              {/* Once you have answered, the whole line with its answer can go to the second screen. Before that it would give the move away. */}
              {answered && card.line && <SecondScreenButton sans={[...card.line, uciToSan(card.fen, card.uci) ?? ""].filter(Boolean)} title={card.opening ?? "Your repertoire"} />}
            </div>
            {card.line && card.line.length > 0 && (
              // The moves that led here. Each one is a button: it puts the position after that move on the board, as the
              // arrows under the board do. (They were words only, and looked as if they could be stepped through.)
              <p className="mt-2 text-body text-ink-soft">
                {card.line.slice(-10).map((s, k, arr) => {
                  const ply = card.line!.length - arr.length + k;
                  const label = (ply % 2 === 0 || k === 0) && moveNumberLabel(ply);
                  // The positions on the way are known when the line is: the position after the move is one further on.
                  if (history.length <= card.line!.length) return <RunMove key={k} label={label} san={s} />;
                  const on = !nav.live && nav.index === ply + 1;
                  return (
                    <span key={k}>
                      <button type="button" onClick={() => nav.go(ply + 1)} aria-current={on ? "true" : undefined} title="Show the position after this move" className={`whitespace-nowrap rounded-[3px] px-0.5 hover:bg-surface-sunk hover:text-ink ${on ? "bg-surface-sunk text-ink" : ""}`}>
                        {label && <span className="chess-mono text-ink-faint">{label}</span>}
                        <MoveText san={s} />
                      </button>{" "}
                    </span>
                  );
                })}
              </p>
            )}
          </div>
        ) : deck === "punish" && card.note && card.note.found === undefined ? (
          // A common mistake at your level against your repertoire, not from one of your games.
          <div>
            <Label as="p">Common at your level, in your repertoire</Label>
            <Value as="h2" className="mt-1 text-body">
              <WithMoves text={card.note.title} />
            </Value>
            <Hint className="mt-1">{card.note.gameTitle}.</Hint>
          </div>
        ) : deck === "punish" ? (
          <div>
            <Label as="p">{formatGameSource(card.note?.gameTitle)}</Label>
            <Value as="h2" className="mt-1 text-body">
              <WithMoves text={card.note?.title ?? "Punish the mistake"} />
            </Value>
            {card.note && (
              <Hint className="mt-1">
                {card.note.found ? (
                  <Meaning tone="good">In the game you found it.</Meaning>
                ) : (
                  <>
                    In the game you played
                    {card.note.played && (
                      <>
                        {" "}
                        <Move san={card.note.played} /> and
                      </>
                    )}{" "}
                    <Meaning tone="bad">the chance went by.</Meaning>
                  </>
                )}
              </Hint>
            )}
            {punished && punished.total > 0 && (
              <Hint className="mt-1">
                In your games you punished <Num>{punished.found}</Num> of <Num>{punished.total}</Num> chances like this.
              </Hint>
            )}
          </div>
        ) : (
          <div>
            <Label as="p">{formatGameSource(card.note?.gameTitle)}</Label>
            <Value as="h2" className="mt-1 text-body">
              <WithMoves text={card.note?.title ?? "Find the better move"} />
            </Value>
            {card.note && (
              <Hint className="mt-1">
                In the game you played <Move san={card.note.played} number={plyBefore !== null && moveNumberLabel(plyBefore)} />. There was something better.
              </Hint>
            )}
          </div>
        )}
      </div>
          {!card.id.startsWith("line:") && (
            <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2 text-small">
              <button type="button" className="inline-flex items-center gap-1.5 text-ink-soft hover:text-ink" onClick={() => void hide(card)}>
                <EyeOff aria-hidden className="size-4" />
                Stop showing me this one
              </button>
              <span aria-live="polite">{hiddenNote(false)}</span>
            </div>
          )}
    </Workspace>
  );
}

function Shell({ title, back = { href: "/", label: "Today" }, progress, children }: { title: string; back?: { href: string; label: string }; progress?: { at: number; of: number; round: number }; children: React.ReactNode }) {
  return (
    <div className="page page-std">
      <BackLink href={back.href} label={back.label} />
      <div className="mt-3 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
        <h1 className="text-[1.75rem] leading-[1.15] sm:text-h2">{title}</h1>
        {progress && (
          <p className="tabular text-small text-ink-soft">
            {progress.round > 1 ? "Second look: " : ""}
            {progress.at} of {progress.of}
          </p>
        )}
      </div>
      {progress && (
        <div className="mt-3 h-1 overflow-hidden rounded-full bg-line" aria-hidden>
          <div className="h-full rounded-full bg-brass transition-[width] duration-300" style={{ width: `${((progress.at - 1) / progress.of) * 100}%` }} />
        </div>
      )}
      {children}
    </div>
  );
}

function Done({
  deck,
  tally,
  nextDue,
  note,
}: {
  deck: Deck;
  tally: { done: number; firstTry: number };
  nextDue: Date | string | null;
  /** Hidden cards and the way to bring them back. */
  note?: React.ReactNode;
}) {
  const next = nextDue ? describeInterval(new Date(), new Date(nextDue)) : null;
  return (
    <Shell title={TEXT[deck].title}>
      <div className="mt-8 max-w-xl rounded-panel border border-line-strong bg-surface p-6">
        <Fact big className="flex items-center gap-2">
          <Check aria-hidden className="size-6 text-good" strokeWidth={2.5} />
          {tally.done > 0 ? "Done for today" : "All caught up"}
        </Fact>
        {tally.done > 0 && (
          <p className="mt-2 text-body text-ink-soft">
            <Num>{tally.done}</Num> {tally.done === 1 ? "card" : "cards"} reviewed, <Num>{tally.firstTry}</Num> right first time.
          </p>
        )}
        <p className="mt-1 text-small text-ink-soft">
          Each card comes back just before you&apos;d forget it.{next ? ` The next one is due ${next}.` : ""}
        </p>
        <div className="mt-5 flex flex-wrap gap-2">
          {/* Today holds the session together, so it's where the next step is. */}
          <ButtonLink href="/" variant="primary">
            Back to today&apos;s session
          </ButtonLink>
        </div>
      </div>
      {note && <div className="mt-4 max-w-xl">{note}</div>}
    </Shell>
  );
}

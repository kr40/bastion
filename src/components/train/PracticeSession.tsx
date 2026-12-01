"use client";

import { ArrowLeftRight, Flag, Handshake, Lightbulb, Microscope, RotateCcw, Undo2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Board } from "@/components/board/Board";
import { BoardControls, useBrowse } from "@/components/board/BoardControls";
import { MoveText } from "@/components/board/MoveText";
import { PlayerBar } from "@/components/board/PlayerBar";
import { TaskCard } from "@/components/train/DrillFrame";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Fact } from "@/components/ui/Text";
import { useBoardKeys } from "@/components/workspace/useBoardKeys";
import { Workspace } from "@/components/workspace/Workspace";
import { moveNumberLabel } from "@/lib/chess/analysis";
import { type Hung, hungAfter } from "@/lib/chess/gate";
import { START_FEN, gameEnd, playUci, positionKey, sideToMove, uciSquares, uciToSan } from "@/lib/chess/position";
import type { Color } from "@/lib/chess/types";
import { useCoachScreen } from "@/lib/coach/screen";
import { getActiveEngine } from "@/lib/engine/active";
import { engineMove } from "@/lib/engine/play";
import { postJson } from "@/lib/http";
import { playSound } from "@/lib/sound";
import type { BookMoves } from "@/server/practice";
import type { SavedGame, Setup, Spar } from "./PracticeGame";
import { SparLine, writeSaved } from "./PracticeGame";

type Ending = { result: "1-0" | "0-1" | "1/2-1/2"; why: string; termination: string };

function endOf(fens: string[]): Ending | null {
  const fen = fens.at(-1)!;
  const end = gameEnd(fen);
  if (end?.kind === "checkmate") return { result: end.winner === "white" ? "1-0" : "0-1", why: "Checkmate", termination: "Normal" };
  if (end?.kind === "stalemate") return { result: "1/2-1/2", why: "Stalemate", termination: "Normal" };
  if (end?.kind === "insufficient") return { result: "1/2-1/2", why: "Neither side can mate", termination: "Normal" };
  const key = positionKey(fen);
  if (fens.filter((f) => positionKey(f) === key).length >= 3) return { result: "1/2-1/2", why: "The same position three times", termination: "Normal" };
  if (Number(fen.split(" ")[4]) >= 100) return { result: "1/2-1/2", why: "Fifty moves without a capture or pawn move", termination: "Normal" };
  return null;
}

/** Picks a reply the way players at this level do, by how often each move is played. */
function pickBook(book: BookMoves | null): string | null {
  if (!book || (book.source !== "opening book" && book.total < (book.source === "your games" ? 3 : 20))) return null;
  const pool = book.source === "your games" || book.source === "opening book" ? book.moves.filter((m) => m.games > 0) : book.moves.filter((m) => m.games / book.total >= 0.02);
  if (pool.length === 0) return null;
  let x = Math.random() * pool.reduce((n, m) => n + m.games, 0);
  for (const m of pool) {
    x -= m.games;
    if (x <= 0) return m.uci;
  }
  return pool[0].uci;
}

export function PracticeSession({
  setup,
  onNew,
  onRematch,
  yourRating,
  spar,
  gateFrequency = 1,
  resume = null,
}: {
  setup: Setup;
  resume?: SavedGame | null;
  onNew: () => void;
  onRematch: () => void;
  yourRating: number | null;
  spar?: Spar | null;
  gateFrequency?: number;
}) {
  const router = useRouter();
  const [you, setYou] = useState<Color>(resume?.you ?? setup.side);
  const [orientation, setOrientation] = useState<Color>(resume?.you ?? setup.side);
  const [fens, setFens] = useState(resume?.fens ?? [setup.start.fen]);
  const [ucis, setUcis] = useState<string[]>(resume?.ucis ?? []);
  const [inBook, setInBook] = useState(true);
  const [bookNote, setBookNote] = useState<string | null>(null);
  const [thinking, setThinking] = useState(false);
  const [ending, setEnding] = useState<Ending | null>(null);
  const [hint, setHint] = useState<string | null>(null);
  const [hintsUsed, setHintsUsed] = useState(resume?.hintsUsed ?? 0);
  const [hinting, setHinting] = useState(false);
  const [resignLeft, setResignLeft] = useState<number | null>(null);
  const [takebacks, setTakebacks] = useState(resume?.takebacks ?? 0);
  const [notice, setNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState<"idle" | "busy" | "error">("idle");
  const alive = useRef(true);
  const recorded = useRef(false);
  const [pending, setPending] = useState<{ uci: string; hung: Hung; revealed: boolean } | null>(null);
  const [hung, setHung] = useState(resume?.hung ?? 0);
  const [warned, setWarned] = useState(resume?.warned ?? 0);

  useEffect(() => {
    if (ending) writeSaved(null);
    else if (ucis.length > 0) writeSaved({ setup, you, fens, ucis, hintsUsed, takebacks, hung, warned });
  }, [ending, setup, you, fens, ucis, hintsUsed, takebacks, hung, warned]);

  useEffect(() => {
    if (resignLeft === null) return;
    const t = setTimeout(() => setResignLeft((n) => (n !== null && n > 1 ? n - 1 : null)), 1000);
    return () => clearTimeout(t);
  }, [resignLeft]);

  const gateRecorded = useRef(false);
  useEffect(() => {
    if (!ending || !spar || recorded.current) return;
    recorded.current = true;
    void postJson("/api/sparring", { action: "result", source: spar.source, fen: setup.start.fen, side: setup.side, goal: spar.goal, title: spar.title, result: ending.result }).catch(() => {});
  }, [ending, spar, setup.start.fen, setup.side]);

  const fen = fens.at(-1)!;
  const theirTurn = !ending && sideToMove(fen) !== you;
  const endSoundPlayed = useRef(false);
  useEffect(() => {
    if (!ending) {
      endSoundPlayed.current = false;
      return;
    }
    if (endSoundPlayed.current) return;
    endSoundPlayed.current = true;
    const won = (ending.result === "1-0" && you === "white") || (ending.result === "0-1" && you === "black");
    playSound(ending.result === "1/2-1/2" ? "draw" : won ? "victory" : "defeat");
  }, [ending, you]);

  useEffect(() => {
    if (!ending || gateRecorded.current) return;
    const moves = ucis.filter((_, i) => sideToMove(fens[i]) === you).length;
    if (moves === 0) return;
    gateRecorded.current = true;
    void postJson("/api/habits", { action: "gateGame", moves, hung, warned }).catch(() => {});
  }, [ending, ucis, fens, you, hung, warned]);

  const nav = useBrowse(fens.length);
  const shown = fens[nav.index];
  useCoachScreen({
    screen: "Practice game",
    fen,
    moves: setup.start.fen === START_FEN ? ucis : undefined,
    orientation: you,
    note: ending
      ? `The practice game is over: ${ending.why}.`
      : "They're in a practice game against the computer. Give general advice, not the best move, unless they ask for it.",
  });

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const push = useCallback((uci: string, list: string[], moves: string[]) => {
    const next = playUci(list.at(-1)!, uci);
    if (!next) return null;
    const nextFens = [...list, next];
    setFens(nextFens);
    setUcis([...moves, uci]);
    setHint(null);
    setNotice(null);
    const e = endOf(nextFens);
    if (e) setEnding(e);
    return { nextFens, moves: [...moves, uci], ended: !!e };
  }, []);

  useEffect(() => {
    if (!theirTurn || thinking) return;
    let cancelled = false;
    const run = async () => {
      setThinking(true);
      const started = performance.now();
      let uci: string | null = null;
      if (setup.opponent === "human") {
        const q = new URLSearchParams({ fen: setup.start.fen, moves: ucis.join(","), elo: String(setup.rating), top: "8" });
        const r = await fetch(`/api/maia?${q}`)
          .then((x) => (x.ok ? (x.json() as Promise<{ pick: string | null; moves: { uci: string; p: number }[] }>) : null))
          .catch(() => null);
        if (cancelled || !alive.current) return;
        if (r?.pick) {
          uci = r.pick;
          const share = r.moves.find((m) => m.uci === r.pick)?.p ?? 0;
          setBookNote(`${uciToSan(fen, r.pick)}: about ${Math.max(1, Math.round(share * 100))}% of ${setup.rating}-rated players play this here (Maia-3).`);
        } else setBookNote("Maia didn't answer, so the engine moved instead.");
      }
      if (!uci && inBook && setup.opponent === "engine") {
        const book = await fetch(`/api/practice?fen=${encodeURIComponent(fen)}&rating=${setup.rating}&book=${setup.book ?? "none"}`)
          .then((r) => (r.ok ? (r.json() as Promise<BookMoves | null>) : null))
          .catch(() => null);
        if (cancelled || !alive.current) return;
        uci = pickBook(book);
        if (uci && book) {
          const m = book.moves.find((x) => x.uci === uci);
          setBookNote(
            book.source === "opening book"
              ? `${uciToSan(fen, uci)} is from your opening book (${Math.round(((m?.games ?? 0) / book.total) * 100)}% of its weight here).`
              : book.source === "your games"
                ? `${uciToSan(fen, uci)}: your opponents played this in ${m?.games ?? 0} of your ${book.total} games from here.`
                : `${uciToSan(fen, uci)} is played in ${Math.round(((m?.games ?? 0) / book.total) * 100)}% of ${book.source === "your level" ? "games at this level" : "master games"} here.`,
          );
        } else {
          setInBook(false);
          setBookNote(`Out of the opening book. The engine plays like a ${setup.rating} player from here.`);
        }
      }
      uci ??= await engineMove(fen, setup.opponent === "full" ? "best" : setup.rating).catch(() => null);
      const wait = Math.max(0, 600 - (performance.now() - started));
      await new Promise((r) => setTimeout(r, wait));
      if (cancelled || !alive.current) return;
      setThinking(false);
      if (uci) push(uci, fens, ucis);
    };
    void run();
    return () => {
      cancelled = true;
      setThinking(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [theirTurn, fen]);

  const onMove = (uci: string) => {
    if (theirTurn || ending || !nav.live || pending) return;
    const h = hungAfter(fen, uci);
    if (h && setup.gate && Math.random() < gateFrequency) {
      playSound("notify");
      setPending({ uci, hung: h, revealed: false });
      setWarned((n) => n + 1);
      return;
    }
    if (h) setHung((n) => n + 1);
    push(uci, fens, ucis);
  };
  const confirmPending = () => {
    if (!pending) return;
    setHung((n) => n + 1);
    push(pending.uci, fens, ucis);
    setPending(null);
  };
  const pendingFen = pending ? playUci(fen, pending.uci) : null;

  const takeback = () => {
    if (ending || ucis.length === 0) return;
    const yourMoves = ucis.filter((_, i) => sideToMove(fens[i]) === you).length;
    if (yourMoves === 0) return;
    const drop = theirTurn ? 1 : 2;
    const keep = Math.max(0, ucis.length - drop);
    setFens(fens.slice(0, keep + 1));
    setUcis(ucis.slice(0, keep));
    setTakebacks((n) => n + 1);
    setHint(null);
    setNotice(null);
    setInBook(true);
    nav.last();
  };

  const fenRef = useRef(fen);
  const endingRef = useRef(ending);
  useEffect(() => {
    fenRef.current = fen;
    endingRef.current = ending;
  }, [fen, ending]);

  const showHint = async () => {
    if (hinting || ending) return;
    const askFen = fen;
    setHinting(true);
    try {
      const { engine } = await getActiveEngine();
      const r = await engine.analyse(askFen, { depth: 14, movetime: 1500, multiPv: 1 });
      const best = r?.lines[0]?.pv[0];
      if (best && alive.current && fenRef.current === askFen && !endingRef.current) {
        setHint(best);
        setHintsUsed((n) => n + 1);
      }
    } catch {
      // No hint if the engine isn't available.
    } finally {
      if (alive.current) setHinting(false);
    }
  };

  const offerDraw = async () => {
    if (ending) return;
    const askFen = fen;
    setNotice("Your opponent is considering the offer…");
    let accept = false;
    try {
      const { engine } = await getActiveEngine();
      const r = await engine.analyse(askFen, { depth: 12, movetime: 1200, multiPv: 1 });
      const line = r?.lines[0];
      const cp = line ? (line.mate !== null ? (line.mate > 0 ? 10000 : -10000) : (line.cp ?? 0)) : 0;
      const forThem = you === "white" ? -cp : cp;
      accept = ucis.length >= 30 && forThem <= 40;
    } catch {}
    if (!alive.current || endingRef.current || fenRef.current !== askFen) return;
    if (accept) setEnding({ result: "1/2-1/2", why: "Draw agreed", termination: "Normal" });
    else setNotice(ucis.length < 30 ? "Declined: it's too early to agree a draw." : "Declined: your opponent thinks they're better.");
  };

  const switchSides = () => {
    setYou((y) => (y === "white" ? "black" : "white"));
    setOrientation((o) => (o === "white" ? "black" : "white"));
    setHint(null);
    setNotice(null);
  };

  const resign = () => setEnding({ result: you === "white" ? "0-1" : "1-0", why: "You resigned", termination: "Normal" });

  const review = async () => {
    if (!ending) return;
    setSaving("busy");
    try {
      const res = await postJson("/api/practice", {
        startFen: setup.start.fen,
        moves: ucis,
        you,
        result: ending.result,
        opponentRating: setup.rating,
        termination: ending.why,
      });
      const j = (await res.json()) as { id?: string };
      if (!res.ok || !j.id) throw new Error();
      router.push(`/games/${j.id}`);
    } catch {
      setSaving("error");
    }
  };

  const outcome = ending ? (ending.result === "1/2-1/2" ? "Draw" : (ending.result === "1-0") === (you === "white") ? "You won" : "You lost") : null;
  const startBlack = setup.start.fen.split(" ")[1] === "b";
  const startPly = (Number(setup.start.fen.split(" ")[5] ?? 1) - 1) * 2 + (startBlack ? 1 : 0);
  const sans = ucis.map((u, i) => uciToSan(fens[i], u) ?? u);
  const pgn = () => {
    const strength = setup.opponent === "full" ? "full strength" : String(setup.rating);
    const head = [`[Event "Practice game"]`, `[White "${you === "white" ? "You" : `Computer (${strength})`}"]`, `[Black "${you === "black" ? "You" : `Computer (${strength})`}"]`, `[Result "${ending?.result ?? "*"}"]`];
    if (setup.start.fen !== START_FEN) head.push(`[SetUp "1"]`, `[FEN "${setup.start.fen}"]`);
    const text = sans.map((s, i) => ((startPly + i) % 2 === 0 ? `${Math.floor((startPly + i) / 2) + 1}. ${s}` : i === 0 ? `${Math.floor((startPly + i) / 2) + 1}... ${s}` : s)).join(" ");
    return `${head.join("\n")}\n\n${text} ${ending?.result ?? "*"}\n`;
  };
  const analyseHref = `/analysis?start=${encodeURIComponent(setup.start.fen)}&moves=${ucis.join(",")}`;
  useBoardKeys({ prev: nav.prev, next: nav.next, first: nav.first, last: nav.last, flip: () => setOrientation((o) => (o === "white" ? "black" : "white")) });

  const them: Color = you === "white" ? "black" : "white";
  const bar = (c: Color) =>
    c === you ? (
      <PlayerBar colour={c} fen={shown} name="You" rating={yourRating} toMove={!ending && !theirTurn} />
    ) : (
      <PlayerBar colour={c} fen={shown} name="Computer" rating={setup.opponent === "full" ? "full strength" : `about ${setup.rating}`} toMove={theirTurn} note={thinking ? "thinking…" : null} />
    );
  const yourMovesSoFar = ucis.filter((_, i) => sideToMove(fens[i]) === you).length;

  return (
    <Workspace
      back={spar ? { href: "/train/sparring", label: "Play it out" } : { onClick: onNew, label: "New game" }}
      eyebrow={spar ? <SparLine spar={spar} /> : undefined}
      title={spar ? "Play it out" : "Practice game"}
      meta={`You play ${you === "white" ? "White" : "Black"} against ${setup.opponent === "full" ? "the engine at full strength" : `an opponent rated about ${setup.rating}`}`}
      boardTop={bar(orientation === "white" ? "black" : "white")}
      boardBottom={bar(orientation)}
      board={
        <Board
          fen={pendingFen ?? shown}
          orientation={orientation}
          lastMove={pending ? uciSquares(pending.uci) : nav.index > 0 ? uciSquares(ucis[nav.index - 1]) : undefined}
          arrows={
            pending?.revealed
              ? [{ from: pending.hung.capture.slice(0, 2), to: pending.hung.capture.slice(2, 4), tone: "bad" }]
              : hint && nav.live && !pending
                ? [{ from: hint.slice(0, 2), to: hint.slice(2, 4), tone: "good" }]
                : undefined
          }
          interactive={nav.live && !theirTurn && !ending && !pending}
          player={nav.live && !ending && !pending ? you : undefined}
          onMove={onMove}
          onWheelStep={(d) => (d < 0 ? nav.prev() : nav.next())}
          label={`Practice game. ${!nav.live ? "Looking at an earlier position." : theirTurn ? "Opponent to move." : "Your move."}`}
        />
      }
      underBoard={
        <BoardControls
          fen={shown}
          orientation={orientation}
          onFlip={() => setOrientation((o) => (o === "white" ? "black" : "white"))}
          nav={nav}
          pgn={pgn}
          analysisHref={`${analyseHref}&ply=${nav.index}`}
          backToLive={!nav.live && !ending ? nav.last : undefined}
        />
      }
      top={
        <TaskCard live>
          {ending ? (
            <>
              <Fact big>{outcome}</Fact>
              <p className="mt-1 text-body text-ink-soft">
                {ending.why}.{hintsUsed > 0 ? ` ${hintsUsed} ${hintsUsed === 1 ? "hint" : "hints"}.` : ""}
                {` ${hung === 0 ? "Nothing left hanging." : `${hung} ${hung === 1 ? "piece" : "pieces"} left to be taken for nothing.`}`}
                {takebacks > 0 ? ` ${takebacks} ${takebacks === 1 ? "takeback" : "takebacks"}.` : ""}
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                {ucis.length > 0 && (
                  <Button variant="primary" onClick={() => void review()} disabled={saving === "busy"}>
                    {saving === "busy" ? "Saving…" : "Review this game"}
                  </Button>
                )}
                <ButtonLink
                  href={ucis.length > 0 ? analyseHref : `/analysis?fen=${encodeURIComponent(setup.start.fen)}`}
                  variant={ucis.length > 0 ? "secondary" : "primary"}
                  icon={<Microscope aria-hidden className="size-4" />}
                >
                  Open in analysis
                </ButtonLink>
                <Button variant="secondary" onClick={onRematch} icon={<RotateCcw aria-hidden className="size-4" />}>
                  Rematch
                </Button>
                <Button variant="quiet" onClick={onNew}>
                  New game
                </Button>
              </div>
              {saving === "error" && <p className="mt-2 text-small text-blunder">Couldn&apos;t save the game. Try again.</p>}
            </>
          ) : pending ? (
            <>
              <Fact>Wait: what can they take?</Fact>
              <p className="mt-1 text-small text-ink-soft">
                {pending.revealed
                  ? `${uciToSan(pendingFen!, pending.hung.capture)} wins your ${pending.hung.role} on ${pending.hung.square} for nothing.`
                  : `Before ${uciToSan(fen, pending.uci)} counts, look at every capture ${them === "white" ? "White" : "Black"} has after it.`}
              </p>
              <div className="mt-3 flex flex-wrap gap-1.5">
                <Button variant="primary" onClick={() => setPending(null)} icon={<Undo2 aria-hidden className="size-4" />}>
                  Take it back
                </Button>
                {!pending.revealed && (
                  <Button variant="secondary" onClick={() => setPending({ ...pending, revealed: true })}>
                    Show me
                  </Button>
                )}
                <Button variant="quiet" onClick={confirmPending}>
                  Play it anyway
                </Button>
              </div>
            </>
          ) : (
            <>
              <Fact>{!nav.live ? "Looking back. The game waits for you." : theirTurn ? "Your opponent is thinking…" : "Your move"}</Fact>
              {(notice || bookNote) && <p className="mt-1 text-small text-ink-soft">{notice ?? bookNote}</p>}
              <div className="mt-3 flex flex-wrap gap-1.5">
                <Button variant="secondary" onClick={takeback} disabled={yourMovesSoFar === 0} icon={<Undo2 aria-hidden className="size-4" />}>
                  Take back
                </Button>
                {setup.hints && (
                  <Button variant="secondary" onClick={() => void showHint()} disabled={theirTurn || !nav.live || hinting} icon={<Lightbulb aria-hidden className="size-4" />}>
                    Hint
                  </Button>
                )}
                <Button variant="quiet" onClick={() => void offerDraw()} icon={<Handshake aria-hidden className="size-4" />}>
                  Offer a draw
                </Button>
                <Button variant="quiet" onClick={switchSides} icon={<ArrowLeftRight aria-hidden className="size-4" />}>
                  Switch sides
                </Button>
                <Button
                  variant="quiet"
                  onClick={() => {
                    if (resignLeft !== null) {
                      setResignLeft(null);
                      return resign();
                    }
                    setResignLeft(5);
                  }}
                  icon={<Flag aria-hidden className="size-4" />}
                  className={resignLeft !== null ? "text-blunder" : ""}
                >
                  {resignLeft !== null ? `Resign: press again (${resignLeft}s)` : "Resign"}
                </Button>
                {resignLeft !== null && (
                  <Button variant="quiet" onClick={() => setResignLeft(null)}>
                    Cancel
                  </Button>
                )}
              </div>
            </>
          )}
        </TaskCard>
      }
    >
      <h2 className="text-small font-semibold text-ink-soft">Moves</h2>
      {sans.length === 0 ? (
        <p className="mt-1 text-small text-ink-soft">{setup.start.moves ? `Starting after ${setup.start.moves}` : "No moves yet."}</p>
      ) : (
        <p className="mt-1 max-w-[60ch] text-body leading-relaxed">
          {sans.map((s, i) => {
            const ply = startPly + i;
            const current = nav.index === i + 1;
            return (
              <button
                key={i}
                type="button"
                onClick={() => nav.go(i + 1)}
                aria-current={current ? "true" : undefined}
                className={`mr-1 whitespace-nowrap rounded-[4px] px-1 ${current ? "bg-brass-wash font-semibold" : "hover:bg-surface-sunk"}`}
              >
                {(ply % 2 === 0 || i === 0) && <span className="text-ink-faint">{moveNumberLabel(ply)}</span>}
                <MoveText san={s} />
              </button>
            );
          })}
        </p>
      )}
      <p className="mt-2 text-caption text-ink-faint">{them === "white" ? "White" : "Black"} is the computer. Step back with ← or the wheel; the game waits.</p>
    </Workspace>
  );
}

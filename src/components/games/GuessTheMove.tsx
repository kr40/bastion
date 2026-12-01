"use client";

import { BookmarkPlus } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Board } from "@/components/board/Board";
import { BoardPageSkeleton } from "@/components/board/BoardPageSkeleton";
import { MoveText } from "@/components/board/MoveText";
import { Button, ButtonLink } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { Workspace } from "@/components/workspace/Workspace";
import { moveNumberLabel } from "@/lib/chess/analysis";
import { gameEnd, playUci, sideToMove, uciSquares, uciToSan } from "@/lib/chess/position";
import { ROOT, endOfLine, pathTo, treeFromPgn } from "@/lib/chess/tree";
import type { Color } from "@/lib/chess/types";
import { getActiveEngine } from "@/lib/engine/active";
import { PromptCard } from "@/components/train/DrillFrame";

/**
 * Guess the move (PLAN-3 phase 26): play one side of a master game. Each of
 * your moves gets full credit if it's the master's move or the engine rates it
 * within 0.3 pawns of its best, half credit down to a pawn worse, none beyond.
 * Then the master's move is shown with the engine's view, and the game goes on.
 * Saved after every move, so it can be picked up later.
 */

type Entry = { ply: number; yours: string; master: string; credit: number; loss: number | null };

const FULL = 0.3;
const PART = 1.0;

/** The engine's score in pawns for the side to move (mates as 30). */
async function evalFor(fen: string): Promise<{ best: string | null; pawns: number } | null> {
  const end = gameEnd(fen);
  if (end) return { best: null, pawns: end.kind === "checkmate" ? -30 : 0 };
  try {
    const { engine } = await getActiveEngine();
    const r = await engine.analyse(fen, { depth: 15, movetime: 2000, multiPv: 1 });
    const l = r?.lines[0];
    if (!l) return null;
    const sign = sideToMove(fen) === "white" ? 1 : -1;
    return { best: l.pv[0] ?? null, pawns: l.mate != null ? (l.mate > 0 ? 30 : -30) * sign : (sign * (l.cp ?? 0)) / 100 };
  } catch {
    return null;
  }
}

export function GuessTheMove({ gameRef, side }: { gameRef: string; side: Color }) {
  const [moves, setMoves] = useState<{ uci: string; san: string; fen: string }[] | null>(null);
  const [startFen, setStartFen] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [ply, setPly] = useState(0);
  const [log, setLog] = useState<Entry[]>([]);
  const [phase, setPhase] = useState<"guess" | "checking" | "reveal" | "done">("guess");
  const [last, setLast] = useState<Entry | null>(null);
  const [lastUci, setLastUci] = useState<string | null>(null);
  const [view, setView] = useState<string | null>(null);
  const [token, setToken] = useState(0);
  const [studied, setStudied] = useState(false);
  const run = useRef(0);
  const busy = useRef(false);

  // Load the game, then where you left it.
  useEffect(() => {
    let live = true;
    run.current++;
    busy.current = false;
    Promise.all([
      fetch(`/api/databases?game=${gameRef}`).then((r) => (r.ok ? r.text() : Promise.reject(new Error("not found")))),
      fetch(`/api/guess?ref=${gameRef}`, { cache: "no-store" }).then((r) => r.json()),
    ])
      .then(([pgn, saved]: [string, { side: Color; ply: number; log: Entry[]; finished: boolean } | null]) => {
        if (!live) return;
        const t = treeFromPgn(pgn);
        if ("error" in t) throw new Error(t.error);
        const line = pathTo(t, endOfLine(t, ROOT)).map((id) => t.nodes[id]);
        setStartFen(t.startFen);
        setMoves(line.map((n) => ({ uci: n.uci, san: n.san, fen: n.fen })));
        const h = t.headers;
        setTitle(`${h.White ?? "White"} vs ${h.Black ?? "Black"}${h.Date ? `, ${h.Date.slice(0, 4)}` : ""}`);
        setView(null);
        setLast(null);
        setLastUci(null);
        if (saved && saved.side === side) {
          setPly(Math.min(saved.ply, line.length));
          setLog(saved.log);
          setPhase(saved.finished || saved.ply >= line.length ? "done" : "guess");
        } else {
          setPly(0);
          setLog([]);
          setPhase("guess");
        }
      })
      .catch(() => live && setError("Couldn't load that game from your databases."));
    return () => {
      live = false;
    };
  }, [gameRef, side]);

  const fens = useMemo(() => (startFen && moves ? [startFen, ...moves.map((m) => m.fen)] : []), [startFen, moves]);

  const save = useCallback(
    (nextPly: number, nextLog: Entry[], finished: boolean) =>
      void fetch("/api/guess", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ref: gameRef, title, side, ply: nextPly, log: nextLog, finished }) }).catch(() => {}),
    [gameRef, title, side],
  );

  // The other side's moves play themselves.
  useEffect(() => {
    if (!moves || !fens.length || phase !== "guess") return;
    if (ply >= moves.length) {
      const t = setTimeout(() => {
        setPhase("done");
        save(ply, log, true);
      }, 0);
      return () => clearTimeout(t);
    }
    if (sideToMove(fens[ply]) !== side) {
      const t = setTimeout(() => setPly((p) => p + 1), 500);
      return () => clearTimeout(t);
    }
  }, [moves, fens, ply, phase, side, save, log]);

  if (error) return <EmptyState title="Game not found" body={error} action={<ButtonLink href="/games/masters" variant="primary">Back to the games</ButtonLink>} />;
  if (!moves || !fens.length) return <BoardPageSkeleton />;

  const fen = view ?? fens[Math.min(ply, fens.length - 1)];
  const points = log.reduce((n, e) => n + e.credit, 0);

  const onMove = async (uci: string) => {
    if (busy.current || phase !== "guess" || ply >= moves.length || sideToMove(fens[ply]) !== side) return;
    const here = fens[ply];
    const nextFen = playUci(here, uci);
    if (!nextFen) return;
    busy.current = true;
    const myPly = ply;
    const master = moves[myPly];
    const yoursSan = uciToSan(here, uci) ?? uci;
    setView(nextFen);
    setLastUci(uci);
    setPhase("checking");
    const myRun = ++run.current;
    let credit = 0;
    let loss: number | null = null;
    try {
      if (yoursSan === master.san) credit = 1;
      else {
        // One engine, one analysis at a time: the second would cancel the first.
        const best = await evalFor(here);
        if (myRun !== run.current) return;
        const after = await evalFor(nextFen);
        if (myRun !== run.current) return;
        if (best && after) {
          loss = Math.max(0, best.pawns + after.pawns); // after is from the other side's view
          credit = loss <= FULL ? 1 : loss <= PART ? 0.5 : 0;
        }
      }
      if (myRun !== run.current) return;
      const entry: Entry = { ply: myPly, yours: yoursSan, master: master.san, credit, loss };
      setLast(entry);
      setPhase("reveal");
      const nextLog = [...log, entry];
      setLog(nextLog);
      save(myPly + 1, nextLog, false);
    } finally {
      if (myRun === run.current) busy.current = false;
    }
  };

  const goOn = () => {
    run.current++;
    busy.current = false;
    setView(null);
    setLast(null);
    setLastUci(null);
    setPly((p) => p + 1);
    setPhase("guess");
    setToken((t) => t + 1);
  };

  const startOver = () => {
    run.current++;
    busy.current = false;
    setView(null);
    setLast(null);
    setLastUci(null);
    setPly(0);
    setLog([]);
    setPhase("guess");
    setToken((t) => t + 1);
    save(0, [], false);
  };

  const addToStudy = async () => {
    const [dbId, id] = gameRef.split("-").map(Number);
    await fetch("/api/study", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "add", db: dbId, id, title }) });
    setStudied(true);
  };

  const misses = log.filter((e) => e.credit === 0);
  const yourMoves = moves.filter((_, i) => sideToMove(fens[i]) === side).length;

  return (
    <Workspace
      back={{ href: "/games/masters", label: "Guess the move" }}
      eyebrow={`Guess the move as ${side === "white" ? "White" : "Black"}`}
      title={title}
      actions={
        <span className="flex items-center gap-3">
          <span className="tabular text-small text-ink-soft">
            {points.toFixed(1).replace(/\.0$/, "")} of {log.length}
          </span>
          {(ply > 0 || log.length > 0) && (
            <Button variant="quiet" className="h-8" onClick={startOver}>
              Start over
            </Button>
          )}
          <Button variant="quiet" className="h-8" disabled={studied} onClick={() => void addToStudy()} icon={<BookmarkPlus aria-hidden className="size-4" />}>
            {studied ? "In your study list" : "Study later"}
          </Button>
        </span>
      }
      board={
        <Board
          fen={fen}
          orientation={side}
          lastMove={view && lastUci ? uciSquares(lastUci) : ply > 0 ? uciSquares(moves[ply - 1].uci) : undefined}
          arrows={phase === "reveal" && last && last.yours !== last.master ? [{ from: uciSquares(moves[last.ply].uci)[0], to: uciSquares(moves[last.ply].uci)[1], tone: "good" }] : []}
          interactive={phase === "guess" && ply < moves.length && sideToMove(fens[ply]) === side}
          onMove={(u) => void onMove(u)}
          resetToken={token}
          label={`Guess the move. ${side === "white" ? "White" : "Black"} to play.`}
        />
      }
    >
      <div aria-live="polite">
        {phase === "guess" && ply < moves.length && (
          <PromptCard title={sideToMove(fens[ply]) === side ? `What did the master play at move ${moveNumberLabel(ply).replace(/[.…]$/, "")}?` : "The other side moves…"}>
            <p className="text-ink-soft">Full credit for the master&apos;s move or one the engine rates as good; half for a move within a pawn.</p>
          </PromptCard>
        )}
        {phase === "checking" && <PromptCard title="Checking your move…">The engine is comparing it with the master&apos;s.</PromptCard>}
        {phase === "reveal" && last && (
          <PromptCard tone={last.credit === 1 ? "good" : last.credit === 0 ? "bad" : undefined} title={last.yours === last.master ? "The master's move" : last.credit === 1 ? "As good as the master's" : last.credit === 0.5 ? "Half credit" : "Not this time"}>
            <p>
              You played <MoveText san={last.yours} className="font-semibold" />
              {last.yours !== last.master && (
                <>
                  ; the master played <MoveText san={last.master} className="font-semibold" />
                </>
              )}
              .
              {last.loss !== null && last.yours !== last.master
                ? last.loss < 0.05
                  ? " The engine rates yours just as strong as its best move."
                  : ` The engine rates yours ${last.loss.toFixed(1)} pawns worse than its best move.`
                : ""}
            </p>
            <Button className="mt-3" variant="primary" onClick={goOn}>
              Continue
            </Button>
          </PromptCard>
        )}
        {phase === "done" && (
          <PromptCard tone="good" title="Game over">
            <p>
              {points.toFixed(1).replace(/\.0$/, "")} out of {log.length} ({log.length ? Math.round((points / log.length) * 100) : 0}%), over {yourMoves} moves.
            </p>
            {misses.length > 0 && (
              <p className="mt-2 text-small text-ink-soft">
                The biggest misses:{" "}
                {misses
                  .sort((a, b) => (b.loss ?? 0) - (a.loss ?? 0))
                  .slice(0, 3)
                  .map((e) => `${moveNumberLabel(e.ply)}${e.master} (you: ${e.yours})`)
                  .join(", ")}
                .
              </p>
            )}
            <div className="mt-3 flex flex-wrap gap-2">
              <ButtonLink href={`/analysis?ref=${gameRef}`} variant="secondary">
                Open on the analysis board
              </ButtonLink>
              <ButtonLink href="/games/masters" variant="quiet">
                Another game
              </ButtonLink>
            </div>
          </PromptCard>
        )}
      </div>
    </Workspace>
  );
}


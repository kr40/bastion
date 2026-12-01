"use client";

import { useEffect, useRef, useState } from "react";
import { Board } from "@/components/board/Board";
import { Button } from "@/components/ui/Button";
import { engineMove } from "@/lib/engine/play";
import { gameEnd, playUci, sideToMove, uciSquares } from "@/lib/chess/position";
import { TaskCard } from "@/components/train/DrillFrame";
import { Fact } from "@/components/ui/Text";

/**
 * A timed mate (PLAN-3 phase 31 skill test): checkmate the engine's king from
 * the position inside the time and move limits. The clock starts with your
 * first move; the engine's thinking time doesn't count.
 */
export function SkillMate({ fen, seconds, maxMoves, onResult }: { fen: string; seconds: number; maxMoves: number; onResult: (passed: boolean, summary: string) => void }) {
  const you = sideToMove(fen);
  const [fens, setFens] = useState([fen]);
  const [last, setLast] = useState<string | null>(null);
  const [state, setState] = useState<"ready" | "play" | "thinking" | "won" | "lost">("ready");
  const [why, setWhy] = useState<string | null>(null);
  const [used, setUsed] = useState(0);
  const spent = useRef(0);
  const turnStart = useRef(0);
  const reported = useRef(false);

  // Your clock runs only on your turn.
  useEffect(() => {
    if (state !== "play") return;
    turnStart.current = Date.now();
    const t = setInterval(() => {
      const total = spent.current + (Date.now() - turnStart.current);
      setUsed(total);
      if (total >= seconds * 1000) {
        clearInterval(t);
        spent.current = total;
        end(false, `Time ran out after ${seconds} seconds.`);
      }
    }, 100);
    return () => clearInterval(t);
    // end is stable enough for this: it only reads refs and setters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, seconds]);

  const yourMoves = Math.ceil((fens.length - 1) / 2);
  function end(passed: boolean, text: string) {
    setState(passed ? "won" : "lost");
    setWhy(text);
    if (reported.current) return;
    reported.current = true;
    onResult(passed, text);
  }

  const onMove = async (uci: string) => {
    if (state !== "play") return;
    spent.current += Date.now() - turnStart.current;
    setUsed(spent.current);
    const after = playUci(fens.at(-1)!, uci);
    if (!after) return;
    const list = [...fens, after];
    setFens(list);
    setLast(uci);
    const e = gameEnd(after);
    const n = Math.ceil((list.length - 1) / 2);
    if (e?.kind === "checkmate") return end(true, `Checkmate in ${n} moves, ${Math.round(spent.current / 1000)} seconds.`);
    if (e?.kind === "stalemate") return end(false, "Stalemate: the king had no move but wasn't in check.");
    if (e) return end(false, "Not enough left to mate.");
    if (n >= maxMoves) return end(false, `${maxMoves} moves without mate.`);
    setState("thinking");
    const reply = await engineMove(after, "best").catch(() => null);
    if (!reply) return end(false, "The engine couldn't answer; try again.");
    const next = playUci(after, reply)!;
    setFens([...list, next]);
    setLast(reply);
    const e2 = gameEnd(next);
    if (e2) return end(false, e2.kind === "stalemate" ? "Stalemate." : "Your piece was lost.");
    setState("play");
  };

  const left = Math.max(0, seconds - Math.floor(used / 1000));
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,560px)_minmax(0,1fr)]">
      <Board fen={fens.at(-1)!} orientation={you} lastMove={last ? uciSquares(last) : undefined} interactive={state === "play"} onMove={(u) => void onMove(u)} player={you} label="Skill test: checkmate the king." />
      <div aria-live="polite">
        <p className="tabular font-display text-[3rem] leading-none">{left}s</p>
        <p className="mt-1 text-small text-ink-soft">
          Move {yourMoves} of {maxMoves}. Your clock runs only on your turn.
        </p>
        {state === "ready" && (
          <Button variant="primary" size="lg" className="mt-4" onClick={() => setState("play")}>
            Start the clock
          </Button>
        )}
        {state === "thinking" && <p className="mt-4 text-body text-ink-soft">The engine is defending…</p>}
        {(state === "won" || state === "lost") && (
          <TaskCard className="mt-4" tone={state === "won" ? "good" : "bad"}>
            <Fact big>{state === "won" ? "Passed" : "Not this time"}</Fact>
            <p className="mt-1 text-body text-ink-soft">{why}</p>
            <Button variant="secondary" className="mt-3" onClick={() => window.location.reload()}>
              Try again
            </Button>
          </TaskCard>
        )}
      </div>
    </div>
  );
}

"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Board } from "@/components/board/Board";
import { MoveText } from "@/components/board/MoveText";
import { Button } from "@/components/ui/Button";
import { START_FEN, gamePositions, uciSquares, uciToSan } from "@/lib/chess/position";
import type { Color } from "@/lib/chess/types";

/**
 * Your repertoire from memory (PLAN-3 phase 31 skill test): your longest
 * prepared line for each colour. The replies are played for you; every move
 * of yours must be the one you prepared. One slip ends the test.
 */
export function RepertoireTest({ lines, onResult }: { lines: { side: Color; ucis: string[] }[]; onResult: (passed: boolean, summary: string) => void }) {
  const [li, setLi] = useState(0);
  const [ply, setPly] = useState(0);
  const [reset, setReset] = useState(0);
  const [slip, setSlip] = useState<{ yours: string; wanted: string; fen: string } | null>(null);
  const [done, setDone] = useState(false);
  const line = lines[li];
  const fens = line ? gamePositions(START_FEN, line.ucis) : [START_FEN];
  const fen = fens[ply];
  const yourTurn = !!line && (ply % 2 === 0) === (line.side === "white");
  const total = lines.reduce((n, l) => n + l.ucis.filter((_, i) => (i % 2 === 0) === (l.side === "white")).length, 0);

  // The replies play themselves; the end of a line moves to the next one.
  useEffect(() => {
    if (!line || slip || done) return;
    if (ply >= line.ucis.length) {
      const t = setTimeout(() => {
        if (li + 1 < lines.length) {
          setLi(li + 1);
          setPly(0);
        } else {
          setDone(true);
          onResult(true, `All ${total} moves of ${lines.length === 2 ? "both lines" : "the line"} from memory.`);
        }
      }, 700);
      return () => clearTimeout(t);
    }
    if (!yourTurn) {
      const t = setTimeout(() => setPly(ply + 1), 450);
      return () => clearTimeout(t);
    }
  }, [ply, line, yourTurn, li, lines.length, slip, done, onResult, total]);

  if (!lines.length)
    return (
      <p className="text-body text-ink-soft">
        You haven&apos;t built a repertoire yet.{" "}
        <Link href="/learn/repertoire" className="font-semibold text-brass-text hover:underline">
          Start one
        </Link>
      </p>
    );

  const onMove = (uci: string) => {
    if (!yourTurn || slip || done) return;
    const wanted = line.ucis[ply];
    if (uci.slice(0, 4) === wanted.slice(0, 4)) return setPly(ply + 1);
    setReset((n) => n + 1);
    setSlip({ yours: uciToSan(fen, uci) ?? uci, wanted: uciToSan(fen, wanted) ?? wanted, fen });
    onResult(false, `Slipped at move ${Math.floor(ply / 2) + 1} as ${line.side === "white" ? "White" : "Black"}: played ${uciToSan(fen, uci) ?? uci}, prepared ${uciToSan(fen, wanted) ?? wanted}.`);
  };

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,560px)_minmax(0,1fr)]">
      <Board fen={fen} orientation={line.side} lastMove={ply > 0 ? uciSquares(line.ucis[ply - 1]) : undefined} interactive={yourTurn && !slip && !done} onMove={onMove} resetToken={reset} player={line.side} label={`Your ${line.side === "white" ? "White" : "Black"} repertoire. ${yourTurn ? "Your move." : "Their reply."}`} />
      <div aria-live="polite">
        <p className="text-caption text-ink-soft">
          Line {li + 1} of {lines.length}: you play {line.side === "white" ? "White" : "Black"}, {line.ucis.length} half-moves long
        </p>
        <h2 className="mt-1 font-display text-h3">{done ? "Passed" : slip ? "Not this time" : yourTurn ? "Your prepared move?" : "Their reply…"}</h2>
        {slip && (
          <p className="mt-2 text-body">
            You played <MoveText san={slip.yours} />; your repertoire has <span className="font-semibold"><MoveText san={slip.wanted} /></span>.
          </p>
        )}
        {done && <p className="mt-2 text-body text-ink-soft">Every move of yours, from memory.</p>}
        {(slip || done) && (
          <div className="mt-4 flex gap-2">
            <Button variant="secondary" onClick={() => window.location.reload()}>
              {done ? "Take it again" : "Try again"}
            </Button>
            {slip && (
              <Link href={`/train/openings/line?side=${line.side}&line=${line.ucis.join(",")}`} className="inline-flex h-10 items-center px-3 text-small font-semibold text-brass-text hover:underline">
                Drill this line
              </Link>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

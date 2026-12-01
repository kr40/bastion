"use client";

import { CheckCircle2, ChevronRight } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Board } from "@/components/board/Board";
import { BoardControls } from "@/components/board/BoardControls";
import { MoveText } from "@/components/board/MoveText";
import { Button, ButtonLink } from "@/components/ui/Button";
import { useBoardKeys } from "@/components/workspace/useBoardKeys";
import { Workspace } from "@/components/workspace/Workspace";
import type { FamousGame } from "@/data/famous-games";
import { moveNumberLabel } from "@/lib/chess/analysis";
import { START_FEN, replaySan, uciSquares } from "@/lib/chess/position";

function saveDone(id: string) {
  void fetch("/api/lessons", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ slug: "famous-games", chapter: id, mistakes: 0 }),
  }).catch(() => {});
}

/**
 * A famous game played through move by move (PLAN-7, "Games you must know"): first its history and
 * what to look for, then every move with what it does. The board, the move in words and the list of
 * moves show the same place in the game; the arrow keys and the buttons under the board step
 * through it. The game counts as read once its last move has been reached.
 */
export function GameStory({ game, wasDone, next }: { game: FamousGame; wasDone: boolean; next: { id: string; title: string } | null }) {
  const played = useMemo(() => replaySan(START_FEN, game.moves.map(([san]) => san)), [game]);
  /** 0 is the position before the first move, with the story; n is the position after the nth move. */
  const [at, setAt] = useState(0);
  const [done, setDone] = useState(wasDone);
  const [orientation, setOrientation] = useState(game.side);
  const last = game.moves.length;
  const go = (i: number) => {
    const n = Math.max(0, Math.min(last, i));
    setAt(n);
    if (n === last && !done) {
      setDone(true);
      saveDone(game.id);
    }
  };
  const nav = { index: at, live: at === last, canPrev: at > 0, canNext: at < last, first: () => go(0), prev: () => go(at - 1), next: () => go(at + 1), last: () => go(last), go };
  const flip = () => setOrientation((o) => (o === "white" ? "black" : "white"));
  useBoardKeys({ prev: nav.prev, next: nav.next, first: nav.first, last: nav.last, flip });

  // The move in the list stays in view as the game is stepped through.
  const current = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    current.current?.scrollIntoView({ block: "nearest" });
  }, [at]);

  const fen = at === 0 ? START_FEN : played[at - 1].fen;
  const move = at > 0 ? game.moves[at - 1] : null;
  const resultWords = game.result === "1-0" ? "White won" : game.result === "0-1" ? "Black won" : "Drawn";

  return (
    <Workspace
      back={{ href: "/learn/games", label: "Famous games" }}
      eyebrow={`${game.place}, ${game.year}`}
      title={game.title}
      meta={
        <span>
          <span className="font-semibold text-ink">{game.white}</span> against <span className="font-semibold text-ink">{game.black}</span>
          <span className="mx-2 text-ink-faint">|</span>
          {game.opening}
          <span className="mx-2 text-ink-faint">|</span>
          {resultWords}
        </span>
      }
      board={<Board fen={fen} orientation={orientation} interactive={false} lastMove={at > 0 ? uciSquares(played[at - 1].uci) : undefined} onWheelStep={(d) => (d < 0 ? nav.prev() : nav.next())} label={`${game.title}. ${at === 0 ? "The starting position" : `After ${moveNumberLabel(at - 1)}${game.moves[at - 1][0]}`}.`} />}
      underBoard={<BoardControls fen={fen} orientation={orientation} onFlip={flip} nav={nav} />}
    >
      {/* The one thing read first: the move on the board and what it does. Its height is kept, so the list under it does not move. */}
      <section aria-live="polite" className="min-h-[15rem] rounded-panel border border-line bg-surface px-4 py-3.5">
        {move ? (
          <>
            <p className="flex items-baseline gap-2">
              <span className="font-display text-h3">
                <span className="chess-mono text-ink-faint">{moveNumberLabel(at - 1)}</span>
                <MoveText san={move[0]} />
              </span>
              <span className="tabular ml-auto text-caption text-ink-soft">
                Move {Math.ceil(at / 2)} of {Math.ceil(last / 2)}
              </span>
            </p>
            <p className="mt-2 max-w-[62ch] text-body">{move[1]}</p>
            {at === last && <p className="mt-3 max-w-[62ch] text-body text-ink-soft">{game.after}</p>}
          </>
        ) : (
          <>
            {game.story.map((p) => (
              <p key={p.slice(0, 24)} className="mb-2 max-w-[64ch] text-body">
                {p}
              </p>
            ))}
            <h2 className="mt-3 font-sans text-small font-semibold text-ink-soft">What to look for</h2>
            <ul className="mt-1 max-w-[64ch] list-disc space-y-1 pl-5 text-body">
              {game.look.map((l) => (
                <li key={l.slice(0, 24)}>{l}</li>
              ))}
            </ul>
          </>
        )}
      </section>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        {at === 0 ? (
          <Button variant="primary" onClick={nav.next} icon={<ChevronRight aria-hidden className="size-4" />}>
            Play through the game
          </Button>
        ) : at === last ? (
          next ? (
            <ButtonLink href={`/learn/games/${next.id}`} variant="primary">
              Next game: {next.title}
            </ButtonLink>
          ) : (
            <ButtonLink href="/learn/games" variant="primary">
              All the games
            </ButtonLink>
          )
        ) : null}
        {done && (
          <span className="inline-flex items-center gap-1.5 text-small text-good">
            <CheckCircle2 aria-hidden className="size-4" />
            Read
          </span>
        )}
      </div>

      {/* Every move of the game: the one on the board is marked, and any of them can be chosen. */}
      <ol aria-label="The moves of the game" className="mt-4 max-h-56 overflow-y-auto rounded-panel border border-line bg-surface px-3 py-2 text-small leading-7">
        {game.moves.map(([san], i) => (
          <li key={i} className="inline">
            <button
              type="button"
              ref={at === i + 1 ? current : undefined}
              onClick={() => go(i + 1)}
              aria-current={at === i + 1 ? "true" : undefined}
              className={`whitespace-nowrap rounded-[3px] px-1 ${at === i + 1 ? "bg-brass-wash font-semibold text-ink" : "text-ink-soft hover:bg-surface-sunk hover:text-ink"}`}
            >
              {i % 2 === 0 && <span className="chess-mono text-ink-faint">{moveNumberLabel(i)}</span>}
              <MoveText san={san} />
            </button>{" "}
          </li>
        ))}
        <li className="inline font-semibold text-ink">{game.result === "1/2-1/2" ? "Draw" : game.result}</li>
      </ol>
    </Workspace>
  );
}

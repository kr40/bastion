"use client";

import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, FlipVertical2, Radio, Search } from "lucide-react";
import { Fragment, useEffect, useMemo, useState } from "react";
import { Board } from "@/components/board/Board";
import { IconButton } from "@/components/board/BoardControls";
import { MoveText } from "@/components/board/MoveText";
import { BackLink } from "@/components/ui/BackLink";
import { ShareBar } from "@/components/ui/Progress";
import { useBoardKeys } from "@/components/workspace/useBoardKeys";
import { parsePosition } from "@/lib/chess/parse-position";
import { START_FEN, replaySan, sideToMove, uciSquares } from "@/lib/chess/position";
import type { Color } from "@/lib/chess/types";
import { SECOND_SCREEN_CHANNEL, type SecondScreenMessage } from "@/lib/second-screen";
import { TaskCard } from "@/components/train/DrillFrame";

type Shared = SecondScreenMessage;
interface MoveStat {
  uci: string;
  san: string;
  games: number;
  score: number;
}
interface Info {
  turn: Color;
  repertoire: { san: string; uci: string; note: string | null } | null;
  yours: MoveStat[];
  yoursTotal: number;
  theirs: MoveStat[];
  theirsTotal: number;
}

/** The board's size here is its own choice, kept on this device: a second monitor and a phone want different ones. */
const SIZES = [
  { id: "s", label: "Small", px: 420, vh: 50 },
  { id: "m", label: "Medium", px: 620, vh: 66 },
  { id: "l", label: "Large", px: 900, vh: 84 },
] as const;
type Size = (typeof SIZES)[number]["id"];
const SIZE_KEY = "second-screen:size";

function lineText(line: string[], from: number) {
  return line.map((s, i) => {
    const p = from + i;
    const n = Math.floor(p / 2) + 1;
    return p % 2 === 0 ? `${n}.${s}` : i === 0 ? `${n}…${s}` : s;
  });
}

function Stats({ title, list, total }: { title: string; list: MoveStat[]; total: number }) {
  if (total === 0) return null;
  return (
    <section>
      <h2 className="text-small font-semibold text-ink-soft">{title}</h2>
      <ul className="mt-1 border-t border-line">
        {list.map((m) => (
          <li key={m.uci} className="flex items-center gap-4 border-b border-line py-2 text-body">
            <span className="w-16 shrink-0 font-semibold">
              <MoveText san={m.san} />
            </span>
            <ShareBar part={m.games} whole={total} count label={`Played ${m.games} of ${total} times`} className="min-w-0 flex-1" />
            <span className="tabular w-24 shrink-0 text-right text-small text-ink-soft">scores {m.score}%</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * The second screen: a large board and what you prepared for the position on it, in another
 * window or on a phone over your network. It shows what was sent to it last. The analysis board
 * sends its position while its second-screen button is on ("following" it); a line from a lesson,
 * your repertoire or the opening review is sent with "Second screen" there; or type a position.
 * Every move of what is shown can be stepped through here.
 */
export function GlanceView() {
  const [shared, setShared] = useState<Shared | null>(null);
  const [typed, setTyped] = useState<{ fen: string; line: string[] } | null>(null);
  const [query, setQuery] = useState("");
  const [queryError, setQueryError] = useState<string | null>(null);
  const [orientation, setOrientation] = useState<Color>("white");
  const [info, setInfo] = useState<{ fen: string; data: Info } | null>(null);
  const [size, setSizeState] = useState<Size>("m");
  // Where you have stepped to, and in which line: a new position sent here takes you back to its end.
  const [view, setView] = useState<{ key: string; index: number } | null>(null);

  useEffect(() => {
    const t = setTimeout(() => {
      try {
        const saved = localStorage.getItem(SIZE_KEY);
        if (saved === "s" || saved === "m" || saved === "l") setSizeState(saved);
      } catch {}
    }, 0);
    return () => clearTimeout(t);
  }, []);
  const setSize = (next: Size) => {
    setSizeState(next);
    try {
      localStorage.setItem(SIZE_KEY, next);
    } catch {}
  };

  // What was sent last: at once from this browser, and by asking the app every second and a half from another device.
  useEffect(() => {
    let live = true;
    const take = (m: Shared | null) => m && live && setShared((cur) => (!cur || m.at > cur.at ? m : cur));
    let channel: BroadcastChannel | null = null;
    try {
      channel = new BroadcastChannel(SECOND_SCREEN_CHANNEL);
      channel.onmessage = (e) => take(e.data as Shared);
    } catch {}
    const poll = () =>
      fetch("/api/glance")
        .then((r) => r.json())
        .then(take)
        .catch(() => {});
    poll();
    const t = setInterval(poll, 1500);
    return () => {
      live = false;
      clearInterval(t);
      channel?.close();
    };
  }, []);

  const following = !typed;
  const source = typed ? { fen: typed.fen, line: typed.line, from: 0, start: undefined as string | undefined } : shared ? { fen: shared.fen, line: shared.line, from: shared.from ?? 0, start: shared.start } : { fen: START_FEN, line: [] as string[], from: 0, start: undefined };
  const key = typed ? `typed:${typed.fen}:${typed.line.length}` : `sent:${shared?.at ?? 0}`;
  // Every position of the line, when it can be played through from its start (a line that starts mid-game without its starting position cannot).
  const positions = useMemo(() => {
    if (source.line.length === 0) return null;
    if (source.from !== 0 && !source.start) return null;
    try {
      const startFen = source.start ?? START_FEN;
      return [{ fen: startFen, uci: null as string | null }, ...replaySan(startFen, source.line)];
    } catch {
      return null;
    }
  }, [source.line, source.from, source.start]);
  const end = source.line.length;
  const index = view && view.key === key ? Math.min(view.index, end) : end;
  const go = (i: number) => positions && setView({ key, index: Math.max(0, Math.min(end, i)) });
  const fen = positions ? positions[index].fen : source.fen;
  const lastMove = positions && index > 0 && positions[index].uci ? uciSquares(positions[index].uci!) : undefined;
  const flip = () => setOrientation((o) => (o === "white" ? "black" : "white"));
  useBoardKeys({ prev: () => go(index - 1), next: () => go(index + 1), first: () => go(0), last: () => go(end), flip });

  useEffect(() => {
    let live = true;
    fetch(`/api/glance?fen=${encodeURIComponent(fen)}`)
      .then((r) => r.json())
      .then((data: Info) => live && setInfo({ fen, data }))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [fen]);

  const data = info?.fen === fen ? info.data : null;
  const turn = sideToMove(fen);
  const text = useMemo(() => lineText(source.line, source.from), [source.line, source.from]);
  const arrows = useMemo(() => {
    if (!data?.repertoire) return [];
    const [f, t] = uciSquares(data.repertoire.uci);
    return [{ from: f, to: t, tone: "brass" as const }];
  }, [data]);
  const chosen = SIZES.find((x) => x.id === size)!;
  const showing = typed
    ? "The position you typed. Follow goes back to what Bastion sends here."
    : !shared
      ? "Nothing has been sent yet. Turn on the second-screen button on the analysis board, or press Second screen on a line of a lesson or of your repertoire."
      : shared.title
        ? `${shared.title}. Sent from Bastion; step through it with the arrows.`
        : "Following the analysis board: the position on that board, as you step through a game there.";

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-[1400px] flex-col gap-4 px-4 py-4 sm:px-6">
      {/* This page has no menu: it is meant for a second window or a phone beside the board. */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <BackLink href="/" label="Back to Bastion" />
        <h1 className="text-[1.75rem] leading-[1.15] sm:text-h2">Second screen</h1>
      </div>
      <header className="flex flex-wrap items-center gap-2">
        <form
          className="flex min-w-48 flex-1 items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const r = parsePosition(query);
            if ("error" in r) return setQueryError(r.error);
            setQueryError(null);
            setTyped(r);
          }}
        >
          <label className="relative min-w-0 flex-1">
            <span className="sr-only">Find a position by its moves or a FEN</span>
            <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-faint" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="e4 c5 Nf3 d6, or a FEN"
              spellCheck={false}
              autoCapitalize="off"
              className="h-11 w-full rounded-control border border-line-strong bg-paper pl-9 pr-3 text-body outline-none placeholder:text-ink-faint focus:border-brass"
            />
          </label>
        </form>
        <button
          type="button"
          onClick={() => setTyped(null)}
          aria-pressed={following}
          title="Show what Bastion sends here: the analysis board's position, or a line sent with Second screen"
          className={`inline-flex h-11 shrink-0 items-center gap-1.5 rounded-control px-3 text-small font-semibold ${following ? "bg-brass-wash text-ink" : "border border-line-strong text-ink-soft hover:text-ink"}`}
        >
          <Radio aria-hidden className="size-4" />
          {following ? "Following" : "Follow"}
        </button>
        <div role="group" aria-label="Board size" className="inline-flex shrink-0 items-center rounded-control border border-line bg-surface-sunk p-0.5">
          {SIZES.map((x) => (
            <button key={x.id} type="button" onClick={() => setSize(x.id)} aria-pressed={size === x.id} title={`${x.label} board`} className={`inline-flex h-9 items-center rounded-[5px] px-3 text-small font-semibold transition-colors ${size === x.id ? "border border-line-strong/80 bg-surface text-ink shadow-[var(--shadow-xs)]" : "border border-transparent text-ink-soft hover:text-ink"}`}>
              {x.label}
            </button>
          ))}
        </div>
      </header>
      {queryError && <p className="-mt-2 text-small text-blunder">{queryError}</p>}
      <p className="-mt-1 max-w-[80ch] text-small text-ink-soft">{showing}</p>

      {/* The board at the size chosen (never taller than the window), with what you prepared beside it (under it on a phone). */}
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,min(var(--board-vh),var(--board-px)))_minmax(0,1fr)]" style={{ "--board-px": `${chosen.px}px`, "--board-vh": `${chosen.vh}vh` } as React.CSSProperties}>
        <div className="mx-auto w-full" style={{ maxWidth: `min(100%, ${chosen.px}px, ${chosen.vh + 6}vh)` }}>
          <Board fen={fen} orientation={orientation} interactive={false} arrows={arrows} lastMove={lastMove} onWheelStep={(d) => go(index + (d < 0 ? -1 : 1))} label={`${turn === "white" ? "White" : "Black"} to move`} sound={false} />
          <div className="mt-1 flex items-center gap-1">
            <IconButton label="Flip the board (F)" onClick={flip}>
              <FlipVertical2 className="size-4" />
            </IconButton>
            <span className="flex-1" />
            <IconButton label="First move" onClick={() => go(0)} disabled={!positions || index === 0}>
              <ChevronsLeft className="size-4" />
            </IconButton>
            <IconButton label="Back one move (←)" onClick={() => go(index - 1)} disabled={!positions || index === 0}>
              <ChevronLeft className="size-4" />
            </IconButton>
            <IconButton label="On one move (→)" onClick={() => go(index + 1)} disabled={!positions || index === end}>
              <ChevronRight className="size-4" />
            </IconButton>
            <IconButton label="Last move" onClick={() => go(end)} disabled={!positions || index === end}>
              <ChevronsRight className="size-4" />
            </IconButton>
          </div>
        </div>

        <div className="flex min-w-0 flex-col gap-5">
          <TaskCard as="section" live>
            {data?.repertoire ? (
              <>
                <p className="text-small font-semibold text-ink-soft">Your move as {turn === "white" ? "White" : "Black"}</p>
                <p className="mt-1 font-display text-[3.5rem] leading-none text-brass-text">
                  <MoveText san={data.repertoire.san} />
                </p>
                {data.repertoire.note && <p className="mt-2 text-body">{data.repertoire.note}</p>}
              </>
            ) : (
              <p className="text-body text-ink-soft">{data ? `Nothing prepared here for ${turn === "white" ? "White" : "Black"}.` : "…"}</p>
            )}
          </TaskCard>

          <section>
            <h2 className="text-small font-semibold text-ink-soft">Moves</h2>
            {text.length === 0 ? (
              <p className="mt-1 text-body text-ink-soft">{following && !shared ? "Waiting for a position…" : "The starting position."}</p>
            ) : (
              // Every move from the first, each one a button: a long game scrolls inside its own box.
              <p className="mt-1 max-h-[14.5rem] max-w-[64ch] overflow-y-auto text-body leading-relaxed">
                {text.map((m, k) => {
                  const current = k === index - 1;
                  const [, number, san] = m.match(/^(\d+(?:\.|…))?(.*)$/) ?? [];
                  const inner = (
                    <>
                      {number && <span className="text-ink-faint">{number}</span>}
                      <MoveText san={san ?? m} />
                    </>
                  );
                  // A real space after each move, so the line can wrap between moves and never inside one.
                  return (
                    <Fragment key={`${k}${m}`}>
                      {positions ? (
                        <button type="button" onClick={() => go(k + 1)} aria-current={current ? "true" : undefined} className={`whitespace-nowrap rounded-[4px] px-1 ${current ? "bg-brass-wash font-semibold" : "hover:bg-surface-sunk"}`}>
                          {inner}
                        </button>
                      ) : (
                        <span className={`whitespace-nowrap rounded-[4px] px-1 ${k === text.length - 1 ? "bg-brass-wash font-semibold" : ""}`}>{inner}</span>
                      )}{" "}
                    </Fragment>
                  );
                })}
              </p>
            )}
          </section>

          {data && (
            <div className="flex flex-col gap-5">
              <Stats title="Your opponents played here" list={data.theirs} total={data.theirsTotal} />
              <Stats title="In all your games" list={data.yours} total={data.yoursTotal} />
            </div>
          )}
        </div>
      </div>

      <p className="mt-auto pt-6 text-caption text-ink-faint">
        For study, preparation before a game, and daily (correspondence) games. Using it during a live rated game on Chess.com or Lichess breaks their rules.
      </p>
    </div>
  );
}

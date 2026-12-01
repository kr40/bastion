"use client";

import { Plus, Target, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Board } from "@/components/board/Board";
import { BoardControls } from "@/components/board/BoardControls";
import { MoveText } from "@/components/board/MoveText";
import { Button } from "@/components/ui/Button";
import { START_FEN, playUci, positionKey, sideToMove, uciSquares, uciToSan, validateFen } from "@/lib/chess/position";
import type { Color } from "@/lib/chess/types";
import { useAnalysis } from "@/lib/engine/useAnalysis";
import { useCoachScreen } from "@/lib/coach/screen";
import { Workspace } from "@/components/workspace/Workspace";
import { useBoardKeys } from "@/components/workspace/useBoardKeys";

type Lens = "level" | "masters" | "mine";
interface Row {
  uci: string;
  san: string;
  games: number;
  /** Score for the side to move, 0-100. */
  score: number;
}
type LensData = { ok: true; total: number; rows: Row[] } | { ok: false; message: string; needsToken?: boolean } | null;

interface ExplorerResp {
  ok: boolean;
  message?: string;
  reason?: string;
  data?: { moves: { uci: string; san: string; white: number; draws: number; black: number }[] };
}

function fromExplorer(r: ExplorerResp, turn: Color): LensData {
  if (!r.ok || !r.data) return { ok: false, message: r.message ?? "Unavailable", needsToken: r.reason === "needs-token" };
  const rows = r.data.moves.map((m) => {
    const games = m.white + m.draws + m.black;
    const wins = turn === "white" ? m.white : m.black;
    return { uci: m.uci, san: m.san, games, score: games ? Math.round(((wins + m.draws / 2) / games) * 100) : 0 };
  });
  return { ok: true, total: rows.reduce((n, x) => n + x.games, 0), rows };
}

const LENS_LABEL: Record<Lens, string> = { level: "Players at my level", masters: "Masters", mine: "My games" };

/** Engine verdict on a candidate move, in plain words, from the mover's point of view. */
function verdict(loss: number | undefined): { text: string; className: string } {
  if (loss === undefined) return { text: "Not in the engine's top five", className: "text-ink-faint" };
  if (loss <= 3) return { text: "Engine's choice or equal", className: "text-good" };
  if (loss <= 8) return { text: "Fine", className: "text-good" };
  if (loss <= 15) return { text: "Dubious", className: "text-inaccuracy" };
  return { text: "A mistake", className: "text-blunder" };
}

/** Reads the position from the URL; a new position starts a fresh board. */
export function PrepBoard() {
  const params = useSearchParams();
  const f = params.get("fen");
  const v = f ? validateFen(f) : null;
  const initial = v && "fen" in v ? v.fen : START_FEN;
  return <PrepBoardInner key={initial} initial={initial} initialSide={params.get("side") === "black" ? "black" : "white"} />;
}

function PrepBoardInner({ initial, initialSide }: { initial: string; initialSide: Color }) {
  const router = useRouter();
  // The line played on the board; `pos` is where you are in it, so you can step back and forward.
  const [history, setHistory] = useState<{ fen: string; uci: string | null }[]>([{ fen: initial, uci: null }]);
  const [pos, setPos] = useState(0);
  const [side, setSide] = useState<Color>(initialSide);
  const [lens, setLens] = useState<Lens>("level");
  const [data, setData] = useState<Record<Lens, LensData>>({ level: null, masters: null, mine: null });
  const [rep, setRep] = useState<Map<string, { uci: string; san: string }>>(new Map());
  const [gap, setGap] = useState<{ busy: boolean; text?: string }>({ busy: false });

  const fen = history[pos].fen;
  useCoachScreen({ screen: "Prep board", fen, orientation: side, note: `They're preparing their ${side} repertoire.` });
  const turn = sideToMove(fen);
  const yourTurn = turn === side;
  const lastUci = history[pos].uci;

  const loadRep = useCallback(() => {
    fetch(`/api/repertoire?side=${side}`)
      .then((r) => r.json() as Promise<{ key: string; uci: string; san: string }[]>)
      .then((list) => setRep(new Map(list.map((m) => [m.key, { uci: m.uci, san: m.san }]))))
      .catch(() => {});
  }, [side]);
  useEffect(loadRep, [loadRep]);

  useEffect(() => {
    let alive = true;
    const enc = encodeURIComponent(fen);
    const t = turn;
    Promise.all([
      fetch(`/api/explorer?db=lichess&fen=${enc}`).then((r) => r.json() as Promise<ExplorerResp>).then((r) => fromExplorer(r, t)),
      fetch(`/api/explorer?db=masters&fen=${enc}`).then((r) => r.json() as Promise<ExplorerResp>).then((r) => fromExplorer(r, t)),
      fetch(`/api/prep?fen=${enc}`)
        .then((r) => r.json() as Promise<{ total: number; moves: Row[] }>)
        .then((m): LensData => ({ ok: true, total: m.total, rows: m.moves })),
    ])
      .then(([level, masters, mine]) => alive && setData({ level, masters, mine }))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [fen, turn]);

  const analysis = useAnalysis(fen, { multiPv: 5 });
  const lossByUci = useMemo(() => {
    const best = analysis.lines[0];
    const m = new Map<string, number>();
    if (!best) return m;
    const forMover = (w: number) => (turn === "white" ? w : 100 - w);
    for (const l of analysis.lines) if (l.pv[0]) m.set(l.pv[0], Math.max(0, forMover(best.whiteWin) - forMover(l.whiteWin)));
    return m;
  }, [analysis.lines, turn]);

  const play = (uci: string) => {
    const next = playUci(fen, uci);
    if (!next) return;
    // The move that's already next in the line: just step forward.
    if (history[pos + 1]?.uci === uci) return setPos(pos + 1);
    setHistory([...history.slice(0, pos + 1), { fen: next, uci }]);
    setPos(pos + 1);
  };

  const mine = rep.get(positionKey(fen));
  const current = data[lens];
  const levelRows = data.level?.ok ? data.level.rows : [];
  const masterRows = data.masters?.ok ? data.masters.rows : [];

  const setAnswer = async (uci: string) => {
    await fetch("/api/repertoire", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "add", side, fen, uci }) });
    loadRep();
  };
  const removeAnswer = async () => {
    await fetch("/api/repertoire", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "remove", side, fen }) });
    loadRep();
  };
  const findGap = async () => {
    setGap({ busy: true });
    try {
      const r = await fetch(`/api/repertoire/coverage?side=${side}`);
      const j = (await r.json()) as { coverage: number; gaps: { fen: string; line: string[]; reach: number }[]; source: string };
      if (j.gaps.length === 0) {
        setGap({ busy: false, text: `No gaps found. Your ${side} repertoire covers ${Math.round(j.coverage * 100)}% of common play.` });
        return;
      }
      const g = j.gaps[0];
      setGap({ busy: false, text: `Coverage ${Math.round(j.coverage * 100)}%. Biggest gap: ${g.line.join(" ")} (${Math.round(g.reach * 100)}% of games).` });
      router.push(`/learn/prep/board?side=${side}&fen=${encodeURIComponent(g.fen)}`);
    } catch {
      setGap({ busy: false, text: "Couldn't check coverage right now." });
    }
  };

  useBoardKeys({
    prev: () => setPos((p) => Math.max(0, p - 1)),
    next: () => setPos((p) => Math.min(history.length - 1, p + 1)),
    first: () => setPos(0),
    last: () => setPos(history.length - 1),
    flip: () => setSide((x) => (x === "white" ? "black" : "white")),
  });

  const line = history
    .slice(1, pos + 1)
    .map((h, i) => uciToSan(history[i].fen, h.uci!))
    .join(" ");

  return (
    <Workspace
      back={{ href: "/learn/repertoire", label: "Repertoire" }}
      title="Prep board"
      meta={
        <>
          Preparing as <span className="font-semibold text-ink">{side === "white" ? "White" : "Black"}</span>
          {line && <span className="block truncate text-caption text-ink-faint">{line}</span>}
        </>
      }
      board={
        <Board
          fen={fen}
          orientation={side}
          lastMove={lastUci ? uciSquares(lastUci) : undefined}
          arrows={mine && yourTurn ? [{ ...arrow(mine.uci), tone: "brass" }] : []}
          interactive
          onMove={play}
          onWheelStep={(d) => setPos((p) => Math.max(0, Math.min(history.length - 1, p + d)))}
          whiteWin={analysis.whiteWin ?? 50}
          label="Prep board"
        />
      }
      underBoard={
        <BoardControls
          fen={fen}
          orientation={side}
          onFlip={() => setSide((x) => (x === "white" ? "black" : "white"))}
          nav={{ first: () => setPos(0), prev: () => setPos(Math.max(0, pos - 1)), next: () => setPos(Math.min(history.length - 1, pos + 1)), last: () => setPos(history.length - 1), canPrev: pos > 0, canNext: pos < history.length - 1 }}
        />
      }
    >
      <div className="flex flex-col">
          {/* Your repertoire in this position */}
          <section aria-live="polite" className="rounded-panel border border-line bg-surface px-5 py-4">
            {yourTurn ? (
              mine ? (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="text-body">
                    Your answer here: <MoveText san={mine.san} className="font-semibold" />
                  </p>
                  <Button variant="quiet" onClick={removeAnswer} icon={<Trash2 aria-hidden className="size-4" />}>
                    Remove
                  </Button>
                </div>
              ) : (
                <p className="text-body">
                  No answer prepared for this position yet. Pick one from the list below with <Plus aria-hidden className="inline size-4" />.
                </p>
              )
            ) : (
              <p className="text-body text-ink-soft">It&apos;s your opponent&apos;s move. Look at what they usually play, then click a move to follow it.</p>
            )}
            <div className="mt-3 flex flex-wrap items-center gap-3 border-t border-line pt-3">
              <Button variant="secondary" onClick={findGap} disabled={gap.busy} icon={<Target aria-hidden className="size-4" />}>
                {gap.busy ? "Checking…" : "Go to my biggest gap"}
              </Button>
              {gap.text && <span className="text-small text-ink-soft">{gap.text}</span>}
            </div>
          </section>

          <div role="tablist" aria-label="Lens" className="mt-6 inline-flex max-w-full flex-wrap rounded-control border border-line bg-surface-sunk p-0.5">
            {(Object.keys(LENS_LABEL) as Lens[]).map((l) => (
              <button
                key={l}
                role="tab"
                type="button"
                aria-selected={lens === l}
                onClick={() => setLens(l)}
                className={`inline-flex h-9 items-center whitespace-nowrap rounded-[5px] px-2.5 text-caption font-semibold transition-colors sm:px-3 sm:text-small ${
                  lens === l ? "border border-line-strong/80 bg-surface text-ink shadow-[var(--shadow-xs)]" : "border border-transparent text-ink-soft hover:text-ink"
                }`}
              >
                {LENS_LABEL[l]}
              </button>
            ))}
          </div>

          <div className="mt-4" role="tabpanel">
            {!current ? (
              <div className="flex flex-col gap-2" aria-busy aria-label="Loading">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="skeleton h-12 w-full" />
                ))}
              </div>
            ) : !current.ok ? (
              <p className="text-small text-ink-soft">
                {current.needsToken ? (
                  <>
                    Statistics for players near your rating need a free Lichess token.{" "}
                    <Link href="/settings" className="font-semibold text-brass-text underline-offset-2 hover:underline">
                      Add one in Settings
                    </Link>
                    , or switch to Masters.
                  </>
                ) : (
                  current.message
                )}
              </p>
            ) : current.rows.length === 0 ? (
              <p className="text-small text-ink-soft">
                {lens === "mine" ? "None of your imported games reached this position." : "No games reached this position."}
              </p>
            ) : (
              <ul className="border-t border-line">
                {current.rows
                  .filter((r) => current.total === 0 || r.games / current.total >= 0.01 || lens === "mine")
                  .slice(0, 8)
                  .map((r) => {
                    const v = verdict(lossByUci.get(r.uci));
                    const lvl = levelRows.find((x) => x.uci === r.uci);
                    const mst = masterRows.find((x) => x.uci === r.uci);
                    const gapNote =
                      lvl && mst && lvl.games >= 30 && mst.games >= 30 && Math.abs(lvl.score - mst.score) >= 10
                        ? lvl.score > mst.score
                          ? "Scores better at your level than among masters"
                          : "Scores worse at your level than among masters"
                        : null;
                    const isAnswer = mine && uciToSan(fen, mine.uci) === r.san;
                    return (
                      <li key={r.uci} className={`border-b border-line ${isAnswer ? "bg-brass-wash" : ""}`}>
                        <div className="flex items-center gap-3 px-2 py-2.5">
                          <button
                            type="button"
                            onClick={() => play(r.uci)}
                            className="w-16 shrink-0 text-left text-body font-semibold hover:text-brass-text"
                            title="Play this move"
                          >
                            <MoveText san={r.san} />
                          </button>
                          <span className="min-w-0 flex-1">
                            <span className="tabular block text-small">
                              {current.total ? Math.round((r.games / current.total) * 100) : 0}% of games
                              <span className="text-ink-soft">, scores {r.score}%</span>
                            </span>
                            <span className={`block text-caption ${v.className}`}>
                              {analysis.lines.length === 0 ? "Engine thinking…" : v.text}
                              {gapNote && <span className="ml-2 font-semibold text-brass-text">{gapNote}</span>}
                            </span>
                          </span>
                          {yourTurn && !isAnswer && (
                            <button
                              type="button"
                              onClick={() => setAnswer(r.uci)}
                              aria-label={`Make ${r.san} my answer here`}
                              title="Make this my answer"
                              className="grid size-9 place-items-center rounded-control text-ink-soft hover:bg-surface-sunk hover:text-ink"
                            >
                              <Plus aria-hidden className="size-4" />
                            </button>
                          )}
                        </div>
                      </li>
                    );
                  })}
              </ul>
            )}
          </div>

      </div>
    </Workspace>
  );
}

function arrow(uci: string) {
  const [from, to] = uciSquares(uci);
  return { from, to };
}


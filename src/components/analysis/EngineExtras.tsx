"use client";

import { MoveText } from "@/components/board/MoveText";
import { RunMove } from "@/components/board/RunMove";
import { Database, ListPlus, Square, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { moveNumberLabel } from "@/lib/chess/analysis";
import { THRESHOLDS, annotateLine } from "@/lib/analysis/annotate";
import { gameEnd, pvToSan, sideToMove } from "@/lib/chess/position";
import { type GameTree, ROOT, addMove, annotate, endOfLine, pathTo } from "@/lib/chess/tree";
import { type EngineChoice, getActiveEngine, getEngine, listEngines, loadEngineSettings } from "@/lib/engine/active";
import { formatScore, type ScoredLine } from "@/lib/engine/uci";
import { useAnalysis } from "@/lib/engine/useAnalysis";

const select = "h-8 rounded-control border border-line-strong bg-paper px-1.5 text-small outline-none focus:border-brass disabled:opacity-50";

/** How long the engine thinks: its usual depth, a set depth, a set time, or until you stop it. */
export type AnalysisMode = "auto" | `d${number}` | `t${number}` | "infinite";

export function modeOptions(mode: AnalysisMode): { depth?: number; movetime?: number } {
  if (mode === "infinite") return { depth: 99, movetime: 0 };
  if (mode.startsWith("d")) return { depth: Number(mode.slice(1)), movetime: 0 };
  if (mode.startsWith("t")) return { depth: 99, movetime: Number(mode.slice(1)) * 1000 };
  return {};
}

export function ModeSelect({ value, onChange, disabled }: { value: AnalysisMode; onChange: (m: AnalysisMode) => void; disabled?: boolean }) {
  return (
    <label className="flex shrink-0 items-center">
      <span className="sr-only">How long the engine thinks</span>
      <select value={value} onChange={(e) => onChange(e.target.value as AnalysisMode)} disabled={disabled} title="How long the engine thinks" className={select}>
        <option value="auto">Usual depth</option>
        <optgroup label="To a depth">
          {[16, 20, 24, 28, 32].map((d) => (
            <option key={d} value={`d${d}`}>
              Depth {d}
            </option>
          ))}
        </optgroup>
        <optgroup label="For a time">
          {[10, 30, 60, 120].map((s) => (
            <option key={s} value={`t${s}`}>
              {s < 60 ? `${s} seconds` : `${s / 60} ${s === 60 ? "minute" : "minutes"}`}
            </option>
          ))}
        </optgroup>
        <option value="infinite">Until I stop it</option>
      </select>
    </label>
  );
}

function useEngineChoices() {
  const [choices, setChoices] = useState<EngineChoice[]>([]);
  const [active, setActive] = useState("browser");
  useEffect(() => {
    let live = true;
    Promise.all([listEngines(), loadEngineSettings()]).then(([c, s]) => {
      if (!live) return;
      setChoices(c);
      setActive(s.active);
    });
    return () => {
      live = false;
    };
  }, []);
  return { choices, active };
}

/** A second engine's view of the same position, beside the main one. */
export function SecondEngine({ fen, ply, mode, onPlay, onAddLine, onClose }: { fen: string; ply: number; mode: AnalysisMode; onPlay: (uci: string) => void; onAddLine: (pv: string[]) => void; onClose: () => void }) {
  const { choices, active } = useEngineChoices();
  const others = choices.filter((c) => c.id !== active);
  const [picked, setPicked] = useState<string | null>(null);
  const id = picked ?? others[0]?.id ?? null;
  const a = useAnalysis(fen, { engineId: id ?? undefined, enabled: !!id, multiPv: 2, ...modeOptions(mode) });
  return (
    <div className="mt-2 border-t border-line pt-2">
      <div className="flex items-center gap-2">
        <label className="min-w-0 flex-1">
          <span className="sr-only">Second engine</span>
          <select value={id ?? ""} onChange={(e) => setPicked(e.target.value)} className={`${select} w-full`} disabled={others.length === 0}>
            {others.length === 0 && <option value="">Add another engine in Settings to compare</option>}
            {others.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <span className="tabular shrink-0 text-caption text-ink-soft">{a.status === "unavailable" ? "Unavailable" : a.depth ? `Depth ${a.depth}` : id ? "Starting…" : ""}</span>
        <button type="button" onClick={onClose} aria-label="Close the second engine" title="Close the second engine" className="grid size-7 place-items-center rounded-control text-ink-soft hover:bg-surface-sunk hover:text-ink">
          <X aria-hidden className="size-4" />
        </button>
      </div>
      {a.status === "unavailable" && a.notice && <p className="mt-1 text-small text-ink-soft">{a.notice}</p>}
      {a.lines.length > 0 && a.fen === fen && (
        <ol className="mt-1" aria-label="Second engine's lines">
          {a.lines.map((line) => (
            <EngineLine key={line.multipv} fen={fen} ply={ply} line={line} onPlay={onPlay} onAddLine={onAddLine} />
          ))}
        </ol>
      )}
    </div>
  );
}

export function EngineLine({ fen, ply, line, onPlay, onAddLine, disabled }: { fen: string; ply: number; line: ScoredLine; onPlay: (uci: string) => void; onAddLine: (pv: string[]) => void; disabled?: boolean }) {
  const sans = pvToSan(fen, line.pv, 10);
  if (sans.length === 0) return null;
  const whiteAhead = line.whiteWin >= 52;
  const blackAhead = line.whiteWin <= 48;
  return (
    <li className="flex min-h-8 items-start gap-1 py-0.5">
      <button type="button" onClick={() => onPlay(line.pv[0])} disabled={disabled} title="Play this move" className="flex min-w-0 flex-1 items-baseline gap-2.5 rounded-control px-1 py-1 text-left transition-colors hover:bg-surface-sunk disabled:pointer-events-none">
        <span
          className="chess-mono inline-block w-14 shrink-0 rounded-[4px] border border-line-strong/60 px-1 py-0.5 text-center text-caption font-semibold leading-tight"
          style={
            whiteAhead
              ? { background: "var(--eval-white)", color: "var(--eval-black)" }
              : blackAhead
                ? { background: "var(--eval-black)", color: "var(--eval-white)" }
                : { background: "var(--surface-sunk)", color: "var(--ink)" }
          }
        >
          {formatScore(line)}
        </span>
        <span className="line-clamp-2 min-w-0 flex-1 text-small leading-snug">
          <Numbered sans={sans} from={ply + 1} boldFirst />
        </span>
      </button>
      <button type="button" onClick={() => onAddLine(line.pv)} disabled={disabled} aria-label={`Add the line starting ${sans[0]} to the notation`} title="Add this line to the notation" className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-control text-ink-soft transition-colors hover:bg-surface-sunk hover:text-ink disabled:opacity-40">
        <ListPlus aria-hidden className="size-4" />
      </button>
    </li>
  );
}

interface TbMove {
  uci: string;
  san: string;
  category: string;
  dtz: number | null;
  dtm: number | null;
}
interface TbResult {
  /** Where the answer came from: the tables on this computer, or the online tablebase. */
  source?: "local" | "online";
  category: string;
  dtz: number | null;
  dtm: number | null;
  moves: TbMove[];
}

const TB_VERDICT: Record<string, string> = {
  win: "wins",
  "cursed-win": "wins, but only after the 50-move rule",
  "maybe-win": "probably wins",
  draw: "draws",
  "blessed-loss": "loses, but can hold the draw by the 50-move rule",
  "maybe-loss": "probably loses",
  loss: "loses",
};
/** A move's category is given for the side to move after it; turn it round for the mover. */
const MOVE_VERDICT: Record<string, { label: string; tone: string }> = {
  loss: { label: "Wins", tone: "text-good" },
  "maybe-loss": { label: "Wins?", tone: "text-good" },
  "blessed-loss": { label: "Wins (50-move)", tone: "text-inaccuracy" },
  draw: { label: "Draws", tone: "text-ink" },
  "cursed-win": { label: "Loses (50-move)", tone: "text-inaccuracy" },
  "maybe-win": { label: "Loses?", tone: "text-blunder" },
  win: { label: "Loses", tone: "text-blunder" },
};

export const tablebaseFits = (fen: string) => fen.split(" ")[0].replace(/[^a-zA-Z]/g, "").length <= 7;

/** The endgame tablebase's exact verdict for positions of seven pieces or fewer: from the tables on this computer when they cover it, online otherwise. Asked only when you click. */
export function Tablebase({ fen, onPlay }: { fen: string; onPlay: (uci: string) => void }) {
  const [r, setR] = useState<{ fen: string; data?: TbResult; error?: string } | null>(null);
  const [busy, setBusy] = useState(false);
  if (!tablebaseFits(fen)) return null;
  const mine = r?.fen === fen ? r : null;
  const mover = sideToMove(fen) === "white" ? "White" : "Black";
  return (
    <div className="mt-2 border-t border-line pt-2">
      {!mine ? (
        <button
          type="button"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              const res = await fetch(`/api/tablebase?fen=${encodeURIComponent(fen)}`);
              const data = await res.json();
              setR(res.ok ? { fen, data } : { fen, error: data.error ?? "The tablebase didn't answer." });
            } catch {
              setR({ fen, error: "Couldn't reach the endgame tablebase." });
            } finally {
              setBusy(false);
            }
          }}
          className="inline-flex h-8 items-center gap-1.5 rounded-control px-2 text-small font-semibold text-brass-text hover:bg-surface-sunk"
        >
          <Database aria-hidden className="size-4" />
          {busy ? "Asking the tablebase…" : "Ask the endgame tablebase"}
        </button>
      ) : mine.error ? (
        <p className="text-small text-ink-soft">{mine.error}</p>
      ) : (
        mine.data && (
          <div>
            <p className="text-small">
              <b title={mine.data.source === "local" ? "From the tablebase files on this computer" : "From the online tablebase"}>Tablebase{mine.data.source === "local" ? " (on this computer)" : mine.data.source === "online" ? " (online)" : ""}:</b> {mover}{" "}
              {TB_VERDICT[mine.data.category] ?? mine.data.category}
              {mine.data.dtm !== null && mine.data.category !== "draw" ? `, mate in ${Math.ceil(Math.abs(mine.data.dtm) / 2)}` : ""}.
            </p>
            <ul className="mt-1 flex flex-wrap gap-1.5">
              {mine.data.moves.slice(0, 12).map((m) => {
                const v = MOVE_VERDICT[m.category] ?? { label: m.category, tone: "text-ink" };
                return (
                  <li key={m.uci}>
                    <button type="button" onClick={() => onPlay(m.uci)} title={m.dtm !== null ? `Mate in ${Math.ceil(Math.abs(m.dtm) / 2)}` : m.dtz !== null ? `${Math.abs(m.dtz)} moves to a capture or pawn move` : undefined} className="inline-flex h-7 items-center gap-1.5 rounded-control border border-line px-2 text-small transition-colors hover:border-ink-soft">
                      <MoveText san={m.san} className="font-semibold" />
                      <span className={`text-caption ${v.tone}`}>{v.label}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        )
      )}
    </div>
  );
}

/** A finished position the engine can't score: give it its result. */
function scoreOver(fen: string): ScoredLine | null {
  const end = gameEnd(fen);
  if (!end) return null;
  const whiteWin = end.kind === "checkmate" ? (end.winner === "white" ? 100 : 0) : 50;
  return { multipv: 1, depth: 0, cp: end.kind === "checkmate" ? null : 0, mate: end.kind === "checkmate" ? 0 : null, whiteWin, pv: [] };
}

/** "Annotate this game": the engine looks at every position of the main line and marks the mistakes, with better lines. */
export function AnnotateDialog({ tree, onDone, onClose, onBusy }: { tree: GameTree; onDone: (t: GameTree, summary: string) => void; onClose: () => void; onBusy: (b: boolean) => void }) {
  const [depth, setDepth] = useState(20);
  const [cap, setCap] = useState(15);
  const [preset, setPreset] = useState<keyof typeof THRESHOLDS>("standard");
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const stop = useRef(false);
  const main = pathTo(tree, endOfLine(tree, ROOT));

  const run = async () => {
    stop.current = false;
    setError(null);
    onBusy(true);
    try {
      const { engine, label } = await getActiveEngine();
      const fens = [tree.nodes[ROOT].fen, ...main.map((id) => tree.nodes[id].fen)];
      const evals: (ScoredLine | null)[] = [];
      setProgress({ done: 0, total: fens.length });
      for (let i = 0; i < fens.length; i++) {
        if (stop.current) break;
        const over = scoreOver(fens[i]);
        if (over) evals.push(over);
        else {
          const r = await engine.analyse(fens[i], { depth, movetime: cap * 1000, multiPv: 1 });
          evals.push(r?.lines[0] ?? null);
        }
        setProgress({ done: i + 1, total: fens.length });
      }
      if (stop.current && evals.length < fens.length) {
        setProgress(null);
        return;
      }
      const r = annotateLine(tree, main, evals, THRESHOLDS[preset]);
      const t = annotate(r.tree, ROOT, { comment: [tree.nodes[ROOT].comment, `Annotated by ${label} at depth ${depth}.`].filter(Boolean).join(" ") });
      const n = r.marked.blunder + r.marked.mistake + r.marked.inaccuracy;
      const count = (k: number, one: string, many: string) => `${k} ${k === 1 ? one : many}`;
      onDone(
        t,
        n === 0
          ? "No mistakes found at this depth."
          : `Marked ${count(r.marked.blunder, "blunder", "blunders")}, ${count(r.marked.mistake, "mistake", "mistakes")} and ${count(r.marked.inaccuracy, "inaccuracy", "inaccuracies")}, with the engine's lines.`,
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      onBusy(false);
    }
  };

  return (
    <div className="max-h-[85vh] overflow-y-auto p-6">
      <h2 className="pr-8 text-h3">Annotate this game</h2>
      <p className="mt-1 text-small text-ink-soft">The engine you chose in Settings looks at all {main.length} moves of the main line. Mistakes get ?!, ? or ?? and the better line goes in as a side line, with its score. Your own marks and lines are kept.</p>
      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        <label className="text-caption text-ink-soft">
          Depth
          <select value={depth} onChange={(e) => setDepth(Number(e.target.value))} className={`${select} mt-0.5 w-full text-ink`} disabled={!!progress}>
            {[14, 16, 18, 20, 22, 24, 26].map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        </label>
        <label className="text-caption text-ink-soft">
          At most, per position
          <select value={cap} onChange={(e) => setCap(Number(e.target.value))} className={`${select} mt-0.5 w-full text-ink`} disabled={!!progress}>
            {[5, 15, 30, 60].map((s) => (
              <option key={s} value={s}>
                {s} seconds
              </option>
            ))}
          </select>
        </label>
        <label className="text-caption text-ink-soft">
          Mark moves that are
          <select value={preset} onChange={(e) => setPreset(e.target.value as keyof typeof THRESHOLDS)} className={`${select} mt-0.5 w-full text-ink`} disabled={!!progress}>
            <option value="strict">Slightly off (strict)</option>
            <option value="standard">Clearly worse (standard)</option>
            <option value="relaxed">Only real mistakes (relaxed)</option>
          </select>
        </label>
      </div>
      {progress && (
        <div className="mt-4">
          <p className="tabular text-small">
            Position {progress.done} of {progress.total}
          </p>
          <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-line" role="progressbar" aria-valuenow={progress.done} aria-valuemax={progress.total}>
            <div className="h-full rounded-full bg-brass" style={{ width: `${(progress.done / progress.total) * 100}%` }} />
          </div>
        </div>
      )}
      {error && <p className="mt-3 text-small text-blunder">{error}</p>}
      <div className="mt-5 flex justify-end gap-2">
        {progress ? (
          <Button variant="quiet" onClick={() => (stop.current = true)} icon={<Square aria-hidden className="size-4" />}>
            Stop
          </Button>
        ) : (
          <Button variant="quiet" onClick={onClose}>
            Cancel
          </Button>
        )}
        <Button variant="primary" onClick={run} disabled={!!progress || main.length === 0}>
          {progress ? "Annotating…" : "Annotate"}
        </Button>
      </div>
    </div>
  );
}

export interface MatchConfig {
  white: string;
  black: string;
  seconds: number;
  maxMoves: number;
}

export function MatchDialog({ onStart, onClose }: { onStart: (c: MatchConfig) => void; onClose: () => void }) {
  const { choices, active } = useEngineChoices();
  const [white, setWhite] = useState<string | null>(null);
  const [black, setBlack] = useState<string | null>(null);
  const [seconds, setSeconds] = useState(2);
  const [maxMoves, setMaxMoves] = useState(40);
  const w = white ?? active;
  const b = black ?? (choices.find((c) => c.id !== active)?.id ?? active);
  const pick = (value: string, set: (v: string) => void, label: string) => (
    <label className="text-caption text-ink-soft">
      {label}
      <select value={value} onChange={(e) => set(e.target.value)} className={`${select} mt-0.5 w-full text-ink`}>
        {choices.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </select>
    </label>
  );
  return (
    <div className="max-h-[85vh] overflow-y-auto p-6">
      <h2 className="pr-8 text-h3">Engine against engine</h2>
      <p className="mt-1 text-small text-ink-soft">Two engines play on from this position, to test an idea. The moves go into the notation as a side line you can keep or delete.</p>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        {pick(w, setWhite, "White")}
        {pick(b, setBlack, "Black")}
        <label className="text-caption text-ink-soft">
          Time per move
          <select value={seconds} onChange={(e) => setSeconds(Number(e.target.value))} className={`${select} mt-0.5 w-full text-ink`}>
            {[1, 2, 5, 10, 30].map((s) => (
              <option key={s} value={s}>
                {s} {s === 1 ? "second" : "seconds"}
              </option>
            ))}
          </select>
        </label>
        <label className="text-caption text-ink-soft">
          Stop after
          <select value={maxMoves} onChange={(e) => setMaxMoves(Number(e.target.value))} className={`${select} mt-0.5 w-full text-ink`}>
            {[10, 20, 40, 80, 200].map((m) => (
              <option key={m} value={m}>
                {m} moves
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="mt-5 flex justify-end gap-2">
        <Button variant="quiet" onClick={onClose}>
          Cancel
        </Button>
        <Button variant="primary" onClick={() => onStart({ white: w, black: b, seconds, maxMoves })} disabled={choices.length === 0}>
          Start
        </Button>
      </div>
    </div>
  );
}

/**
 * Plays an engine match from a node, writing each move into the tree as it
 * comes. `getTree` returns the latest tree (moves you make meanwhile are kept).
 */
export async function playMatch(
  c: MatchConfig,
  fromId: number,
  getTree: () => GameTree,
  apply: (t: GameTree, at: number) => void,
  status: (s: string) => void,
  stopped: () => boolean,
): Promise<string> {
  const engines = { white: await getEngine(c.white), black: await getEngine(c.black) };
  let at = fromId;
  for (let ply = 0; ply < c.maxMoves * 2; ply++) {
    if (stopped()) return "Stopped.";
    const tree = getTree();
    const node = tree.nodes[at];
    if (!node) return "Stopped.";
    const fen = node.fen;
    const end = gameEnd(fen);
    if (end) return end.kind === "checkmate" ? `Checkmate: ${end.winner === "white" ? "White" : "Black"} wins.` : "The game ended in a draw.";
    const side = sideToMove(fen);
    const e = engines[side];
    status(`${side === "white" ? "White" : "Black"} (${e.label}) is thinking…`);
    const r = await e.engine.analyse(fen, { depth: 99, movetime: c.seconds * 1000, multiPv: 1 });
    const uci = r?.lines[0]?.pv[0];
    if (!uci) return stopped() ? "Stopped." : `${e.label} didn't find a move.`;
    const next = addMove(getTree(), at, uci);
    if (!next) return `${e.label} played an illegal move.`;
    let t = next.tree;
    if (ply === 0 && !t.nodes[next.id].pre) t = annotate(t, next.id, { pre: `${engines.white.label} vs ${engines.black.label}, ${c.seconds} s a move` });
    at = next.id;
    apply(t, at);
  }
  return `Stopped after ${c.maxMoves} moves.`;
}

/** Moves with their numbers. `from` is the 0-based index of the first move. */
export function Numbered({ sans, from, boldFirst = false }: { sans: string[]; from: number; boldFirst?: boolean }) {
  return (
    <>
      {sans.map((s, k) => {
        const n = moveNumberLabel(from + k);
        return (
          <RunMove key={k} label={(k === 0 || n.endsWith(".")) && n} san={s} className={boldFirst && k === 0 ? "font-semibold" : undefined} />
        );
      })}
    </>
  );
}

"use client";

import { useEffect, useState } from "react";
import { BackLink } from "@/components/ui/BackLink";
import { Button } from "@/components/ui/Button";
import { PageHeader } from "@/components/ui/PageHeader";
import { Switch } from "@/components/ui/Switch";
import { FIELD_LABEL, Num } from "@/components/ui/Text";
import { START_FEN } from "@/lib/chess/position";
import type { Color } from "@/lib/chess/types";
import { PracticeSession } from "./PracticeSession";

export interface StartOption {
  id: string;
  label: string;
  fen: string;
  side: Color;
  moves: string;
}

const RATINGS = [600, 800, 1000, 1200, 1400, 1600, 1800, 2000, 2200];

export interface Setup {
  start: StartOption;
  side: Color;
  rating: number;
  hints: boolean;
  /** The opening book the opponent plays from, or null for what real opponents play. */
  book: string | null;
  /** engine: Stockfish held to the strength; human: Maia-3 playing like a person of that rating, all game (PLAN-3 phase 29). */
  /** full: the engine's best move every time, for a sparring position you are meant to win ("Win it"). */
  opponent: "engine" | "human" | "full";
  /** The safety gate (PLAN-3 phase 30): stop a move that leaves a piece to be taken for nothing. */
  gate: boolean;
}

/**
 * A game in progress, kept in this tab so that a refresh (or a slip of the hand) doesn't lose it. It is
 * kept per address, so a sparring position's game is only offered back on that position's page.
 */
export interface SavedGame {
  where: string;
  setup: Setup;
  you: Color;
  fens: string[];
  ucis: string[];
  hintsUsed: number;
  takebacks: number;
  hung: number;
  warned: number;
}
const SAVED_KEY = "outpost.practice";
const here = () => window.location.pathname + window.location.search;
function readSaved(): SavedGame | null {
  try {
    const v = JSON.parse(sessionStorage.getItem(SAVED_KEY) ?? "null") as SavedGame | null;
    return v && v.where === here() && Array.isArray(v.fens) && Array.isArray(v.ucis) && v.ucis.length > 0 && v.fens.length === v.ucis.length + 1 ? v : null;
  } catch {
    return null;
  }
}
export function writeSaved(v: Omit<SavedGame, "where"> | null) {
  try {
    if (v) sessionStorage.setItem(SAVED_KEY, JSON.stringify({ ...v, where: here() }));
    else sessionStorage.removeItem(SAVED_KEY);
  } catch {}
}

/** A sparring position being played: where it came from and what counts as success. */
export type Spar = { source: string; goal: "win" | "draw" | "good"; title: string };
/** What a sparring position asks of you, in the words of the Play it out page. */
const SPAR_GOAL = { win: "Win it", draw: "Save it", good: "Get a good game" } as const;

/** The goal and where the position came from: shown above the title before the game and all through it. */
export function SparLine({ spar }: { spar: Spar }) {
  return (
    <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
      <span className="rounded-full bg-brass-wash px-2.5 py-0.5 text-caption font-semibold text-brass-text">{SPAR_GOAL[spar.goal]}</span>
      <span className="min-w-0 text-small text-ink-soft">{spar.title}</span>
    </span>
  );
}

export function PracticeGame({
  starts,
  yourRating,
  initial,
  books = [],
  defaultBook = null,
  spar = null,
  maia = false,
  gate = { enabled: true, frequency: 1 },
}: {
  starts: StartOption[];
  /** From your imported games; null before any import. */
  yourRating: number | null;
  initial: StartOption | null;
  books?: { id: string; name: string }[];
  defaultBook?: string | null;
  /** A sparring position (PLAN-3 phase 28): each finished game is recorded against it. */
  spar?: Spar | null;
  /** Maia-3 is set up, so a human-like opponent can be chosen. */
  maia?: boolean;
  /** The safety gate's setting, and how often it stops a hung piece now (1 = every time). */
  gate?: { enabled: boolean; frequency: number };
}) {
  const defaultRating = yourRating ?? 1000;
  const [setup, setSetup] = useState<Setup | null>(null);
  const [gameNo, setGameNo] = useState(0);
  // A game left unfinished in this tab: offered back, never resumed without asking.
  const [saved, setSaved] = useState<SavedGame | null>(null);
  const [resume, setResume] = useState<SavedGame | null>(null);
  useEffect(() => {
    const t = setTimeout(() => setSaved(readSaved()), 0);
    return () => clearTimeout(t);
  }, []);
  const [draft, setDraft] = useState<Setup>(() => ({
    start: initial ?? starts[0],
    side: initial?.side ?? "white",
    // Win it plays at the engine's full strength here; anything else at your level.
    rating: spar?.goal === "win" ? RATINGS.at(-1)! : RATINGS.reduce((a, b) => (Math.abs(b - defaultRating) < Math.abs(a - defaultRating) ? b : a)),
    hints: true,
    book: defaultBook ?? null,
    // A person at your level is the default when Maia is set up. Win it is played against the engine's best
    // moves: the page that sends you here says "at full strength", and now that is what you get.
    opponent: spar?.goal === "win" ? "full" : maia ? "human" : "engine",
    gate: gate.enabled,
  }));

  if (setup)
    return (
      <PracticeSession
        key={gameNo}
        setup={setup}
        resume={resume}
        yourRating={yourRating}
        spar={spar}
        gateFrequency={gate.frequency}
        onNew={() => {
          setResume(null);
          setSaved(null);
          setSetup(null);
        }}
        onRematch={() => {
          setResume(null);
          setGameNo((n) => n + 1);
        }}
      />
    );

  return (
    <div className="page page-read">
      <PageHeader
        back={<BackLink href={spar ? "/train/sparring" : "/"} label={spar ? "Play it out" : "Today"} />}
        title={spar ? "Play it out" : "Practice game"}
        meta={
          spar
            ? spar.goal === "win"
              ? "You were clearly winning here. Play it out against the engine's best moves until you convert it."
              : spar.goal === "draw"
                ? "This is where the game turned against you. Defend it and see whether you can hold."
                : "Play the position out from here."
            : maia
              ? "Play a human-like opponent at any rating, or the engine held back to one."
              : "The opponent opens the way you choose below, then the engine takes over at the strength you pick."
        }
      />
      {spar && (
        <div className="mt-3">
          <SparLine spar={spar} />
        </div>
      )}
      {saved && (
        <div role="status" className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-panel border border-line-strong bg-surface px-4 py-3">
          <p className="min-w-0 flex-1 text-small">
            You have a game in progress ({Math.ceil(saved.ucis.length / 2)} {Math.ceil(saved.ucis.length / 2) === 1 ? "move" : "moves"}).
          </p>
          <Button
            variant="primary"
            className="h-9"
            onClick={() => {
              setResume(saved);
              setSetup(saved.setup);
            }}
          >
            Carry on
          </Button>
          <Button
            variant="quiet"
            className="h-9"
            onClick={() => {
              writeSaved(null);
              setSaved(null);
            }}
          >
            Discard it
          </Button>
        </div>
      )}
      {!spar && !saved && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            className="h-9"
            onClick={() => {
              setGameNo((n) => n + 1);
              setSetup({ ...draft, opponent: maia ? "human" : draft.opponent });
            }}
          >
            Quick start{maia ? ` (Maia ~${draft.rating})` : ` (~${draft.rating})`}
          </Button>
          <span className="text-caption text-ink-soft">Or adjust side, opening, and strength below.</span>
        </div>
      )}
      <form
        className="mt-4 flex flex-col gap-3.5 rounded-panel border border-line-strong bg-surface p-4"
        onSubmit={(e) => {
          e.preventDefault();
          setGameNo((n) => n + 1);
          setSetup(draft);
        }}
      >
        <div className="grid gap-3.5 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start">
          <div>
            <label htmlFor="pg-start" className={`block ${FIELD_LABEL}`}>
              Start from
            </label>
            <select
              id="pg-start"
              value={draft.start.id}
              onChange={(e) => {
                const s = starts.find((x) => x.id === e.target.value) ?? (initial && initial.id === e.target.value ? initial : starts[0]);
                setDraft({ ...draft, start: s, side: s.id === "start" ? draft.side : s.side });
              }}
              className="mt-1 h-10 w-full rounded-control border border-line-strong bg-paper px-3 text-small outline-none focus:border-brass"
            >
              {initial && !starts.some((s) => s.id === initial.id) && <option value={initial.id}>{initial.label}</option>}
              {starts.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
            {draft.start.moves && <p className="mt-1 text-caption text-ink-soft">{draft.start.moves}</p>}
          </div>

          <fieldset>
            <legend className={FIELD_LABEL}>You play</legend>
            <div className="mt-1 inline-flex rounded-control border border-line bg-surface-sunk p-0.5">
              {(["white", "black"] as const).map((c) => (
                <label
                  key={c}
                  className={`inline-flex h-9 cursor-pointer items-center rounded-[5px] px-3.5 text-small font-semibold transition-colors has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-brass ${draft.side === c ? "border border-line-strong/80 bg-surface text-ink shadow-[var(--shadow-xs)]" : "border border-transparent text-ink-soft hover:text-ink"}`}
                >
                  <input type="radio" name="pg-side" value={c} checked={draft.side === c} onChange={() => setDraft({ ...draft, side: c })} className="sr-only" />
                  {c === "white" ? "White" : "Black"}
                </label>
              ))}
            </div>
          </fieldset>
        </div>

        {(maia || spar) && (
          <fieldset>
            <legend className={FIELD_LABEL}>Opponent</legend>
            <div role="radiogroup" className="mt-1 inline-flex max-w-full flex-wrap rounded-control border border-line bg-surface-sunk p-0.5">
              {(
                [
                  // Full strength is offered for a sparring position, where it is the point; a game from move one keeps the two it had.
                  ...(spar ? ([["full", "The engine at full strength"]] as const) : []),
                  ...(maia ? ([["human", "Plays like a person"]] as const) : []),
                  ["engine", "The engine, held back"],
                ] as const
              ).map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  role="radio"
                  aria-checked={draft.opponent === k}
                  onClick={() => setDraft({ ...draft, opponent: k })}
                  className={`inline-flex h-9 items-center rounded-[5px] px-3 text-small font-semibold transition-colors ${draft.opponent === k ? "border border-line-strong/80 bg-surface text-ink shadow-[var(--shadow-xs)]" : "border border-transparent text-ink-soft hover:text-ink"}`}
                >
                  {label}
                </button>
              ))}
            </div>
            <p className="mt-1 text-caption text-ink-soft">
              {draft.opponent === "full"
                ? "Stockfish playing its best move every time. Full strength on purpose: if you can win this position against it, you can win it against anyone."
                : draft.opponent === "human"
                  ? "Maia-3 picks the moves players of the rating below actually make, mistakes included, from the first move to the last."
                  : "Stockfish, weakened to the rating below. Its mistakes are random rather than human."}
            </p>
          </fieldset>
        )}

        <div className="grid gap-3.5 sm:grid-cols-2">
          {draft.opponent !== "full" && (
            <div>
              <label htmlFor="pg-rating" className={`block ${FIELD_LABEL}`}>
                {draft.opponent === "human" ? "Plays like someone rated" : "Opponent strength"}
              </label>
              <select
                id="pg-rating"
                value={draft.rating}
                onChange={(e) => setDraft({ ...draft, rating: Number(e.target.value) })}
                className="mt-1 h-10 w-full rounded-control border border-line-strong bg-paper px-3 text-small outline-none focus:border-brass"
              >
                {RATINGS.map((r) => (
                  <option key={r} value={r}>
                    About {r}
                  </option>
                ))}
              </select>
              <p className="mt-1 text-caption text-ink-soft">
                {yourRating ? (
                  <>
                    Your recent games are around <Num>{yourRating}</Num>.
                  </>
                ) : (
                  "Import your games and this starts near your own rating."
                )}
              </p>
            </div>
          )}

          {draft.opponent === "engine" && !spar && (
            <div>
              <label htmlFor="pg-openings" className={`block ${FIELD_LABEL}`}>
                Opponent&apos;s opening moves
              </label>
              <select
                id="pg-openings"
                value={draft.book ?? ""}
                onChange={(e) => setDraft({ ...draft, book: e.target.value || null })}
                className="mt-1 h-10 w-full rounded-control border border-line-strong bg-paper px-3 text-small outline-none focus:border-brass"
              >
                <option value="">What my opponents and players at my level play</option>
                {books.map((b) => (
                  <option key={b.id} value={b.id}>
                    From the opening book: {b.name}
                  </option>
                ))}
              </select>
              <p className="mt-1 text-caption text-ink-soft">
                {draft.book
                  ? "Book moves are master theory: good for learning main lines deeply."
                  : "Your opponents' replies first, then players near your rating."}
              </p>
            </div>
          )}
        </div>

        <Switch checked={draft.hints} onChange={(v) => setDraft({ ...draft, hints: v })} label="Allow hints" hint="A hint highlights the piece the engine would move." />
        <Switch
          checked={draft.gate}
          onChange={(v) => {
            setDraft({ ...draft, gate: v });
            void fetch("/api/habits", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "gate", enabled: v }) }).catch(() => {});
          }}
          label="Stop me when I leave a piece hanging"
          hint={`Asks "What can they take?" before a hanging-piece blunder counts. ${gate.frequency >= 1 ? "Active on every blunder." : `Currently active on about ${Math.round(gate.frequency * 100)}% of blunders.`}`}
        />

        {/* Kept in view at the foot of the window however long the choices above are (above the tab bar on a phone). */}
        <div className="sticky bottom-[calc(4rem+env(safe-area-inset-bottom))] z-10 -mx-4 -mb-4 rounded-b-panel border-t border-line bg-surface px-4 py-3 lg:bottom-0">
          <Button type="submit" variant="primary" size="lg">
            Start the game
          </Button>
        </div>
      </form>
    </div>
  );
}

export const STANDARD_START: StartOption = { id: "start", label: "The starting position", fen: START_FEN, side: "white", moves: "" };

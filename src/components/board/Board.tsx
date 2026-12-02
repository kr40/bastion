"use client";

import { Chessground } from "chessground";
import type { Api } from "chessground/api";
import type { Config } from "chessground/config";
import type { DrawShape } from "chessground/draw";
import type { Key } from "chessground/types";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { isCheck, isPromotion, legalDests, sanToUci, sideToMove } from "@/lib/chess/position";
import type { Shape } from "@/lib/chess/tree";
import { kindBadgeSvg } from "@/lib/chess/move-kinds";
import type { BoardArrow, Color, MoveKind, SquareMark } from "@/lib/chess/types";
import { useChoice, usePref } from "@/lib/prefs";
import { classifyMoveSound, playMoveSound } from "@/lib/sound";
import { EvalBar } from "./EvalBar";
import { MiniBoard } from "./MiniBoard";
import { PromotionPicker } from "./PromotionPicker";

const FILES = ["a", "b", "c", "d", "e", "f", "g", "h"];
const RANKS = ["1", "2", "3", "4", "5", "6", "7", "8"];

// Brushes for app arrows (brass/good/bad/muted) and for arrows the player
// draws with right-click (green/red/blue/yellow via modifier keys).
const BRUSHES = {
  green: { key: "g", color: "#2f7350", opacity: 0.9, lineWidth: 11 },
  red: { key: "r", color: "#a23a4e", opacity: 0.9, lineWidth: 11 },
  blue: { key: "b", color: "#2d5f86", opacity: 0.85, lineWidth: 11 },
  yellow: { key: "y", color: "#c8921f", opacity: 0.92, lineWidth: 11 },
  brass: { key: "brass", color: "#c8921f", opacity: 0.94, lineWidth: 11 },
  good: { key: "good", color: "#2f7350", opacity: 0.9, lineWidth: 11 },
  bad: { key: "bad", color: "#a23a4e", opacity: 0.88, lineWidth: 11 },
  muted: { key: "muted", color: "#4d6b5b", opacity: 0.52, lineWidth: 9 },
};

export interface BoardProps {
  fen: string;
  orientation?: Color;
  lastMove?: [string, string];
  arrows?: BoardArrow[];
  marks?: SquareMark[];
  /** When true, the side to move can play legal moves. */
  interactive?: boolean;
  /** Called with a UCI move, including the promotion letter when there is one. */
  onMove?: (uci: string) => void;
  /** White's win probability (0-100). Shows the evaluation bar when set. */
  whiteWin?: number;
  /**
   * The bar keeps its place: with no number for a moment (the engine has not answered yet for a new
   * position) it holds the last one, instead of leaving and letting the board grow and shrink at every step.
   */
  keepBar?: boolean;
  /** The engine's own score for the bar's number ("+2.4", "M3"); left out, the number is worked out from `whiteWin`. */
  barText?: string | null;
  /** How the game ended, drawn over the board at its last position: "1-0" and "Carlsen won". */
  result?: { score: string; words: string } | null;
  /** Accessible description of the position. */
  label?: string;
  /** Change this to snap the board back to `fen` (e.g. after a wrong try). */
  resetToken?: number;
  /** Called with a square name when a square is clicked (for "pick a piece" questions). */
  onSquareClick?: (square: string) => void;
  /** Play move sounds when the position changes (respects the mute setting). */
  sound?: boolean;
  className?: string;
  /** The side you play, in a game: lets you queue a move (premove) while the opponent thinks. */
  player?: Color;
  /** A move's sign in the corner of a square: the kind of the move that landed there. */
  badges?: { square: string; kind: MoveKind }[];
  /** Step through moves with the mouse wheel over the board. */
  onWheelStep?: (direction: -1 | 1) => void;
  /** Drawings kept by the screen (saved with the game) instead of by the board: shown as given, changes reported. */
  shapes?: Shape[];
  onShapesChange?: (shapes: Shape[]) => void;
}

const toCg = (list: Shape[]): DrawShape[] => list.map((x) => ({ orig: x.from as Key, dest: x.to !== x.from ? (x.to as Key) : undefined, brush: x.color }));
const fromCg = (list: DrawShape[]): Shape[] =>
  list.filter((x) => ["green", "red", "blue", "yellow"].includes(x.brush ?? "")).map((x) => ({ from: x.orig, to: x.dest ?? x.orig, color: x.brush as Shape["color"] }));

const ANIMATION = { normal: 180, fast: 90, slow: 320, off: 0 };

/**
 * The roll-up tournament board: a chessground board in a printed frame with
 * coordinates outside the squares and an optional evaluation bar. Handles
 * promotion choice, move sounds and right-click arrows itself, so every
 * screen that shows a board gets them.
 */
export const Board = memo(function Board({
  fen,
  orientation = "white",
  lastMove,
  arrows,
  marks,
  interactive = false,
  onMove,
  whiteWin,
  keepBar = false,
  barText,
  result,
  label,
  resetToken = 0,
  sound = true,
  className = "",
  onSquareClick,
  player,
  badges,
  onWheelStep,
  shapes,
  onShapesChange,
}: BoardProps) {
  const host = useRef<HTMLDivElement>(null);
  const api = useRef<Api | null>(null);
  // The last number the bar was given, for `keepBar` (kept as the props change, the way React asks for it).
  const [heldWin, setHeldWin] = useState<number | undefined>(whiteWin);
  if (whiteWin !== undefined && whiteWin !== heldWin) setHeldWin(whiteWin);
  const barWin = whiteWin ?? (keepBar ? (heldWin ?? 50) : undefined);
  const onMoveRef = useRef(onMove);
  const onSquareRef = useRef(onSquareClick);
  const fenRef = useRef(fen);
  const [cgReady, setCgReady] = useState(false);
  const lastReset = useRef(resetToken);
  const prevFen = useRef<string | null>(null);
  const [promotion, setPromotion] = useState<{ orig: string; dest: string; color: Color } | null>(null);
  const [cancelToken, setCancelToken] = useState(0);
  const [legalDots] = usePref("legalDots");
  const [highlights] = usePref("highlights");
  const [autoQueen] = usePref("autoQueen");
  const [premoves] = usePref("premoves");
  const [coordinates] = useChoice("coordinates");
  const [animation] = useChoice("animation");
  const autoQueenRef = useRef(autoQueen);
  // Arrows and circles you draw, kept per position so they're still there when you step back to it.
  const drawings = useRef(new Map<string, DrawShape[]>());
  const shownFen = useRef(fen);
  const applying = useRef(false);
  const shapesRef = useRef<{ list?: Shape[]; onChange?: (s: Shape[]) => void }>({});
  useEffect(() => {
    shapesRef.current = { list: shapes, onChange: onShapesChange };
  }, [shapes, onShapesChange]);

  useEffect(() => {
    onMoveRef.current = onMove;
    onSquareRef.current = onSquareClick;
    fenRef.current = fen;
    autoQueenRef.current = autoQueen;
  }, [onMove, onSquareClick, fen, autoQueen]);

  const clickable = !!onSquareClick;
  const validSq = (s: string) => /^[a-h][1-8]$/.test(s);
  const config = useMemo<Config>(() => {
    const turn = sideToMove(fen);
    const shapes: DrawShape[] = (arrows ?? [])
      .filter((a) => validSq(a.from) && validSq(a.to))
      .map((a) => ({
        orig: a.from as Key,
        dest: a.to as Key,
        brush: a.tone ?? "brass",
      }));
    for (const b of badges ?? []) if (validSq(b.square)) shapes.push({ orig: b.square as Key, customSvg: { html: kindBadgeSvg(b.kind) } });
    const custom = new Map<Key, string>();
    for (const m of marks ?? []) if (validSq(m.square)) custom.set(m.square as Key, `mark-${m.tone}`);
    // While the opponent is to move in a game, you can line up your reply.
    const canPremove = !interactive && !!player && premoves && turn !== player;
    const reduced = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const coarse = typeof window !== "undefined" && window.matchMedia?.("(pointer: coarse)").matches;
    return {
      fen,
      orientation,
      turnColor: turn,
      lastMove: lastMove as Key[] | undefined,
      check: highlights && isCheck(fen) ? turn : false,
      coordinates: coordinates === "inside",
      // Never viewOnly: chessground only binds input when a board is created
      // interactive, so a board that becomes playable later (try-again) would
      // ignore clicks. Interactivity is controlled through movable/draggable.
      viewOnly: false,
      blockTouchScroll: true,
      highlight: { lastMove: highlights, check: highlights, custom },
      // Chessground animates in JavaScript, so honour reduced motion here as well as in CSS.
      animation: { enabled: !reduced && animation !== "off", duration: ANIMATION[animation] },
      movable: {
        free: false,
        color: interactive ? turn : canPremove ? player : undefined,
        dests: interactive ? (legalDests(fen) as Map<Key, Key[]>) : new Map(),
        showDests: legalDots,
      },
      premovable: { enabled: canPremove || (interactive && !!player && premoves), showDests: legalDots },
      draggable: { enabled: interactive || canPremove, showGhost: true, distance: coarse ? 6 : 3 },
      selectable: { enabled: interactive || clickable || canPremove },
      drawable: {
        enabled: true,
        visible: true,
        autoShapes: shapes,
        brushes: BRUSHES,
        onChange: (s) => {
          if (applying.current) return;
          const controlled = shapesRef.current.onChange;
          if (controlled) controlled(fromCg(s));
          else drawings.current.set(fenRef.current, s);
        },
      },
    };
    // resetToken and cancelToken are deliberate dependencies: a new value re-applies the same FEN.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fen, orientation, lastMove, arrows, marks, badges, interactive, resetToken, cancelToken, clickable, player, premoves, legalDots, highlights, coordinates, animation]);

  const handleMove = useCallback((orig: string, dest: string) => {
    const current = fenRef.current;
    const promo = isPromotion(current, orig, dest);
    if (promo && autoQueenRef.current) {
      onMoveRef.current?.(`${orig}${dest}q`);
      return;
    }
    if (promo) {
      setPromotion({ orig, dest, color: sideToMove(current) });
      return;
    }
    onMoveRef.current?.(`${orig}${dest}`);
  }, []);

  const autoShapesRef = useRef<DrawShape[]>([]);
  useEffect(() => {
    autoShapesRef.current = config.drawable?.autoShapes ?? [];
  }, [config]);

  // Create once; reconfigure on change.
  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const hasSize = () => el.clientWidth > 0 && el.clientHeight > 0;
    const reapplyShapes = (cg: Api) => {
      cg.setAutoShapes(autoShapesRef.current);
      applying.current = true;
      cg.setShapes(shapesRef.current.onChange ? toCg(shapesRef.current.list ?? []) : (drawings.current.get(shownFen.current) ?? []));
      applying.current = false;
    };
    // Avoid passing SVG shapes when the container is 0×0 (e.g. hidden drawer), or Chessground computes 0/0 = NaN on <line> x1/y1/x2/y2.
    let wasSized = hasSize();
    const cg = Chessground(el, {
      ...config,
      drawable: { ...config.drawable, autoShapes: wasSized ? (config.drawable?.autoShapes ?? []) : [] },
      movable: { ...config.movable, events: { after: (orig, dest) => handleMove(orig, dest) } },
      events: { select: (key) => onSquareRef.current?.(key) },
    });
    api.current = cg;
    setCgReady(true);

    // Chessground already attaches its own ResizeObserver to update bounds and piece positions on CSS resizes.
    // Calling cg.redrawAll() on every resize tears down the DOM and leaks another ResizeObserver each time.
    // Only force a full redraw when transitioning from 0×0 to visible, or when devicePixelRatio changes
    // (moving the window between a 100% desktop monitor and a 125%/150% laptop screen, or changing browser zoom).
    let frame = 0;
    const scheduleFullRedraw = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (!hasSize()) return;
        cg.redrawAll();
        reapplyShapes(cg);
      });
    };

    const ro = new ResizeObserver(() => {
      const nowSized = hasSize();
      if (!wasSized && nowSized) {
        wasSized = true;
        scheduleFullRedraw();
      } else if (!nowSized) {
        wasSized = false;
      }
    });
    ro.observe(el);

    let dprMedia: MediaQueryList | null = null;
    const watchDpr = () => {
      dprMedia?.removeEventListener("change", onDprChange);
      dprMedia = window.matchMedia?.(`(resolution: ${window.devicePixelRatio}dppx)`) ?? null;
      dprMedia?.addEventListener("change", onDprChange, { once: true });
    };
    const onDprChange = () => {
      watchDpr();
      scheduleFullRedraw();
    };
    watchDpr();

    return () => {
      cancelAnimationFrame(frame);
      ro.disconnect();
      dprMedia?.removeEventListener("change", onDprChange);
      cg.destroy();
      api.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const cg = api.current;
    const el = host.current;
    if (!cg || !el) return;
    const sized = el.clientWidth > 0 && el.clientHeight > 0;
    cg.set({
      ...config,
      drawable: { ...config.drawable, autoShapes: sized ? (config.drawable?.autoShapes ?? []) : [] },
      movable: { ...config.movable },
    });
    // A snap back (a wrong try, "try again"): drop any move still in hand and draw every piece afresh,
    // since a capture that was still being animated could leave a piece missing.
    if (lastReset.current !== resetToken) {
      lastReset.current = resetToken;
      cg.cancelMove();
      if (sized) cg.redrawAll();
    }
    if (sized) {
      // Chessground clears drawn arrows whenever it's given a position: put back what was drawn on this one.
      shownFen.current = fen;
      applying.current = true;
      cg.setShapes(shapesRef.current.onChange ? toCg(shapes ?? []) : (drawings.current.get(fen) ?? []));
      applying.current = false;
    } else {
      shownFen.current = fen;
    }
    // Your turn again: play the move you queued, if it's legal now.
    if (interactive && player) cg.playPremove();
  }, [config, fen, interactive, player, shapes, resetToken]);

  // Mouse wheel over the board steps through the moves.
  const wheelRef = useRef(onWheelStep);
  useEffect(() => {
    wheelRef.current = onWheelStep;
  }, [onWheelStep]);
  const frame = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = frame.current;
    if (!el) return;
    let last = 0;
    const onWheel = (e: WheelEvent) => {
      if (!wheelRef.current) return;
      e.preventDefault();
      const now = performance.now();
      if (now - last < 70 || Math.abs(e.deltaY) < 4) return;
      last = now;
      wheelRef.current(e.deltaY > 0 ? 1 : -1);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  // Sound when the position moves on (not on first render).
  useEffect(() => {
    const before = prevFen.current;
    prevFen.current = fen;
    if (!sound || before === null || before === fen || !lastMove) return;
    playMoveSound(classifyMoveSound(before, fen, lastMove, isCheck(fen)));
  }, [fen, lastMove, sound]);

  const files = orientation === "white" ? FILES : [...FILES].reverse();
  const ranks = orientation === "white" ? [...RANKS].reverse() : RANKS;

  return (
    <div
      ref={frame}
      className={`board-frame flex w-full flex-col sm:flex-row sm:gap-[2.2%] ${
        coordinates === "outside"
          ? "rounded-none p-1 pb-0.5 sm:rounded-[6px] sm:p-[2.6%] sm:pb-[1.4%]"
          : "rounded-none p-0 sm:rounded-[6px] sm:p-[2.4%]"
      } ${className}`}
      data-coords={coordinates}
    >
      {barWin !== undefined && (
        <>
          {/* Mobile (< sm): sleek 6px horizontal M3 advantage bar along the top edge so the board gets 100% width. */}
          <EvalBar whiteWin={barWin} orientation={orientation} text={whiteWin !== undefined ? barText : null} horizontal className="sm:hidden" />
          {/* Desktop / tablet (sm+): classic vertical evaluation bar beside the board. */}
          <EvalBar whiteWin={barWin} orientation={orientation} text={whiteWin !== undefined ? barText : null} alignOutsideCoords={coordinates === "outside"} className="hidden sm:block" />
        </>
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex">
          <div
            aria-hidden
            className={`board-coord flex-col justify-around pr-[1.2%] text-right text-[9.5px] sm:pr-[1.6%] sm:text-[clamp(10px,2.3cqw,15px)] ${coordinates === "outside" ? "flex w-[3.4%] sm:w-[4.2%]" : "hidden"}`}
          >
            {ranks.map((r) => (
              <span key={r}>{r}</span>
            ))}
          </div>
          <div className="relative aspect-square min-w-0 flex-1" role="img" aria-label={label ?? "Chess board"}>
            {/* The position as a plain picture, there from the first paint; unmounted once Chessground takes over to avoid 64-node re-renders on every move. */}
            {!cgReady && (
              <span aria-hidden className="absolute inset-0 grid">
                <MiniBoard fen={fen} flipped={orientation === "black"} className="size-full rounded-none" />
              </span>
            )}
            {/* Inline position: chessground's unlayered .cg-wrap rule would override a utility class. */}
            <div ref={host} style={{ position: "absolute", inset: 0 }} />
            {result && (
              // Over the pieces and see-through: the position stays readable, and the board still takes clicks.
              <div className="pointer-events-none absolute inset-0 z-10 grid place-items-center bg-[color-mix(in_srgb,var(--paper)_38%,transparent)]" role="status">
                <div className="max-w-[80%] rounded-panel border border-line bg-[color-mix(in_srgb,var(--paper)_86%,transparent)] px-[7%] py-[4.5%] text-center shadow-[var(--shadow-popover)]">
                  <p className="tabular font-display text-[clamp(1.5rem,9cqw,3.25rem)] leading-none text-ink">{result.score}</p>
                  <p className="mt-[0.4em] text-[clamp(0.8125rem,3.2cqw,1.125rem)] font-semibold leading-tight text-ink">{result.words}</p>
                </div>
              </div>
            )}
            {promotion && (
              <PromotionPicker
                dest={promotion.dest}
                color={promotion.color}
                orientation={orientation}
                onPick={(letter) => {
                  const { orig, dest } = promotion;
                  setPromotion(null);
                  onMoveRef.current?.(`${orig}${dest}${letter}`);
                }}
                onCancel={() => {
                  setPromotion(null);
                  setCancelToken((t) => t + 1);
                }}
              />
            )}
          </div>
        </div>
        <div aria-hidden className={`board-coord pl-[4.2%] pt-[1.2%] text-[clamp(10px,2.3cqw,15px)] ${coordinates === "outside" ? "flex" : "hidden"}`}>
          {files.map((f) => (
            <span key={f} className="flex-1 text-center">
              {f}
            </span>
          ))}
        </div>
        {interactive && <TypedMove fen={fen} onMove={(uci) => onMoveRef.current?.(uci)} />}
      </div>
    </div>
  );
});

/**
 * Keyboard and screen-reader way to move: type "Nf3" or "e4" and press Enter.
 * Hidden until it receives focus, so it doesn't change the look of the board.
 */
function TypedMove({ fen, onMove }: { fen: string; onMove: (uci: string) => void }) {
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  return (
    <form
      className="sr-only focus-within:not-sr-only focus-within:mt-2 focus-within:flex focus-within:items-center focus-within:gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        const uci = sanToUci(fen, text.trim());
        if (!uci) {
          setError(`"${text.trim()}" isn't a legal move here.`);
          return;
        }
        setError(null);
        setText("");
        onMove(uci);
      }}
    >
      <label htmlFor="typed-move" className="shrink-0 text-caption text-[var(--frame-text)]">
        Type a move
      </label>
      <input
        id="typed-move"
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setError(null);
        }}
        autoComplete="off"
        spellCheck={false}
        placeholder="e.g. Nf3"
        aria-invalid={error ? true : undefined}
        className="h-8 w-28 rounded-[4px] border border-[var(--frame-text)] bg-transparent px-2 text-small text-[var(--frame-text)] outline-none"
      />
      <span aria-live="assertive" className="text-caption text-[var(--frame-text)]">
        {error}
      </span>
    </form>
  );
}

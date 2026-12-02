"use client";

import { ArrowUpToLine, BookmarkPlus, ChevronDown, ChevronUp, ExternalLink, Check, ClipboardCopy, Columns2, Crosshair, Download, FolderOpen, LayoutGrid, ListChecks, Lock, LockOpen, Monitor, Power, Printer, RotateCcw, Square, Star, Swords, Trash2, WandSparkles, WifiOff } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Board } from "@/components/board/Board";
import { BoardControls, IconButton } from "@/components/board/BoardControls";
import { PlayerBar } from "@/components/board/PlayerBar";
import { GameBar, useGameFaces } from "@/components/analysis/game/GameBar";
import { type GameOnBoard, type StoredGameInfo, clockAt, gameFromHeaders, gameFromStored, movesIntoGame, pawnsFromWin } from "@/components/analysis/game/onBoard";
import { ReviewMoves } from "@/components/review/ReviewMoves";
import { type ReviewSummary, SummaryTab } from "@/components/analysis/game/SummaryTab";
import { FocusBox, type FocusMove } from "@/components/analysis/game/FocusBox";
import { CoachExplain } from "@/components/coach/CoachExplain";
import { CoachGamePass } from "@/components/coach/CoachGamePass";
import { DebriefCard } from "@/components/review/DebriefCard";
import { LeftBookNote } from "@/components/review/LeftBookNote";
import { EvalGraph } from "@/components/review/EvalGraph";
import { MobileMoveRibbon } from "@/components/review/MobileMoveRibbon";
import type { LeftBook } from "@/server/repertoire";
import { clockText, tookText } from "@/lib/games/clock";
import { GameFacts } from "@/components/game/GameFacts";
import { type GameFact, gameFacts } from "@/lib/games/facts";
import { resultCode, resultOverlay } from "@/lib/games/result";
import { type Back, backFrom } from "@/lib/games/back";
import { LoadPanel, SaveToDatabase, SetupPanel } from "@/components/analysis/BoardDialogs";
import { TreeLine } from "@/components/analysis/MoveTree";
import { SaveSparring } from "@/components/train/SaveSparring";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { ExplorerPanel, type ExplorerResp, useJson } from "@/components/analysis/ExplorerPanel";
import { OpeningName } from "@/components/openings/OpeningName";
import { ReferencePanel } from "@/components/analysis/ReferencePanel";
import { DeeperDialog } from "@/components/prep/DeeperDialog";
import { openSecondScreen, sendToSecondScreen } from "@/lib/second-screen";
import { type AnalysisMode, AnnotateDialog, EngineLine, MatchDialog, ModeSelect, SecondEngine, Tablebase, modeOptions, playMatch } from "@/components/analysis/EngineExtras";
import { GameGraph, ThreatLine, useThreat } from "@/components/analysis/BoardTools";
import { Workspace } from "@/components/workspace/Workspace";
import { useBoardKeys } from "@/components/workspace/useBoardKeys";
import { describeEval, moveNumberLabel } from "@/lib/chess/analysis";
import { hungAfter } from "@/lib/chess/gate";
import { START_FEN, gameEnd, playUci, pvToSan, sideToMove, uciSquares, uciToSan, validateFen } from "@/lib/chess/position";
import { type GameTree, NAGS, ROOT, addLine, addMove, annotate, endOfLine, mergeTrees, newTree, pathTo, promote, removeFrom, treeFromPgn, treeToPgn } from "@/lib/chess/tree";
import { SLIP } from "@/lib/chess/move-kinds";
import type { BoardArrow, Color, MoveKind, SquareMark } from "@/lib/chess/types";
import { formatScore } from "@/lib/engine/uci";
import { useAnalysis } from "@/lib/engine/useAnalysis";
import { useExperience, usePref } from "@/lib/prefs";
import { useCoachScreen } from "@/lib/coach/screen";

export interface StoredGame extends StoredGameInfo {
  id: string;
  startFen: string;
  openingName: string | null;
  playedAt: string | null;
  kinds?: (MoveKind | null)[] | null;
  /** White's winning chances after each move, when the game has its review. */
  whiteWin?: number[] | null;
  /** The facts under the title, as the app's server words them for this game. */
  facts?: GameFact[] | null;
  analysisStatus?: string;
  /** The game as a whole, when it has its review. */
  review?: ReviewSummary | null;
  /** Where the game can be seen on the site it was played on. */
  sourceUrl?: string | null;
  /** In a game of your own: where it left your repertoire, and the debrief owed on a loss. */
  leftBook?: LeftBook | null;
  debrief?: { ply: number } | null;
}

/** The moves of a tree's main line. */
const mainLine = (t: GameTree) => pathTo(t, endOfLine(t, ROOT)).map((id) => t.nodes[id].uci);

/** Your saved analysis of a game, if there is one. */
async function loadSaved(key: string | null): Promise<GameTree | null> {
  if (!key) return null;
  const r = await fetch(`/api/analyses?key=${encodeURIComponent(key)}`)
    .then((x) => (x.ok ? x.json() : null))
    .catch(() => null);
  return (r?.tree as GameTree) ?? null;
}


/**
 * The analysis workspace: a board, the engine's lines for the position on it,
 * the game as a tree with side lines and notes, and what has been played from
 * here by masters, by players at your level, and in your own games.
 */
function buildOwnGameState(g: StoredGame, ownPly: number) {
  const headers: Record<string, string> = { White: g.white, Black: g.black, Result: g.result };
  if (g.playedAt) headers.Date = g.playedAt.slice(0, 10).replace(/-/g, ".");
  const built = addLine(newTree(g.startFen, headers), ROOT, g.moves);
  const path = pathTo(built.tree, endOfLine(built.tree, ROOT));
  const at = ownPly >= 0 && path[ownPly] !== undefined ? path[ownPly] : ROOT;
  const pending = g.analysisStatus === "pending" || g.analysisStatus === "running";
  return {
    tree: built.tree,
    at,
    title: { title: `${g.white} vs ${g.black}`, detail: [g.openingName, g.result].filter(Boolean).join(", ") },
    game: { ...gameFromStored(g), facts: g.facts },
    review: g.review ?? null,
    mine: { id: g.id, leftBook: g.leftBook ?? null, debrief: g.debrief ?? null, sourceUrl: g.sourceUrl ?? null },
    orientation: (g.playerColor ?? "white") as Color,
    storedKinds: g.kinds ? { ucis: g.moves, kinds: g.kinds, wins: g.whiteWin } : null,
    pending,
  };
}

export function AnalysisBoard({
  gameId,
  initialGame = null,
  startPly = null,
  back: backTo,
}: {
  /** A stored game to open (the game's own page gives it; the analysis page reads ?g= from its address). */
  gameId?: string;
  /** Server-rendered game payload from GamePage so /games/[id] paints immediately without a client waterfall. */
  initialGame?: StoredGame | null;
  /** The move of that game to open at, counted from 0. */
  startPly?: number | null;
  /** Where "back" goes; otherwise the address may say (?from=). */
  back?: Back;
} = {}) {
  const params = useSearchParams();
  const ownId = gameId ?? params.get("g");
  const ownPly = startPly ?? Number(params.get("ply") ?? -1);
  const router = useRouter();
  const [ssrOwn] = useState(() => (initialGame && (!ownId || initialGame.id === ownId) ? buildOwnGameState(initialGame, ownPly) : null));
  // ?fen= a position; ?start=&moves= a game given as moves (from a practice game or a lesson), opened at &ply= when given.
  const [initial] = useState(() => {
    if (ssrOwn) return { tree: ssrOwn.tree, at: ssrOwn.at };
    const fen = params.get("start") ?? params.get("fen");
    const valid = fen ? validateFen(fen) : null;
    const base = newTree(valid && "fen" in valid ? valid.fen : START_FEN);
    const moves = (params.get("moves") ?? "").split(",").filter((m) => /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(m));
    if (!moves.length) return { tree: base, at: ROOT };
    const built = addLine(base, ROOT, moves);
    // &ply= counts moves played: 0 is the starting position.
    const want = ownId || params.get("ref") ? Number.NaN : Number(params.get("ply") ?? Number.NaN);
    const line = pathTo(built.tree, built.id);
    const at = Number.isInteger(want) && want >= 0 && want < line.length ? (want === 0 ? ROOT : line[want - 1]) : built.id;
    return { tree: built.tree, at };
  });
  const [tree, setTree] = useState<GameTree>(initial.tree);
  const [at, setAt] = useState(initial.at);
  const [settingUp, setSettingUp] = useState(params.get("setup") === "1");
  const [more, setMore] = useState(false);
  const [saveOpen, setSaveOpen] = useState(false);
  /** "Start a lesson here": which side the lines are being built for, while that dialog is open. */
  const [lessonSide, setLessonSide] = useState<"white" | "black" | null>(null);
  // Where edits are saved: one of your databases' games (?u=), your analysis of a game (?g=, ?ref=), or nowhere yet.
  const [userGameId, setUserGameId] = useState<number | null>(() => Number(params.get("u")) || null);
  const analysisKey = ownId ? `g:${ownId}` : params.get("ref") && /^\d+-\d+$/.test(params.get("ref")!) ? `ref:${params.get("ref")}` : null;
  const [saved, setSaved] = useState<{ state: "idle" | "saving" | "saved" | "error"; restored?: boolean }>({ state: "idle" });
  const baseline = useRef<GameTree | null>(ssrOwn?.tree ?? null);
  // Unsaved work from last time, offered when the board opens empty; and whether this session's has been kept.
  const [draft, setDraft] = useState<GameTree | null>(null);
  const [draftKept, setDraftKept] = useState(false);
  const [orientation, setOrientation] = useState<Color>(ssrOwn?.orientation ?? "white");
  const [engineOn, setEngineOn] = usePref("engine");
  const { isAdvanced } = useExperience();
  const [engineExpanded, setEngineExpanded] = useState(!ownId && !initialGame);
  const [multiPv, setMultiPv] = useState(3);
  const [mode, setMode] = useState<AnalysisMode>("auto");
  // Keep analysing one position while you look around the game.
  const [lockedId, setLockedId] = useState<number | null>(null);
  const [compare, setCompare] = useState(false);
  const [threatOn, setThreatOn] = useState(false);
  // A whole game opened from a link gets its evaluation graph without being asked.
  const loadedGame = !!(params.get("game") || ownId || params.get("ref") || params.get("u") || params.get("b"));
  // The engine is busy annotating or playing a match: the live analysis pauses.
  const [busy, setBusy] = useState(false);
  const [annotating, setAnnotating] = useState(false);
  const [matchOpen, setMatchOpen] = useState(false);
  const [match, setMatch] = useState<{ running: boolean; text: string } | null>(null);
  const matchStop = useRef(false);
  const [detached, setDetached] = useState(false);
  useEffect(() => () => {
    matchStop.current = true;
  }, []);
  // Send the position to the second screen (another window, or a phone) as you step.
  const [share, setShare] = useState(false);
  const treeRef = useRef<GameTree | null>(null);
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);
  const [title, setTitle] = useState<{ title: string; detail: string } | null>(ssrOwn?.title ?? null);
  // The game on the board, when what was opened is a game: its players, clocks and result (PLAN-8, step 2).
  const [game, setGame] = useState<(GameOnBoard & { facts?: GameFact[] | null }) | null>(ssrOwn?.game ?? null);
  const [loadError, setLoadError] = useState<string | null>(null);
  // The sign of each move of the game on the board: from its review when it has one, otherwise from the quick look.
  const [storedKinds, setStoredKinds] = useState<{ ucis: string[]; kinds: (MoveKind | null)[]; wins?: number[] | null } | null>(ssrOwn?.storedKinds ?? null);
  const [lookKinds, setLookKinds] = useState<{ key: string; kinds: MoveKind[]; wins: number[] } | null>(null);
  // The game's review as a whole, once it has one; and "Review this game": the stored copy being reviewed, and how that stands.
  const [review, setReview] = useState<ReviewSummary | null>(ssrOwn?.review ?? null);
  const [reviewOf, setReviewOf] = useState<string | null>(ssrOwn?.pending && ownId ? ownId : null);
  const [reviewState, setReviewState] = useState<string>(ssrOwn?.pending ? "busy" : "none");
  // The lesson (PLAN-8, step 5). "Find the better move": which move of the game, and how the try stands. The moves whose
  // better move may be shown (found by trying, or asked for). And a count that puts a wrongly played piece back.
  const [retry, setRetry] = useState<{ ply: number; status: "waiting" | "wrong" | "right" } | null>(null);
  const [shownBest, setShownBest] = useState<Set<number>>(new Set());
  const [snap, setSnap] = useState(0);
  // One of the engine's lines, shown at a move of the game ("What it allowed", "Better line", or the better move once
  // found): which, at which move, and the moves of the notation it runs through.
  const [lesson, setLesson] = useState<{ kind: "allowed" | "better"; ply: number; ids: number[]; found?: boolean } | null>(null);
  // Non-destructive animated board playback of why a move blunders ("Play out why"), without mutating the saved tree.
  const [preview, setPreview] = useState<{
    kind: "allowed" | "better";
    ply: number;
    fromNode: number;
    fromPly: number;
    title: string;
    ucis: string[];
    sans: string[];
    fens: string[];
    at: number;
    playing: boolean;
  } | null>(null);
  // The game as it was first read, before any line or note of your own; and the question asked before going back to it.
  const [original, setOriginal] = useState<GameTree | null>(ssrOwn?.tree ?? null);
  const [askOriginal, setAskOriginal] = useState(false);
  // The save dialog was opened from that question: once the copy is saved, the game goes back to the original.
  const [thenBack, setThenBack] = useState(false);
  // "Guess the next move": your guesses, by the place in the game of the move guessed.
  const [guessing, setGuessing] = useState(false);
  const [guesses, setGuesses] = useState<Record<number, string>>({});
  // What only a game of your own has (PLAN-8, step 6).
  const [mine, setMine] = useState<{ id: string; leftBook: LeftBook | null; debrief: { ply: number } | null; sourceUrl: string | null } | null>(ssrOwn?.mine ?? null);

  // A master game from an opening page (?game=), or one of your own (?g=, at move ?ply=).
  const masterId = params.get("game");
  // A finished game of a broadcast (?b=<round>-<game>): read from the broadcast, kept only if it is given a review.
  const bc = (params.get("b") ?? "").match(/^([A-Za-z0-9]{6,12})-([A-Za-z0-9]{6,12})$/);
  const bcRound = bc?.[1] ?? null;
  const bcGame = bc?.[2] ?? null;
  useEffect(() => {
    if (!bcRound || !bcGame) return;
    let live = true;
    fetch(`/api/watch?round=${bcRound}&game=${bcGame}&pgn=1`)
      .then((r) => (r.ok ? r.text() : Promise.reject(new Error("not found"))))
      .then((text) => {
        if (!live) return;
        const t = treeFromPgn(text);
        if ("error" in t) throw new Error(t.error);
        setDetached(false);
        baseline.current = t;
        setOriginal(t);
        setTree(t);
        setAt(ROOT);
        const h = t.headers;
        setTitle({ title: `${h.White ?? "White"} vs ${h.Black ?? "Black"}`, detail: [h.Event, h.Date?.slice(0, 4), h.Result].filter((x) => x && x !== "?").join(", ") });
        setGame(gameFromHeaders(h, mainLine(t), text));
      })
      .catch(() => live && setLoadError("Couldn't read that game from the broadcast."));
    return () => {
      live = false;
    };
  }, [bcRound, bcGame]);
  useEffect(() => {
    if (!masterId || !/^[A-Za-z0-9]{8}$/.test(masterId)) return;
    let live = true;
    fetch(`/api/explorer?game=${masterId}`)
      .then((r) => (r.ok ? r.text() : Promise.reject(new Error("not found"))))
      .then((text) => {
        if (!live) return;
        const t = treeFromPgn(text);
        if ("error" in t) throw new Error(t.error);
        setDetached(false);
        setTree(t);
        setAt(ROOT);
        const h = t.headers;
        setTitle({ title: `${h.White ?? "White"} vs ${h.Black ?? "Black"}`, detail: [h.Event, h.Date?.slice(0, 4), h.Result].filter((x) => x && x !== "?").join(", ") });
        setGame(gameFromHeaders(h, mainLine(t), text));
      })
      .catch(() => live && setLoadError("Couldn't load that game from the Lichess explorer."));
    return () => {
      live = false;
    };
  }, [masterId]);
  // A game from one of your reference databases (?ref=).
  const refId = params.get("ref");
  const [reviewing, setReviewing] = useState(false);
  useEffect(() => {
    if (!refId || !/^\d+-\d+$/.test(refId)) return;
    let live = true;
    fetch(`/api/databases?game=${refId}`)
      .then((r) => (r.ok ? r.text() : Promise.reject(new Error("not found"))))
      .then((text) => {
        if (!live) return;
        const t = treeFromPgn(text);
        if ("error" in t) throw new Error(t.error);
        const line = pathTo(t, endOfLine(t, ROOT));
        setDetached(false);
        setOriginal(t);
        void loadSaved(analysisKey).then((savedTree) => {
          if (!live) return;
          const use = savedTree ?? t;
          baseline.current = use;
          if (savedTree) setSaved({ state: "saved", restored: true });
          setTree(use);
          const l = use === t ? line : pathTo(use, endOfLine(use, ROOT));
          setAt(ownPly > 0 && l[ownPly - 1] !== undefined ? l[ownPly - 1] : ROOT);
        });
        const h = t.headers;
        setTitle({ title: `${h.White ?? "White"} vs ${h.Black ?? "Black"}`, detail: [h.Event, h.Date?.slice(0, 4), h.Result].filter((x) => x && x !== "?").join(", ") });
        setGame(gameFromHeaders(h, mainLine(t), text));
      })
      .catch(() => live && setLoadError("Couldn't load that game from the database."));
    return () => {
      live = false;
    };
  }, [refId, ownPly, analysisKey]);
  useEffect(() => {
    if (!ownId) return;
    let live = true;
    if (ssrOwn && initialGame?.id === ownId) {
      // Game was hydrated directly from SSR; only check for saved personal variations and mark viewed once reviewed.
      void loadSaved(analysisKey).then((savedTree) => {
        if (!live || !savedTree) return;
        baseline.current = savedTree;
        setSaved({ state: "saved", restored: true });
        setTree((cur) => (cur === ssrOwn.tree ? savedTree : cur));
      });
      if (!ssrOwn.pending) {
        void fetch("/api/games/viewed", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ids: [ownId] }) }).catch(() => {});
      }
      return () => {
        live = false;
      };
    }
    fetch(`/api/games?id=${encodeURIComponent(ownId)}`)
      .then((r) => (r.ok ? (r.json() as Promise<StoredGame>) : Promise.reject(new Error("not found"))))
      .then((g) => {
        if (!live) return;
        const s = buildOwnGameState(g, ownPly);
        setDetached(false);
        setOriginal(s.tree);
        void loadSaved(analysisKey).then((savedTree) => {
          if (!live) return;
          const use = savedTree ?? s.tree;
          baseline.current = use;
          if (savedTree) setSaved({ state: "saved", restored: true });
          setTree(use);
          const path = pathTo(use, endOfLine(use, ROOT));
          setAt(ownPly >= 0 && path[ownPly] !== undefined ? path[ownPly] : ROOT);
        });
        setTitle(s.title);
        setGame(s.game);
        setReview(s.review);
        setMine(s.mine);
        setOrientation(s.orientation);
        if (s.storedKinds) setStoredKinds(s.storedKinds);
        if (s.pending) {
          // Game is currently pending/running in the background analysis queue: poll automatically until ready.
          setReviewState("busy");
          setReviewOf(g.id);
        } else {
          // Opening a reviewed game takes it out of the inbox on Today.
          void fetch("/api/games/viewed", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ids: [g.id] }) }).catch(() => {});
        }
      })
      .catch(() => live && setLoadError("Couldn't load that game."));
    return () => {
      live = false;
    };
  }, [ownId, ownPly, analysisKey, ssrOwn, initialGame]);

  // A database or master game that was given a review before: its review is read with it.
  const looseKey = refId && /^\d+-\d+$/.test(refId) ? refId : masterId && /^[A-Za-z0-9]{8}$/.test(masterId) ? masterId : bcGame ? `b-${bcGame}` : null;
  const readReview = useCallback(async (id: string) => {
    const g = (await fetch(`/api/games?id=${encodeURIComponent(id)}`).then((r) => (r.ok ? r.json() : null))) as StoredGame | null;
    if (!g?.review || !g.kinds) return false;
    setStoredKinds({ ucis: g.moves, kinds: g.kinds, wins: g.whiteWin });
    setReview(g.review);
    setGame((prev) => (prev ? { ...prev, facts: g.facts ?? prev.facts } : { ...gameFromStored(g), facts: g.facts }));
    setMine((prev) => (prev ? { ...prev, leftBook: g.leftBook ?? prev.leftBook, debrief: g.debrief ?? prev.debrief } : prev));
    if (ownId && id === ownId) {
      void fetch("/api/games/viewed", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ids: [id] }) }).catch(() => {});
    }
    return true;
  }, [ownId]);
  useEffect(() => {
    if (!looseKey) return;
    let live = true;
    fetch(`/api/watch?kept=${encodeURIComponent(looseKey)}`)
      .then((r) => r.json() as Promise<{ kept: { id: string; done: boolean } | null }>)
      .then((j) => {
        if (live && j.kept?.done) void readReview(j.kept.id);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [looseKey, readReview]);
  // "Review this game" (PLAN-8, step 4): the deep pass, ahead of the backlog. A game that is not yours is kept from this
  // moment, in "Reviewed games"; one of your own is only moved to the front. The tabs fill when the review is done.
  const askReview = async () => {
    setReviewState("busy");
    try {
      if (ownId) {
        await fetch("/api/games", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "retry", ids: [ownId] }) });
        return setReviewOf(ownId);
      }
      if (!looseKey) return setReviewState("Save this game to one of your databases first: a game that came from nowhere can't be reviewed yet.");
      const res = await fetch("/api/watch", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(bcGame ? { round: bcRound, game: bcGame } : refId ? { ref: refId } : { master: masterId }) });
      const j = (await res.json()) as { id?: string; error?: string };
      if (!j.id) return setReviewState(j.error ?? "That game couldn't be read.");
      setReviewOf(j.id);
    } catch {
      setReviewState("Couldn't reach the app's server.");
    }
  };
  useEffect(() => {
    if (!reviewOf) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const look = async () => {
      const j = (await fetch(`/api/games?status=${encodeURIComponent(reviewOf)}`)
        .then((r) => r.json())
        .catch(() => null)) as { analysisStatus?: string | null } | null;
      if (stopped) return;
      if (j?.analysisStatus === "done" && (await readReview(reviewOf))) {
        if (!stopped) {
          setReviewState("none");
          setReviewOf(null);
        }
        return;
      }
      if (j?.analysisStatus === "error" || j?.analysisStatus === "skipped") {
        setReviewState("The review could not be made for this game.");
        setReviewOf(null);
        return;
      }
      timer = setTimeout(() => void look(), 2500);
    };
    timer = setTimeout(() => void look(), 1200);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [reviewOf, readReview]);

  // A game from one of your databases (?u=).
  useEffect(() => {
    const u = Number(params.get("u"));
    if (!u) return;
    let live = true;
    fetch(`/api/userdb?game=${u}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("not found"))))
      .then((g: { tree: GameTree }) => {
        if (!live) return;
        setDetached(false);
        baseline.current = g.tree;
        setTree(g.tree);
        setAt(endOfLine(g.tree, ROOT));
        const h = g.tree.headers;
        setTitle({ title: `${h.White ?? "White"} vs ${h.Black ?? "Black"}`, detail: [h.Event, h.Date?.slice(0, 4), h.Result].filter((x) => x && x !== "?").join(", ") });
        setGame(gameFromHeaders(h, mainLine(g.tree)));
      })
      .catch(() => live && setLoadError("Couldn't load that game from your database."));
    return () => {
      live = false;
    };
    // Loaded once per game id.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.get("u")]);

  // Work that belongs to no game yet (moves played from scratch, a pasted PGN, a position from a lesson) is kept
  // as one draft, so closing the page doesn't lose it. Saving it to a database is still what keeps it for good.
  const activeUserGameId = detached ? 0 : userGameId;
  const activeAnalysisKey = detached ? null : analysisKey;
  const unsaved = !activeUserGameId && !activeAnalysisKey;
  useEffect(() => {
    if (!unsaved || tree === initial.tree || tree.nodes[ROOT].children.length === 0) return;
    const t = setTimeout(async () => {
      const res = await fetch("/api/analyses", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ key: "draft", tree }) }).catch(() => null);
      setDraftKept(!!res?.ok);
    }, 1000);
    return () => clearTimeout(t);
  }, [tree, unsaved, initial.tree]);
  // Opened with nothing on it: offer the draft from last time.
  useEffect(() => {
    if ([...params.keys()].length > 0) return;
    let live = true;
    void loadSaved("draft").then((t) => live && t && t.nodes?.[ROOT]?.children.length > 0 && setDraft(t));
    return () => {
      live = false;
    };
    // Asked once, when the board opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Save as you work, a moment after each change.
  useEffect(() => {
    if (!baseline.current || tree === baseline.current) return;
    if (!activeUserGameId && !activeAnalysisKey) return;
    const t = setTimeout(async () => {
      setSaved((s) => ({ ...s, state: "saving" }));
      const res = activeUserGameId
        ? await fetch("/api/userdb", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "update", id: activeUserGameId, tree }) }).catch(() => null)
        : await fetch("/api/analyses", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ key: activeAnalysisKey, tree }) }).catch(() => null);
      setSaved((s) => ({ ...s, state: res?.ok ? "saved" : "error" }));
    }, 700);
    return () => clearTimeout(t);
  }, [tree, activeUserGameId, activeAnalysisKey]);

  const node = tree.nodes[at] ?? tree.nodes[ROOT];
  const fen = node.fen;
  const path = useMemo(() => pathTo(tree, node.id), [tree, node.id]);
  useEffect(() => {
    if (!share) return;
    const t = setTimeout(() => {
      sendToSecondScreen({ fen, line: path.map((id) => tree.nodes[id].san), from: tree.nodes[ROOT].ply + 1, start: tree.nodes[ROOT].fen });
    }, 150);
    return () => clearTimeout(t);
  }, [share, fen, path, tree]);
  const onMain = path.every((id) => tree.nodes[tree.nodes[id].parent!].children[0] === id);

  useCoachScreen({
    screen: "Analysis board",
    fen,
    gameId: ownId ?? undefined,
    moves: tree.startFen === START_FEN ? path.map((id) => tree.nodes[id].uci) : undefined,
    orientation,
    note: title ? `They're looking at ${title.title}${title.detail ? ` (${title.detail})` : ""}.` : undefined,
  });

  useEffect(() => {
    treeRef.current = tree;
  }, [tree]);
  const locked = lockedId !== null && tree.nodes[lockedId] ? tree.nodes[lockedId] : null;
  const analysisFen = locked?.fen ?? fen;
  const analysisPly = locked?.ply ?? node.ply;
  const analysis = useAnalysis(analysisFen, { multiPv, enabled: engineOn && !busy, ...modeOptions(mode) });
  const onLockedNode = !locked || locked.id === node.id;
  const best = engineOn && onLockedNode ? analysis.lines[0] : undefined;
  const threat = useThreat(fen, threatOn);
  // Debounced and capped to the opening phase (first 30 plies) with supersede=1 so rapid arrow-key stepping doesn't flood the 13.4M-game Rust DB.
  const masters = useJson<ExplorerResp>(node.ply <= 30 ? `/api/explorer?db=masters&fen=${encodeURIComponent(fen)}&supersede=1` : null, 200);
  const openingNow = masters?.ok ? masters.data.opening : null;
  const [heldOpening, setHeldOpening] = useState<{ eco: string; name: string } | null>(null);
  if (openingNow && openingNow.name !== heldOpening?.name) setHeldOpening(openingNow);
  // Held while the next position is looked up and after the game leaves the book, so the heading doesn't come and go at every move.
  const opening = node.id === ROOT ? null : (openingNow ?? heldOpening);

  // The game's own line (always the first continuation), with a sign for each move where one is known.
  // (A game is on the board when the address names one, or when a PGN with players was loaded.)
  const gameOn = loadedGame || !!game;
  const mainIds = useMemo(() => (gameOn ? pathTo(tree, endOfLine(tree, ROOT)) : []), [tree, gameOn]);
  const mainKey = gameOn && !storedKinds && tree.startFen === START_FEN ? mainIds.map((id) => tree.nodes[id].san).join(" ") : "";
  useEffect(() => {
    if (!mainKey) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const ask = async () => {
      try {
        const res = await fetch("/api/grade", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ sans: mainKey.split(" ") }) });
        const j = (await res.json()) as { kinds?: MoveKind[]; whiteWin?: number[]; total?: number };
        if (stopped || !Array.isArray(j.kinds)) return;
        setLookKinds({ key: mainKey, kinds: j.kinds, wins: j.whiteWin ?? [] });
        if (j.kinds.length < (j.total ?? 0)) timer = setTimeout(() => void ask(), 4500);
      } catch {}
    };
    timer = setTimeout(() => void ask(), 400);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [mainKey]);
  const kindOfNode = useMemo(() => {
    const map = new Map<number, MoveKind>();
    mainIds.forEach((id, i) => {
      // A reviewed game's signs hold for as long as the line on the board is still the game.
      const k = storedKinds ? (storedKinds.ucis[i] === tree.nodes[id].uci ? storedKinds.kinds[i] : null) : lookKinds?.key === mainKey ? lookKinds.kinds[i] : null;
      if (k) map.set(id, k);
    });
    return map;
  }, [mainIds, storedKinds, lookKinds, mainKey, tree]);

  // The Review tab (PLAN-8, step 3): the game's own moves down the page, each with its sign, the score after it, the
  // time it took and the clock. Before a game has its review the signs and scores are the quick look's.
  const reviewRows = useMemo(() => {
    const wins = storedKinds ? (storedKinds.wins ?? []) : lookKinds?.key === mainKey ? lookKinds.wins : [];
    const clocks = game?.clocks && game.clocks.length === mainIds.length ? game.clocks : null;
    return mainIds.map((id, i) => ({
      san: tree.nodes[id].san,
      kind: kindOfNode.get(id),
      score: wins[i] === undefined ? undefined : pawnsFromWin(wins[i]),
      took: tookText(clocks, i, game?.increment ?? 0),
      clock: clocks ? clockText(clocks[i]) : undefined,
    }));
  }, [mainIds, tree, kindOfNode, storedKinds, lookKinds, mainKey, game]);

  const play = useCallback(
    (uci: string) => {
      const r = addMove(tree, node.id, uci);
      if (!r) return;
      setTree(r.tree);
      setAt(r.id);
    },
    [tree, node.id],
  );
  /** Puts an engine line into the notation as a side line (or the main line, if nothing follows yet), and steps onto its first move. */
  const addEngineLine = (pv: string[], from = node.id) => {
    const r = addLine(tree, from, pv.slice(0, 10));
    setTree(r.tree);
    const first = r.tree.nodes[from].children.find((c) => r.tree.nodes[c].uci === pv[0]);
    if (first !== undefined) setAt(first);
  };

  const startMatch = async (c: Parameters<typeof playMatch>[0]) => {
    setMatchOpen(false);
    matchStop.current = false;
    setBusy(true);
    setMatch({ running: true, text: "Starting the engines…" });
    try {
      const result = await playMatch(
        c,
        node.id,
        () => treeRef.current ?? tree,
        (t, id) => {
          treeRef.current = t;
          setTree(t);
          setAt(id);
        },
        (text) => setMatch({ running: true, text }),
        () => matchStop.current,
      );
      setMatch({ running: false, text: result });
    } catch (e) {
      setMatch({ running: false, text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };

  // Advance the non-destructive "Play out why" board animation automatically while playing.
  useEffect(() => {
    if (!preview?.playing) return;
    if (preview.at >= preview.ucis.length) {
      const t = setTimeout(() => setPreview((p) => (p ? { ...p, playing: false } : null)), 0);
      return () => clearTimeout(t);
    }
    const timer = setTimeout(() => {
      setPreview((p) => {
        if (!p || !p.playing) return p;
        const next = p.at + 1;
        return { ...p, at: next, playing: next < p.ucis.length };
      });
    }, 800);
    return () => clearTimeout(timer);
  }, [preview?.playing, preview?.at, preview?.ucis.length]);

  const selectNode = useCallback((id: number) => {
    setPreview(null);
    setAt(id);
  }, []);

  const back = useCallback(() => {
    if (preview) {
      setPreview((p) => (p ? { ...p, at: Math.max(0, p.at - 1), playing: false } : null));
      return;
    }
    if (node.parent !== null) setAt(node.parent);
  }, [preview, node.parent]);
  const forward = useCallback(() => {
    if (preview) {
      setPreview((p) => (p ? { ...p, at: Math.min(p.ucis.length, p.at + 1), playing: false } : null));
      return;
    }
    if (node.children.length > 0) setAt(node.children[0]);
  }, [preview, node.children]);
  const flip = useCallback(() => setOrientation((o) => (o === "white" ? "black" : "white")), []);
  useBoardKeys({
    prev: back,
    next: forward,
    first: () => (preview ? setPreview((p) => (p ? { ...p, at: 0, playing: false } : null)) : setAt(ROOT)),
    last: () => (preview ? setPreview((p) => (p ? { ...p, at: p.ucis.length, playing: false } : null)) : setAt(endOfLine(tree, node.id))),
    flip,
    engine: () => setEngineOn(!engineOn),
    threat: () => setThreatOn((t) => !t),
  });

  const threatMove = threat.kind === "found" ? threat.line.pv[0] : undefined;

  const detachBoard = () => {
    baseline.current = null;
    setDetached(true);
    setSaved({ state: "idle", restored: false });
    setOriginal(null);
    setMine(null);
    setReview(null);
    setStoredKinds(null);
    setLookKinds(null);
    setPreview(null);
    setRetry(null);
    setLesson(null);
    setHeldOpening(null);
    setLockedId(null);
    setShownBest(new Set());
    setGuessing(false);
    setGuesses({});
  };

  const reset = () => {
    detachBoard();
    setTree(newTree());
    setAt(ROOT);
    setTitle(null);
    setGame(null);
  };
  const pgn = () => treeToPgn(tree);
  const copyPgn = async () => {
    try {
      await navigator.clipboard.writeText(pgn());
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard can be blocked; the download still works.
    }
  };
  const downloadPgn = () => {
    const url = URL.createObjectURL(new Blob([pgn()], { type: "application/x-chess-pgn" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "analysis.pgn";
    a.click();
    URL.revokeObjectURL(url);
  };

  const turn = sideToMove(fen);
  const status = statusText(analysis, turn, engineOn);
  const thinking = engineOn && !analysis.end && analysis.status !== "unavailable";
  const freshHead = best && !analysis.end ? { score: formatScore(best), headline: status.headline } : null;
  const [heldHead, setHeldHead] = useState(freshHead);
  if (freshHead && (freshHead.score !== heldHead?.score || freshHead.headline !== heldHead?.headline)) setHeldHead(freshHead);
  const head = freshHead ?? (thinking ? heldHead : null);
  const freshLines = !analysis.end && analysis.fen === analysisFen && analysis.lines.length > 0 ? { fen: analysisFen, ply: analysisPly, lines: analysis.lines } : null;
  const [heldLines, setHeldLines] = useState(freshLines);
  if (freshLines && freshLines.lines !== heldLines?.lines) setHeldLines(freshLines);
  const shownLines = freshLines ?? (thinking ? heldLines : null);
  const lastMove = useMemo(() => (node.parent !== null ? uciSquares(node.uci) : undefined), [node.parent, node.uci]);
  const empty = tree.nodes[ROOT].children.length === 0;
  const draftMoves = draft ? pathTo(draft, endOfLine(draft, ROOT)).length : 0;
  const h = tree.headers;
  // With a game on the board: how far into it the line shown has gone (null in a side line), each side's clock there,
  // and the result over the board at its last move.
  const found = useGameFaces(game);
  const played = movesIntoGame(game, pathTo(tree, node.id).map((id) => tree.nodes[id].uci));
  const atGameEnd = !!game && played === game.ucis.length && played > 0;
  const whiteFirst = sideToMove(tree.startFen) === "white";
  const overlay = game && atGameEnd && resultCode(game.result) !== null ? resultOverlay(game.result, { white: game.players.white.name, black: game.players.black.name }, game.you, game.how) : null;
  const facts = game
    ? (game.facts ??
      gameFacts({ white: game.players.white.name, black: game.players.black.name, whiteRating: game.players.white.rating, blackRating: game.players.black.rating, result: game.result, termination: game.how, you: game.you, day: game.day, site: null, timeControl: game.timeControl, event: game.event }))
    : null;
  const bar = (c: Color) =>
    game ? (
      <GameBar game={game} colour={c} fen={fen} clock={clockAt(game, played, c, whiteFirst)} atEnd={atGameEnd} toMove={turn === c} found={found} />
    ) : (
      <PlayerBar colour={c} fen={fen} name={c === "white" ? h.White : h.Black} rating={c === "white" ? h.WhiteElo : h.BlackElo} toMove={turn === c} />
    );

  // --- The lesson: the move of the game that is on the board, and what can be done with it. ---
  const gameAt = mainIds.indexOf(node.id);
  const winsNow = storedKinds ? (storedKinds.wins ?? []) : lookKinds?.key === mainKey ? lookKinds.wins : [];
  const reveal = (i: number) => setShownBest((x) => (x.has(i) ? x : new Set(x).add(i)));
  /** The move at this place in the game is a slip, of either side, whose better move has not been found or asked for. */
  const answerAhead = (i: number) => !!review && !shownBest.has(i) && SLIP.has(kindOfNode.get(mainIds[i] ?? -1) ?? "best");
  const focusOf = (i: number): FocusMove | null => {
    const id = mainIds[i];
    const n = id === undefined ? null : tree.nodes[id];
    const kind = n ? kindOfNode.get(n.id) : undefined;
    if (!n || !kind) return null;
    const before = tree.nodes[n.parent ?? ROOT].fen;
    const bestUci = review?.best?.[i] ?? null;
    const differs = !!bestUci && uciToSan(before, bestUci) !== uciToSan(before, n.uci);
    const moment = review?.moments.find((m) => m.ply === i);
    return {
      label: moveNumberLabel(n.ply),
      san: n.san,
      kind,
      ply: n.ply,
      title: moment?.title,
      before: i > 0 && winsNow[i - 1] !== undefined ? pawnsFromWin(winsNow[i - 1]) : undefined,
      after: winsNow[i] !== undefined ? pawnsFromWin(winsNow[i]) : undefined,
      says: moment?.says,
      better: differs ? pvToSan(before, review?.lines?.[i]?.length ? review.lines[i] : [bestUci!], 8) : undefined,
      // (Not when the move that follows is a mistake of your own still to be found: this line would be its answer.)
      next: review?.lines?.[i + 1]?.length && !answerAhead(i + 1) ? pvToSan(n.fen, review.lines[i + 1], 8) : undefined,
    };
  };
  const focus = gameAt >= 0 ? focusOf(gameAt) : null;
  const retryMove = retry ? focusOf(retry.ply) : null;
  // Adds one of the engine's lines to the notation as a side line and steps onto its first move.
  /** The game as it was read, in place: the board stays on the move it shows if that is a move of the game. Nothing reloads. */
  const backToOriginal = async () => {
    if (!original) return;
    const keep = mainIds.indexOf(node.id);
    const line = pathTo(original, endOfLine(original, ROOT));
    if (analysisKey) await fetch(`/api/analyses?key=${encodeURIComponent(analysisKey)}`, { method: "DELETE" }).catch(() => null);
    baseline.current = original;
    setTree(original);
    setAt(keep >= 0 && line[keep] !== undefined ? line[keep] : ROOT);
    setLesson(null);
    setRetry(null);
    setSaved({ state: "idle" });
  };
  const showLine = (from: number, ucis: string[], kind: "allowed" | "better", ply: number, found = false) => {
    if (ucis.length === 0) return;
    const built = addLine(tree, from, ucis);
    const first = built.tree.nodes[from].children.find((c) => built.tree.nodes[c].uci === ucis[0]);
    // The moves of the notation the line runs through, in order.
    const ids: number[] = [];
    let at = from;
    for (const u of ucis) {
      const next = built.tree.nodes[at].children.find((c) => built.tree.nodes[c].uci === u);
      if (next === undefined) break;
      ids.push(next);
      at = next;
    }
    // Where the line leaves the game it is a side line in the notation: it is labelled there, so the split says what it is.
    const moved = tree.nodes[mainIds[ply]];
    const name = moved ? `${moveNumberLabel(moved.ply)}${moved.san}` : "the move";
    const side = ids.find((id) => !mainIds.includes(id));
    const labelled = side !== undefined && !built.tree.nodes[side].pre ? annotate(built.tree, side, { pre: side !== ids[0] ? "The engine goes on:" : kind === "allowed" ? `What ${name} allowed:` : `Better than ${name}:` }) : built.tree;
    setTree(labelled);
    setLesson({ kind, ply, ids, found });
    setAt(first ?? built.id);
  };
  const tryMove = (uci: string) => {
    if (!retry) return;
    const n = tree.nodes[mainIds[retry.ply]];
    const before = tree.nodes[n.parent ?? ROOT].fen;
    const best = review?.best?.[retry.ply];
    const right = !!best && uciToSan(before, uci) === uciToSan(before, best);
    if (right) {
      // Found: the move stays on the board, with the engine's line behind it to step through. The search is over, so
      // the engine comes back, and the box says what is on the board for as long as the line is.
      reveal(retry.ply);
      setRetry(null);
      showLine(n.parent ?? ROOT, review?.lines?.[retry.ply]?.length ? review.lines[retry.ply] : [best!], "better", retry.ply, true);
      return;
    }
    // A wrong try goes back: the board stays before the move while you look.
    setSnap((x) => x + 1);
    setRetry({ ...retry, status: "wrong" });
  };
  // While a move is being looked for the engine would give it away; once it is found there is nothing left to hide.
  const looking = !!retry && retry.status !== "right";
  // One move before a slip the engine's first line, its arrow and "Next:" are all the answer to it. They are put away
  // there until the better move has been found or asked for. It is so for both sides: "Find the better move" is asked
  // at the opponent's slips as well as your own.
  const nextSlip = !!review && played !== null && played < mainIds.length && answerAhead(played) && !!focusOf(played)?.better;
  const nextMover = played !== null && (played % 2 === 0) === whiteFirst ? "white" : "black";
  const nextWho = game?.you ? (game.you === nextMover ? "Your" : "Your opponent's") : nextMover === "white" ? "White's" : "Black's";
  const hush = looking || guessing || nextSlip;
  // "Guess the next move": the move played on the board is kept as a guess at the game's next move, and the game steps on.
  const guessMove = (uci: string) => {
    setSnap((x) => x + 1);
    if (played === null || played >= mainIds.length) return;
    const san = uciToSan(fen, uci);
    if (!san) return;
    if (guesses[played] === undefined) setGuesses((g) => ({ ...g, [played]: san }));
    setAt(mainIds[played]);
  };
  const guessedAt = gameAt >= 0 && guesses[gameAt] !== undefined ? { guess: guesses[gameAt], played: tree.nodes[mainIds[gameAt]].san, label: moveNumberLabel(tree.nodes[mainIds[gameAt]].ply) } : null;
  const guessScore = (() => {
    const done = Object.entries(guesses).filter(([i]) => mainIds[Number(i)] !== undefined);
    const right = done.filter(([i, san]) => san.replace(/[+#]/g, "") === tree.nodes[mainIds[Number(i)]].san.replace(/[+#]/g, "")).length;
    return done.length > 0 ? `${right} of ${done.length} right so far.` : "Nothing guessed yet.";
  })();
  const startPreview = (fromNode: number, ucis: string[], kind: "allowed" | "better", ply: number) => {
    const startFen = tree.nodes[fromNode]?.fen;
    if (!startFen || ucis.length === 0) return;
    const fens: string[] = [startFen];
    const sans: string[] = [];
    const validUcis: string[] = [];
    let cur = startFen;
    for (const u of ucis.slice(0, 8)) {
      const s = uciToSan(cur, u);
      const next = playUci(cur, u);
      if (!s || !next) break;
      validUcis.push(u);
      sans.push(s);
      fens.push(next);
      cur = next;
    }
    if (validUcis.length === 0) return;
    const moved = tree.nodes[mainIds[ply]];
    const name = moved ? `${moveNumberLabel(moved.ply)}${moved.san}` : "this move";
    setPreview({
      kind,
      ply,
      fromNode,
      fromPly: tree.nodes[fromNode].ply + 1,
      title: kind === "allowed" ? `What ${name} allowed` : `Better than ${name}`,
      ucis: validUcis,
      sans,
      fens,
      at: 1,
      playing: validUcis.length > 1,
    });
  };

  const canTeach = !!focus && !!focus.better && !!review;
  const hungPiece = useMemo(() => {
    if (preview || looking || guessing || !focus || node.parent === null) return null;
    if (focus.kind !== "mistake" && focus.kind !== "blunder") return null;
    const parentFen = tree.nodes[node.parent]?.fen;
    return parentFen ? hungAfter(parentFen, node.uci) : null;
  }, [preview, looking, guessing, focus, node.parent, node.uci, tree]);

  const arrows = useMemo<BoardArrow[]>(() => {
    if (preview) return [];
    const out: BoardArrow[] = [];
    const bestShown = gameAt >= 0 && shownBest.has(gameAt) && focus && SLIP.has(focus.kind);
    const missedBest = bestShown ? review?.best?.[gameAt] : null;
    const punishMove = focus && (focus.kind === "mistake" || focus.kind === "blunder") ? (hungPiece?.capture ?? review?.lines?.[gameAt + 1]?.[0]) : null;
    if (missedBest && missedBest !== node.uci) {
      const [from, to] = uciSquares(missedBest);
      out.push({ from, to, tone: "good" });
    }
    if (punishMove) {
      const [from, to] = uciSquares(punishMove);
      out.push({ from, to, tone: "bad" });
    }
    if (best?.pv[0] && best.pv[0] !== missedBest && best.pv[0] !== punishMove) {
      const [from, to] = uciSquares(best.pv[0]);
      out.push({ from, to, tone: "brass" });
    }
    if (threatMove && threatMove !== punishMove) {
      const [from, to] = uciSquares(threatMove);
      out.push({ from, to, tone: "bad" });
    }
    return out;
  }, [preview, gameAt, shownBest, focus, review, hungPiece, node.uci, best, threatMove]);

  const marks = useMemo<SquareMark[] | undefined>(() => {
    if (!hungPiece) return undefined;
    return [{ square: hungPiece.square, tone: "bad" }];
  }, [hungPiece]);

  const focusBox = game && (storedKinds || lookKinds) ? (
    <FocusBox
      move={focus}
      shown={gameAt >= 0 && shownBest.has(gameAt)}
      retry={retry && retryMove ? { status: retry.status, label: retryMove.label, san: retryMove.san, best: retryMove.better?.[0] ?? "" } : null}
      onRetry={
        canTeach
          ? () => {
              setPreview(null);
              // Back to the position before the move, with the engine put away.
              setAt(tree.nodes[mainIds[gameAt]].parent ?? ROOT);
              setRetry({ ply: gameAt, status: "waiting" });
            }
          : undefined
      }
      onBack={() => {
        if (retry) setAt(mainIds[retry.ply]);
        setRetry(null);
        setLesson(null);
        setPreview(null);
      }}
      preview={
        preview
          ? {
              title: preview.title,
              sans: preview.sans,
              from: preview.fromPly,
              at: preview.at,
              playing: preview.playing,
              onTogglePlay: () =>
                setPreview((p) =>
                  p
                    ? p.at >= p.ucis.length
                      ? { ...p, at: 1, playing: p.ucis.length > 1 }
                      : { ...p, playing: !p.playing }
                    : null,
                ),
              onJump: (step) => setPreview((p) => (p ? { ...p, at: step, playing: false } : null)),
              onKeep: () => {
                const p = preview;
                setPreview(null);
                showLine(p.fromNode, p.ucis, p.kind, p.ply);
              },
              onBack: () => setPreview(null),
            }
          : null
      }
      lesson={(() => {
        // The engine's line is what is on the board: say so in words.
        const k = lesson ? lesson.ids.indexOf(node.id) : -1;
        if (!lesson || k < 0 || retry || preview) return null;
        const moved = tree.nodes[mainIds[lesson.ply]];
        const name = moved ? `${moveNumberLabel(moved.ply)}${moved.san}` : "the move";
        const first = tree.nodes[lesson.ids[0]];
        const found = !!lesson.found;
        return {
          title: lesson.kind === "allowed" ? `What ${name} allowed` : `Better than ${name}`,
          good: found ? "You found it." : undefined,
          sign: lesson.kind === "better" ? ("best" as const) : focusOf(lesson.ply)?.kind,
          says:
            lesson.kind === "allowed"
              ? `${name} let ${game?.you ? "your opponent" : "the other side"} play ${moveNumberLabel(first.ply)}${first.san}. These are the engine's moves from there. ${review?.moments.find((m) => m.ply === lesson.ply)?.says ?? ""}`.trim()
              : `${moveNumberLabel(first.ply)}${first.san} was the engine's move in place of ${name}${found ? ". It is on the board now, and" : ", and"} this is how the game could have gone on.`,
          sans: lesson.ids.map((id) => tree.nodes[id].san),
          from: first.ply,
          at: k,
          onBack: () => {
            setAt(mainIds[lesson.ply]);
            setRetry(null);
            setLesson(null);
          },
        };
      })()}
      onPlayOut={
        canTeach && (review?.lines?.[gameAt + 1]?.length ?? 0) > 0
          ? () => startPreview(node.id, review!.lines![gameAt + 1], "allowed", gameAt)
          : undefined
      }
      onAllowed={canTeach && (review?.lines?.[gameAt + 1]?.length ?? 0) > 0 ? () => showLine(node.id, review!.lines![gameAt + 1], "allowed", gameAt) : undefined}
      onBetter={
        canTeach
          ? () => {
              reveal(gameAt);
              showLine(node.parent ?? ROOT, review?.lines?.[gameAt]?.length ? review.lines[gameAt] : [review!.best![gameAt]!], "better", gameAt);
            }
          : undefined
      }
      extra={
        focus && node.parent !== null ? (
          <>
            <CoachExplain fen={tree.nodes[node.parent].fen} move={node.uci} compact />
            {/* A mistake of your own can be kept to play out from, as in its review. */}
            {mine && game?.you && sideToMove(tree.nodes[node.parent].fen) === game.you && (
              <SaveSparring fen={tree.nodes[node.parent].fen} side={game.you} title={`${title?.title ?? "A game of yours"}, before ${focus.label}${focus.san}`} source={`game:${mine.id}:${gameAt}`} compact />
            )}
          </>
        ) : undefined
      }
      guess={{
        on: guessing,
        // There has to be a move of the game still to come from the position shown.
        can: played !== null && played < mainIds.length,
        onToggle: () => {
          setRetry(null);
          setGuessing((g) => !g);
        },
        last: guessedAt,
        score: guessScore,
      }}
    />
  ) : null;

  // In Learner (<1200) mode on a game review, keep the panel calm: plain-English eval first, 1 engine line, no Multi-PV/Tablebase/DB clutter.
  const learnerReview = !isAdvanced && !!focusBox;
  const compactEngine = !!focusBox && (!isAdvanced || !engineExpanded);
  const visibleMultiPv = compactEngine ? 1 : multiPv;
  const engine = (
    <section aria-label="Engine" className="rounded-panel border border-line bg-surface px-3.5 py-2.5">
      {/* Compact summary header; full toolbar & extra lines expand on demand in Advanced (1200+) mode. */}
      <div className="flex items-start gap-2" aria-live="polite">
        <div className="min-w-0 flex-1">
          <p className="flex min-h-7 flex-wrap items-baseline gap-x-2">
            {head ? (
              learnerReview ? (
                <span className={`inline-flex flex-wrap items-baseline gap-x-2 ${freshHead ? "" : "opacity-60"}`}>
                  <span className="font-display text-lead leading-tight">{head.headline}</span>
                  <span className="chess-mono shrink-0 text-small font-semibold text-ink-soft">{head.score}</span>
                </span>
              ) : (
                <span className={`inline-flex flex-wrap items-baseline gap-x-2 ${freshHead ? "" : "opacity-60"}`}>
                  <span className="chess-mono shrink-0 text-lead font-semibold leading-tight">{head.score}</span>
                  <span className="text-small text-ink-soft">{head.headline}</span>
                </span>
              )
            ) : (
              <span className="font-display text-lead leading-tight">{status.headline}</span>
            )}
          </p>
          <p className="tabular mt-0.5 min-h-4 truncate text-caption leading-4 text-ink-soft">
            <span className="sm:hidden">{status.shortDetail}</span>
            <span className="hidden sm:inline">{status.detail}</span>
          </p>
        </div>
        {focusBox && isAdvanced && (
          <button
            type="button"
            aria-expanded={engineExpanded}
            onClick={() => setEngineExpanded((v) => !v)}
            aria-label={engineExpanded ? "Compact engine panel" : "Expand engine lines and tools"}
            title={engineExpanded ? "Compact engine panel" : "Show all engine lines and tools"}
            className="grid size-8 shrink-0 place-items-center rounded-control text-ink-soft transition-colors hover:bg-surface-sunk hover:text-ink"
          >
            {engineExpanded ? <ChevronUp aria-hidden className="size-4" /> : <ChevronDown aria-hidden className="size-4" />}
          </button>
        )}
        {compactEngine && (
          <button
            type="button"
            aria-pressed={engineOn}
            onClick={() => setEngineOn(!engineOn)}
            aria-label={engineOn ? "Turn the engine off" : "Turn the engine on"}
            title={`${engineOn ? "The engine is on: turn it off" : "The engine is off: turn it on"} (E)`}
            className={`grid size-8 shrink-0 place-items-center rounded-control transition-colors ${engineOn ? "bg-brass text-brass-ink" : "border border-line-strong text-ink-soft hover:bg-surface-sunk hover:text-ink"}`}
          >
            <Power aria-hidden className="size-4" />
          </button>
        )}
      </div>
      {!compactEngine && (
      <div className="mt-2 flex flex-wrap items-center gap-x-1.5 gap-y-1.5">
        <ModeSelect value={mode} onChange={setMode} disabled={!engineOn} />
        <label className="flex shrink-0 items-center text-caption text-ink-soft">
          <span className="sr-only">Number of engine lines</span>
          <select
            value={multiPv}
            onChange={(e) => setMultiPv(Number(e.target.value))}
            disabled={!engineOn}
            title="Engine lines"
            className="h-8 rounded-control border border-line-strong bg-paper pl-2 text-caption outline-none focus:border-brass sm:text-small"
          >
            {[1, 2, 3, 4, 5].map((n) => (
              <option key={n} value={n}>
                {n} {n === 1 ? "line" : "lines"}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          aria-pressed={!!locked}
          onClick={() => setLockedId(locked ? null : node.id)}
          disabled={!engineOn}
          aria-label={locked ? "Stop keeping the engine on this position" : "Keep the engine on this position while you look around"}
          title={locked ? "Unlock: follow the board again" : "Lock the engine on this position"}
          className={`grid size-8 shrink-0 place-items-center rounded-control transition-colors ${locked ? "bg-brass-wash text-ink" : "text-ink-soft hover:bg-surface-sunk hover:text-ink"} disabled:opacity-40`}
        >
          {locked ? <Lock aria-hidden className="size-4" /> : <LockOpen aria-hidden className="size-4" />}
        </button>
        <button
          type="button"
          aria-pressed={threatOn}
          onClick={() => setThreatOn((t) => !t)}
          aria-label="Show the threat: what the other side would play with a free move"
          title="Show the threat (T)"
          className={`grid size-8 shrink-0 place-items-center rounded-control transition-colors ${threatOn ? "bg-brass-wash text-ink" : "text-ink-soft hover:bg-surface-sunk hover:text-ink"}`}
        >
          <Crosshair aria-hidden className="size-4" />
        </button>
        <button
          type="button"
          aria-pressed={compare}
          onClick={() => setCompare((c) => !c)}
          disabled={!engineOn}
          aria-label="Compare with a second engine"
          title="Compare with a second engine"
          className={`grid size-8 shrink-0 place-items-center rounded-control transition-colors ${compare ? "bg-brass-wash text-ink" : "text-ink-soft hover:bg-surface-sunk hover:text-ink"} disabled:opacity-40`}
        >
          <Columns2 aria-hidden className="size-4" />
        </button>
        <button
          type="button"
          aria-pressed={engineOn}
          onClick={() => setEngineOn(!engineOn)}
          aria-label={engineOn ? "Turn the engine off" : "Turn the engine on"}
          title={`${engineOn ? "The engine is on: turn it off" : "The engine is off: turn it on"} (E)`}
          className={`ml-auto grid size-8 shrink-0 place-items-center rounded-control transition-colors ${engineOn ? "bg-brass text-brass-ink" : "border border-line-strong text-ink-soft hover:bg-surface-sunk hover:text-ink"}`}
        >
          <Power aria-hidden className="size-4" />
        </button>
      </div>
      )}
      {locked && (
        <p className="mt-1.5 flex flex-wrap items-center gap-x-2 border-t border-line pt-1.5 text-small text-ink-soft">
          <Lock aria-hidden className="size-3.5" />
          Analyzing the position after {locked.id === ROOT ? "the start" : `${moveNumberLabel(locked.ply)}${locked.san}`}.
          {!onLockedNode && (
            <button type="button" onClick={() => setAt(locked.id)} className="font-semibold text-brass-text underline-offset-2 hover:underline">
              Go back to it
            </button>
          )}
        </p>
      )}
      {/* The lines keep their space while the engine starts on a new position (and at the end of a game),
          so the graph and the tabs under them never move as you step through. */}
      {engineOn && (
        <ol className={`mt-1.5 pt-1 ${locked ? "" : "border-t border-line"} ${freshLines ? "" : "pointer-events-none opacity-50"}`} style={{ minHeight: `calc(${visibleMultiPv} * 2rem + 0.25rem)` }} aria-label="Engine lines" aria-busy={!freshLines && thinking}>
          {(shownLines?.lines ?? []).slice(0, visibleMultiPv).map((line) => (
            <EngineLine
              key={line.multipv}
              fen={shownLines!.fen}
              ply={shownLines!.ply}
              line={line}
              onPlay={(uci) => (locked ? addEngineLine([uci], locked.id) : play(uci))}
              onAddLine={(pv) => addEngineLine(pv, locked?.id ?? node.id)}
            />
          ))}
        </ol>
      )}
      {engineOn && compare && !busy && !learnerReview && <SecondEngine fen={analysisFen} ply={analysisPly} mode={mode} onPlay={(uci) => addEngineLine([uci], locked?.id ?? node.id)} onAddLine={(pv) => addEngineLine(pv, locked?.id ?? node.id)} onClose={() => setCompare(false)} />}
      {!learnerReview && <ThreatLine threat={threat} fen={fen} now={engineOn && onLockedNode && analysis.fen === fen ? (analysis.whiteWin ?? undefined) : undefined} />}
      {!learnerReview && <Tablebase key={fen} fen={fen} onPlay={play} />}
      {match && (
        <p className="mt-2 flex items-center gap-2 border-t border-line pt-2 text-small" aria-live="polite">
          <Swords aria-hidden className="size-4 shrink-0 text-brass-text" />
          <span className="min-w-0 flex-1">{match.text}</span>
          {match.running ? (
            <Button variant="quiet" className="h-8 px-2" onClick={() => (matchStop.current = true)} icon={<Square aria-hidden className="size-3.5" />}>
              Stop
            </Button>
          ) : (
            <button type="button" onClick={() => setMatch(null)} className="text-caption text-ink-soft hover:text-ink">
              Dismiss
            </button>
          )}
        </p>
      )}
      {engineOn && analysis.notice && (
        <p className="mt-2 flex gap-2 border-t border-line pt-2 text-small text-ink-soft">
          <WifiOff aria-hidden className="mt-0.5 size-4 shrink-0 text-inaccuracy" />
          <span>
            {analysis.notice}{" "}
            <Link href="/settings" className="font-semibold text-brass-text underline-offset-2 hover:underline">
              Engine settings
            </Link>
          </span>
        </p>
      )}
    </section>
  );

  const moves = (
    <div>
      <div className="relative rounded-panel border border-line bg-surface px-3 py-2 text-small leading-7">
        {empty ? <p className="text-ink-soft">No moves yet. Play on the board, or load a PGN.</p> : <TreeLine tree={tree} from={ROOT} current={node.id} onSelect={selectNode} numbered kinds={kindOfNode} />}
      </div>
      {/* The way back to the game as it was played, once lines or notes have been added to it. It asks first. */}
      {original && tree !== original && (
        <div className="mt-2">
          <Button variant="quiet" onClick={() => setAskOriginal(true)} icon={<RotateCcw aria-hidden className="size-4" />}>
            Back to the original
          </Button>
        </div>
      )}
      {node.parent !== null && (
        <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-2">
          {!learnerReview && (
            <div className="flex" role="group" aria-label="Mark this move">
              {NAGS.map((n) => (
                <button
                  key={n}
                  type="button"
                  aria-pressed={node.nag === n}
                  onClick={() => setTree(annotate(tree, node.id, { nag: node.nag === n ? null : n }))}
                  className={`tabular grid h-8 min-w-8 place-items-center rounded-control px-1.5 text-small font-semibold transition-colors ${
                    node.nag === n ? "bg-brass-wash text-ink" : "text-ink-soft hover:bg-surface-sunk hover:text-ink"
                  }`}
                >
                  {n}
                </button>
              ))}
            </div>
          )}
          <label className="flex min-w-[12rem] flex-1 items-center text-small">
            <span className="sr-only">Comment on {node.san}</span>
            <input
              value={node.comment ?? ""}
              onChange={(e) => setTree(annotate(tree, node.id, { comment: e.target.value }))}
              placeholder={`Comment on ${node.san}`}
              className="h-8 w-full rounded-control border border-line-strong bg-paper px-2 text-small outline-none placeholder:text-ink-faint focus:border-brass"
            />
          </label>
          {!learnerReview && (
            <>
              <button
                type="button"
                aria-pressed={!!node.critical}
                onClick={() => setTree(annotate(tree, node.id, { critical: !node.critical }))}
                title="Critical position: shown as a diagram when printed, and asked in training"
                className={`inline-flex h-8 items-center gap-1 rounded-control px-2 text-small font-semibold transition-colors ${node.critical ? "bg-brass-wash text-ink" : "text-ink-soft hover:bg-surface-sunk hover:text-ink"}`}
              >
                <Star aria-hidden className={`size-4 ${node.critical ? "fill-current" : ""}`} />
                Critical
              </button>
              <button
                type="button"
                aria-expanded={more}
                onClick={() => setMore((m) => !m)}
                className="inline-flex h-8 items-center rounded-control px-2 text-small text-ink-soft transition-colors hover:bg-surface-sunk hover:text-ink"
              >
                {more ? "Fewer notes" : "More notes"}
              </button>
            </>
          )}
          {more && (
            <div className="grid w-full gap-2 sm:grid-cols-2">
              <label className="text-caption text-ink-soft">
                Comment before {node.san}
                <input
                  value={node.pre ?? ""}
                  onChange={(e) => setTree(annotate(tree, node.id, { pre: e.target.value }))}
                  className="mt-0.5 h-8 w-full rounded-control border border-line-strong bg-paper px-2 text-small text-ink outline-none focus:border-brass"
                />
              </label>
              <label className="text-caption text-ink-soft">
                Training question at this position
                <input
                  value={node.question ?? ""}
                  onChange={(e) => setTree(annotate(tree, node.id, { question: e.target.value }))}
                  placeholder="What's the threat?"
                  className="mt-0.5 h-8 w-full rounded-control border border-line-strong bg-paper px-2 text-small text-ink outline-none placeholder:text-ink-faint focus:border-brass"
                />
              </label>
            </div>
          )}
          {!onMain && (
            <IconButton label="Make this the main line" onClick={() => setTree(promote(tree, node.id))}>
              <ArrowUpToLine className="size-4" />
            </IconButton>
          )}
          <IconButton
            label="Delete from this move on"
            onClick={() => {
              const r = removeFrom(tree, node.id);
              setTree(r.tree);
              setAt(r.id);
            }}
          >
            <Trash2 className="size-4" />
          </IconButton>
        </div>
      )}
      {/* The position on the board, taken somewhere else: against the engine now, or kept for Play it out. */}
      <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-line pt-3">
        <ButtonLink href={`/train/practice?fen=${encodeURIComponent(fen)}&side=${turn}`} variant="quiet" icon={<Swords aria-hidden className="size-4" />}>
          Play it out
        </ButtonLink>
        <SaveSparring key={fen} fen={fen} side={turn} title="From the analysis board" />
      </div>
      {/* A lesson for any opening (PLAN-4 phase 38): from an opening position reached from the start, build lines
          from the book, your databases and players at your level, look at them, and keep them in your repertoire. */}
      {!learnerReview && tree.startFen === START_FEN && path.length >= 2 && path.length <= 30 && (
        <div className="mt-3 flex flex-wrap items-center gap-2 text-small">
          <span className="text-ink-soft">Start a lesson here:</span>
          <Button variant="quiet" className="h-8" onClick={() => setLessonSide("white")}>
            as White
          </Button>
          <Button variant="quiet" className="h-8" onClick={() => setLessonSide("black")}>
            as Black
          </Button>
        </div>
      )}
      {lessonSide && (
        <DeeperDialog
          side={lessonSide}
          fromPath={path.map((id) => tree.nodes[id].uci)}
          title={`a lesson from this position, as ${lessonSide === "white" ? "White" : "Black"}`}
          onClose={() => setLessonSide(null)}
        />
      )}
    </div>
  );

  const explorer = <ExplorerPanel fen={fen} start={tree.startFen} moves={pathTo(tree, node.id).map((id) => tree.nodes[id].uci)} onPlay={play} masters={node.ply <= 30 ? masters : undefined} />;
  const positionEnd = useMemo(() => gameEnd(fen), [fen]);

  const boardShapes = useMemo(() => node.shapes ?? [], [node.shapes]);
  const boardBadges = useMemo(() => {
    if (preview || looking || node.parent === null) return undefined;
    if (focus) return [{ square: uciSquares(node.uci)[1], kind: focus.kind }];
    if (lesson?.kind === "better" && lesson.ids[0] === node.id) return [{ square: uciSquares(node.uci)[1], kind: "best" as const }];
    return undefined;
  }, [preview, looking, node.parent, node.uci, node.id, focus, lesson]);
  const shownFen = preview ? preview.fens[preview.at] : fen;
  const shownLastMove = useMemo(
    () => (preview ? (preview.at > 0 ? uciSquares(preview.ucis[preview.at - 1]) : undefined) : lastMove),
    [preview, lastMove],
  );
  const emptyArrows = useMemo<BoardArrow[]>(() => [], []);
  const nodeId = node.id;
  const handleWheelStep = useCallback((d: -1 | 1) => (d < 0 ? back() : forward()), [back, forward]);
  const handleShapesChange = useCallback((s: NonNullable<Parameters<typeof annotate>[2]["shapes"]>) => setTree((t) => annotate(t, nodeId, { shapes: s })), [nodeId]);
  const practiceOpeningHref = useMemo(() => {
    if (!mine || !game?.you || mainIds.length < 4) return undefined;
    const targetNode = tree.nodes[mainIds[Math.min(7, mainIds.length - 1)]];
    if (!targetNode) return undefined;
    const q = new URLSearchParams({ side: game.you, fen: targetNode.fen });
    if (opening?.name) q.set("title", opening.name.split(":")[0]);
    return `/train/practice?${q.toString()}`;
  }, [mine, game, mainIds, tree, opening]);

  return (
    <>
      <Workspace
        storageKey={ownId ? "game-review" : "analysis"}
        board={
          <Board
            fen={shownFen}
            orientation={orientation}
            lastMove={shownLastMove}
            arrows={hush ? emptyArrows : arrows}
            marks={hush ? undefined : marks}
            resetToken={snap}
            interactive={!positionEnd && !preview}
            onMove={looking ? tryMove : guessing ? guessMove : play}
            onWheelStep={handleWheelStep}
            shapes={boardShapes}
            onShapesChange={handleShapesChange}
            // The bar holds its last number while the engine starts on a new position, instead of swinging to the middle and back.
            // The bar: the engine's own number while it is on; with it off, what the review or the quick look found for this
            // move of the game. Nothing while a move is being looked for or guessed.
            whiteWin={looking || guessing ? undefined : engineOn && !nextSlip ? (analysis.whiteWin ?? undefined) : gameAt >= 0 ? winsNow[gameAt] : undefined}
            keepBar={engineOn}
            // The sign of the game's move on the square it went to, as on every game screen.
            // The better move, found or asked for, wears the green star there too.
            badges={boardBadges}
            barText={hush ? undefined : best && !analysis.end && onLockedNode ? formatScore(best) : undefined}
            result={preview ? null : overlay}
            label={`Analysis board. ${turn === "white" ? "White" : "Black"} to move. ${status.headline}.`}
          />
        }
        underBoard={
          <BoardControls
            fen={shownFen}
            orientation={orientation}
            onFlip={flip}
            pgn={pgn}
            nav={{
              first: () => (preview ? setPreview((p) => (p ? { ...p, at: 0, playing: false } : null)) : setAt(ROOT)),
              prev: back,
              next: forward,
              last: () => (preview ? setPreview((p) => (p ? { ...p, at: p.ucis.length, playing: false } : null)) : setAt(endOfLine(tree, node.id))),
              canPrev: preview ? preview.at > 0 : node.parent !== null,
              canNext: preview ? preview.at < preview.ucis.length : node.children.length > 0,
            }}
            extra={
              !learnerReview ? (
                <>
                  <IconButton label="Annotate this game with the engine" onClick={() => setAnnotating(true)} disabled={empty || busy}>
                    <WandSparkles className="size-5" />
                  </IconButton>
                  <IconButton label="Engine against engine from here" onClick={() => setMatchOpen(true)} disabled={busy || !!analysis.end}>
                    <Swords className="size-5" />
                  </IconButton>
                  <IconButton label="Set up a position" onClick={() => setSettingUp(true)}>
                    <LayoutGrid className="size-5" />
                  </IconButton>
                  <IconButton label="Clear the board and start again" onClick={reset}>
                    <RotateCcw className="size-5" />
                  </IconButton>
                </>
              ) : undefined
            }
          />
        }
        boardTop={bar(orientation === "white" ? "black" : "white")}
        boardBottom={bar(orientation)}
        mobileRibbon={
          mainIds.length > 0 ? (
            <MobileMoveRibbon
              moves={mainIds.map((id) => ({
                ply: tree.nodes[id].ply + 1,
                san: tree.nodes[id].san,
                kind: kindOfNode.get(id),
              }))}
              selectedPly={gameAt >= 0 ? gameAt : null}
              onSelect={(i) => {
                const targetId = mainIds[i];
                if (targetId !== undefined) selectNode(targetId);
              }}
            />
          ) : undefined
        }
        back={
          backTo ??
          backFrom(params.get("from")) ??
          (refId
            ? { href: "/games/databases", label: "Databases" }
            : userGameId
              ? { href: "/games/databases/mine", label: "My databases" }
              : masterId
                ? { href: "/games/masters", label: "Guess the move" }
                : bcGame
                  ? { href: "/watch", label: "Watch" }
                  : params.get("fen") || params.get("moves")
                    ? { href: "/", label: "Today" }
                    : undefined)
        }
        title={title?.title ?? "Analysis board"}
        meta={
          (
            <>
              {/* This line keeps its place with or without an opening's name, so nothing under it moves as you play. */}
              {/* A game's facts, as under the title of any game: the result, the event or the day, the time control, the ratings. One line, cut short if it is long. */}
              {facts && (
                <span className="block h-7 overflow-hidden">
                  <GameFacts facts={facts} />
                </span>
              )}
              <span className="block h-6 overflow-hidden truncate leading-6">
                {!facts && title?.detail ? `${title.detail}. ` : ""}
                {opening && (
                  <OpeningName name={opening.name} eco={opening.eco} sans={tree.startFen === START_FEN ? pathTo(tree, node.id).map((id) => tree.nodes[id].san) : []} />
                )}
              </span>
              {/* Status line for saved/unsaved work: wraps cleanly so action links are never hidden. */}
              <span className="block min-h-6 text-caption leading-snug text-ink-faint" aria-live="polite">
                {loadError ? (
                  <span className="text-blunder">{loadError}</span>
                ) : draft && empty ? (
                  <>
                    Unsaved analysis from last time ({draftMoves} {draftMoves === 1 ? "move" : "moves"}).{" "}
                    <button
                      type="button"
                      onClick={() => {
                        setTree(draft);
                        setAt(endOfLine(draft, ROOT));
                        setDraft(null);
                      }}
                      className="inline-flex min-h-6 items-center font-semibold text-brass-text underline-offset-2 hover:underline"
                    >
                      Carry on with it
                    </button>
                  </>
                ) : saved.state !== "idle" ? (
                  <>
                    {saved.state === "saving" ? "Saving…" : saved.state === "error" ? "Couldn't save your changes." : userGameId ? "Saved in your database." : "Your analysis is saved with this game."}
                  {saved.restored && analysisKey && (
                    <button
                      type="button"
                      onClick={() => setAskOriginal(true)}
                      className="ml-2 font-semibold text-brass-text underline-offset-2 hover:underline"
                    >
                      Back to the original
                    </button>
                  )}
                  </>
                ) : draftKept && unsaved && !empty ? (
                  <span title="It will be offered next time you open the board. Use the bookmark button to save it in a database for good.">Kept as your unsaved analysis. The bookmark saves it for good.</span>
                ) : null}
              </span>
            </>
          )
        }
        actions={
          <>
            {mine?.sourceUrl && (
              <a href={mine.sourceUrl} target="_blank" rel="noreferrer" aria-label="View the original game" title="View the original game" className="grid size-10 place-items-center rounded-control text-ink-soft transition-colors hover:bg-surface-sunk hover:text-ink">
                <ExternalLink aria-hidden className="size-4" />
              </a>
            )}
            {!learnerReview && (
              <IconButton
                label={share ? "Stop sending this board to the second screen" : "Open the second screen: it follows this board as you step"}
                onClick={() => {
                  if (!share) openSecondScreen();
                  setShare(!share);
                }}
              >
                <Monitor className={`size-4 ${share ? "text-brass-text" : ""}`} />
              </IconButton>
            )}
            {refId && /^\d+-\d+$/.test(refId) && (
              <IconButton
                label="Review this game: every move graded, the graph and the key moments"
                disabled={reviewing}
                onClick={() => {
                  setReviewing(true);
                  fetch("/api/watch", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ref: refId }) })
                    .then((r) => r.json() as Promise<{ id?: string }>)
                    .then((j) => (j.id ? router.push(`/games/databases/mine/reviewed/${j.id}`) : setReviewing(false)))
                    .catch(() => setReviewing(false));
                }}
              >
                <ListChecks className="size-4" />
              </IconButton>
            )}
            {!learnerReview && (
              <IconButton label="Load a PGN or FEN" onClick={() => setLoading(true)}>
                <FolderOpen className="size-4" />
              </IconButton>
            )}
            <IconButton label={copied ? "Copied" : "Copy the PGN"} onClick={copyPgn} disabled={empty}>
              {copied ? <Check className="size-4" /> : <ClipboardCopy className="size-4" />}
            </IconButton>
            {!learnerReview && (
              <IconButton label="Save the PGN" onClick={downloadPgn} disabled={empty}>
                <Download className="size-4" />
              </IconButton>
            )}
            {!learnerReview && !userGameId && (
              <IconButton label="Save to one of your databases" onClick={() => setSaveOpen(true)} disabled={empty}>
                <BookmarkPlus className="size-4" />
              </IconButton>
            )}
            {userGameId && (
              <Link href={`/games/print?u=${userGameId}`} aria-label="Print this game" title="Print this game" className="grid size-10 place-items-center rounded-control text-ink-soft transition-colors hover:bg-surface-sunk hover:text-ink">
                <Printer className="size-4" />
              </Link>
            )}
          </>
        }
        top={
          <div className="flex flex-col gap-2.5">
            {mine?.debrief && mainIds[mine.debrief.ply] !== undefined && (
              <DebriefCard
                gameId={mine.id}
                ply={mine.debrief.ply}
                moveLabel={moveNumberLabel(tree.nodes[mainIds[mine.debrief.ply]].ply)}
                san={tree.nodes[mainIds[mine.debrief.ply]].san}
                onShow={() => selectNode(mainIds[mine.debrief!.ply])}
              />
            )}
            {hush ? (
              // The engine would give the answer: its lines, its score and its arrow are put away while you look for the move.
              <section aria-label="Engine" className="flex min-h-[5.5rem] flex-col justify-center gap-2 rounded-panel border border-line bg-surface px-3.5 py-2.5">
                <p className="max-w-[58ch] text-small text-ink-soft">
                  {guessing
                    ? "The engine is put away while you guess."
                    : looking
                      ? "The engine is put away while you look for the move."
                      : `${nextWho} next move in the game was not the best one. The engine is put away here so you can look for a better move first.`}
                </p>
                {nextSlip && !looking && !guessing && played !== null && (
                  <div className="flex flex-wrap items-center gap-2">
                    <Button variant="secondary" onClick={() => setRetry({ ply: played, status: "waiting" })}>
                      Find the better move
                    </Button>
                    <Button variant="quiet" onClick={() => reveal(played)}>
                      Show the engine
                    </Button>
                  </div>
                )}
              </section>
            ) : (
              engine
            )}
            {/* The graph shows how the game goes on, so it is put away while you guess; its place is kept. */}
            {guessing ? (
              <div aria-hidden className="h-14 rounded-panel border border-line bg-surface" />
            ) : game && winsNow.length >= 2 ? (
              // A game with scores: compact graph (56px) so laptop right panels keep comfortable room for the move list.
              <EvalGraph
                values={game.you === "black" ? winsNow.map((w) => 100 - w) : winsNow}
                moments={(review?.moments ?? []).flatMap((m) => (m.kind === "inaccuracy" || m.kind === "mistake" || m.kind === "blunder" ? [{ ply: m.ply, kind: m.kind }] : []))}
                selectedPly={gameAt >= 0 ? gameAt : null}
                onSelect={(i) => mainIds[i] !== undefined && selectNode(mainIds[i])}
                label={game.you ? "Your winning chances" : "White's winning chances"}
                compact
              />
            ) : (
              <GameGraph tree={tree} at={node.id} onSelect={selectNode} auto={loadedGame} />
            )}
            {focusBox}
          </div>
        }
        // A stored game that has its review (one of your own, or one of "Reviewed games") opens on the Review tab;
        // anything else opens where you last were.
        startTab={ownId && storedKinds ? "review" : undefined}
        tabs={[
          { id: "moves", label: "Moves", content: guessing ? <p className="text-small text-ink-soft">The moves are put away while you guess. The Review tab lists the ones played so far.</p> : moves },
          // The game's own moves down the page. One selected move with the tree on Moves: stepping in either moves both, and the board.
          ...(game && mainIds.length > 0
            ? [
                {
                  id: "review",
                  label: "Review",
                  content: (
                    <ReviewMoves
                      plies={guessing ? reviewRows.slice(0, played ?? 0) : reviewRows}
                      selectedPly={mainIds.indexOf(node.id) >= 0 ? mainIds.indexOf(node.id) : null}
                      onSelect={(i) => selectNode(mainIds[i])}
                      startsWithBlack={(tree.nodes[ROOT].ply + 1) % 2 === 1}
                      firstMove={Math.floor((tree.nodes[ROOT].ply + 1) / 2) + 1}
                      scoreHint={storedKinds ? "The sign of each move from the full review; the time it took and the clock after it where the game has clocks; and the evaluation in pawns (plus means White is ahead)" : "The sign of each move from the quick look; the time it took and the clock after it where the game has clocks; and the evaluation in pawns (plus means White is ahead)"}
                    />
                  ),
                },
                {
                  id: "summary",
                  label: "Summary",
                  content: guessing ? (
                    <p className="text-small text-ink-soft">The summary says how the game went, so it is put away while you guess.</p>
                  ) : (
                    <SummaryTab
                      names={{ white: game.players.white.name, black: game.players.black.name }}
                      you={game.you}
                      kinds={mainIds.map((id) => kindOfNode.get(id))}
                      wins={storedKinds ? (storedKinds.wins ?? []) : lookKinds?.key === mainKey ? lookKinds.wins : []}
                      total={mainIds.length}
                      whiteFirst={whiteFirst}
                      review={review}
                      state={reviewState}
                      onReview={() => void askReview()}
                      current={mainIds.indexOf(node.id) >= 0 ? mainIds.indexOf(node.id) : null}
                      onGo={(i) => selectNode(mainIds[i])}
                      moveLabel={(i) => moveNumberLabel(tree.nodes[mainIds[i]]?.ply ?? i)}
                      sans={mainIds.map((id) => tree.nodes[id].san)}
                      beforeMoments={mine && game.you ? <CoachGamePass gameId={mine.id} /> : undefined}
                      after={mine?.leftBook && game.you ? <LeftBookNote lb={mine.leftBook} you={game.you} plyOffset={tree.nodes[ROOT].ply + 1} /> : undefined}
                      gameId={mine?.id}
                      practiceHref={practiceOpeningHref}
                    />
                  ),
                },
              ]
            : []),
          ...(!learnerReview
            ? [
                { id: "explorer", label: "Explorer", content: explorer },
                { id: "reference", label: "Reference", content: <ReferencePanel fen={fen} onPlay={play} /> },
              ]
            : []),
        ]}
      />
      {askOriginal &&
        original &&
        (() => {
          const added = Object.keys(tree.nodes).length - Object.keys(original.nodes).length;
          return (
            <Dialog label="Back to the original" onClose={() => setAskOriginal(false)} width="max-w-md">
              <div className="p-6">
                <h2 className="pr-8 text-h3">Back to the original game?</h2>
                <p className="mt-2 text-body text-ink-soft">
                  This removes <span className="font-semibold text-ink">{added > 0 ? `the ${added} ${added === 1 ? "move" : "moves"} you added` : "what you added"}</span>, with any notes and arrows. The game and its review stay.
                </p>
                <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:items-center">
                  <Button variant="quiet" className="sm:mr-auto" onClick={() => setAskOriginal(false)}>
                    Cancel
                  </Button>
                  <Button
                    variant="secondary"
                    onClick={() => {
                      // A copy goes into one of your databases first; the save dialog takes over, and goes back when it is done.
                      setAskOriginal(false);
                      setThenBack(true);
                      setSaveOpen(true);
                    }}
                  >
                    Save a copy first
                  </Button>
                  <Button
                    variant="primary"
                    data-autofocus
                    onClick={async () => {
                      await backToOriginal();
                      setAskOriginal(false);
                    }}
                  >
                    Remove
                  </Button>
                </div>
              </div>
            </Dialog>
          );
        })()}
      {saveOpen && (
        <Dialog
          label="Save to one of your databases"
          onClose={() => {
            setSaveOpen(false);
            setThenBack(false);
          }}
        >
          <SaveToDatabase
            tree={tree}
            source={analysisKey}
            onSaved={(id) => {
              setSaveOpen(false);
              if (thenBack) {
                // Asked for on the way back to the original: the copy is in the database, and this board returns to the game.
                setThenBack(false);
                void backToOriginal();
                return;
              }
              baseline.current = tree;
              setUserGameId(id);
              setSaved({ state: "saved" });
              window.history.replaceState(null, "", `/analysis?u=${id}`);
            }}
          />
        </Dialog>
      )}
      {annotating && (
        <Dialog label="Annotate this game" onClose={() => !busy && setAnnotating(false)}>
          <AnnotateDialog
            tree={tree}
            onBusy={setBusy}
            onClose={() => setAnnotating(false)}
            onDone={(t, summary) => {
              setTree(t);
              setAnnotating(false);
              setMatch({ running: false, text: summary });
            }}
          />
        </Dialog>
      )}
      {matchOpen && (
        <Dialog label="Engine against engine" onClose={() => setMatchOpen(false)}>
          <MatchDialog onStart={startMatch} onClose={() => setMatchOpen(false)} />
        </Dialog>
      )}
      {settingUp && (
        <Dialog label="Set up a position" onClose={() => setSettingUp(false)} width="max-w-lg">
          <SetupPanel
            fen={fen}
            onDone={(f) => {
              detachBoard();
              const t = newTree(f);
              setTree(t);
              setAt(ROOT);
              setTitle(null);
              setGame(null);
              setSettingUp(false);
            }}
            onClose={() => setSettingUp(false)}
          />
        </Dialog>
      )}
      {loading && (
        <Dialog label="Load a game or position" onClose={() => setLoading(false)}>
          <LoadPanel
            onMerge={
              empty
                ? undefined
                : (t) => {
                    const m = mergeTrees(tree, t);
                    if ("error" in m) return m.error;
                    setTree(m);
                    setLoading(false);
                    return null;
                  }
            }
            onLoad={(t) => {
              detachBoard();
              setTree(t);
              setAt(endOfLine(t, ROOT));
              setTitle(t.headers.White ? { title: `${t.headers.White} vs ${t.headers.Black ?? "?"}`, detail: [t.headers.Event, t.headers.Result].filter((x) => x && x !== "?").join(", ") } : null);
              setGame(gameFromHeaders(t.headers, mainLine(t)));
              setLoading(false);
            }}
            onClose={() => setLoading(false)}
          />
        </Dialog>
      )}
    </>
  );
}

function statusText(a: ReturnType<typeof useAnalysis>, turn: Color, engineOn: boolean): { headline: string; detail: string; shortDetail: string } {
  const toMove = `${turn === "white" ? "White" : "Black"} to move`;
  const who = a.engineLabel ? ` · ${a.engineLabel}` : "";
  const shortName = a.engineLabel ? a.engineLabel.replace(/,\s*on .*$/i, "").replace(/\s*\(on [^)]+\)$/i, "").replace(/^the built-in /i, "") : "";
  if (a.end?.kind === "checkmate") {
    const d = `${a.end.winner === "white" ? "White" : "Black"} wins`;
    return { headline: "Checkmate", detail: d, shortDetail: d };
  }
  if (a.end?.kind === "stalemate") return { headline: "Stalemate", detail: "A draw: no legal move, and not in check", shortDetail: "Draw · Stalemate" };
  if (a.end?.kind === "insufficient") return { headline: "Draw", detail: "Not enough pieces left to mate", shortDetail: "Insufficient material" };
  if (!engineOn) return { headline: toMove, detail: "Engine off", shortDetail: "Engine off" };
  if (a.status === "unavailable") return { headline: "Engine unavailable", detail: a.notice ?? toMove, shortDetail: "Unavailable" };
  const best = a.lines[0];
  if (!best) return { headline: toMove, detail: a.engineLabel ? `Thinking · ${a.engineLabel}` : "Starting engine…", shortDetail: shortName ? `Thinking · ${shortName}` : "Starting…" };
  return {
    headline: describeEval(best),
    detail: `${toMove} · depth ${a.depth}${a.status === "thinking" && a.targetDepth < 99 ? ` of ${a.targetDepth}` : ""}${who}${a.source === "cache" ? " (saved)" : ""}`,
    shortDetail: `d${a.depth}${shortName ? ` · ${shortName}` : ""}`,
  };
}

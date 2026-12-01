import { describeAdvantage, gameAccuracy, moveNumberLabel } from "@/lib/chess/analysis";
import { pvToSan, replaySanFromUci } from "@/lib/chess/position";
import type { Color, MoveClass } from "@/lib/chess/types";
import { outcomeOf } from "@/lib/games/outcome";
import { betterLine, motifExplanation, motifTitle, pastTense, thirdPerson } from "./explain";
import { moveKinds } from "./kinds";
import { detectMotifs, materialCost } from "./motifs";
import type { GameReview, Moment, PositionEval, ReviewPly } from "./types";

export interface ReviewInput {
  startFen: string;
  moves: string[];
  positions: PositionEval[];
  playerColor: Color | null;
  bookPlies: number | null;
  /** How many moves of the game reach a named opening position: those are "book" in the review. */
  theoryPlies?: number;
  white: string;
  black: string;
  result: string;
  termination: string | null;
}

const classify = (loss: number): MoveClass | null => (loss >= 20 ? "blunder" : loss >= 10 ? "mistake" : loss >= 5 ? "inaccuracy" : null);
const RANK: Record<MoveClass, number> = { inaccuracy: 1, mistake: 2, blunder: 3 };

/** An eval in pawns for the mover, with mates and huge scores capped so "lost" and "more lost" don't count as a drop. */
const cappedPawns = (e: PositionEval, side: Color) => {
  const sign = side === "white" ? 1 : -1;
  const raw = e.mate !== null ? (e.mate * sign > 0 ? 15 : -15) : ((e.cp ?? 0) * sign) / 100;
  return Math.max(-15, Math.min(15, raw));
};

/**
 * Winning chances stop moving once a position is clearly lost or won, so a
 * queen left hanging at -5 would pass as a small slip. A piece lost for
 * nothing is graded by the material instead: a minor piece or more is at
 * least a mistake, a rook or more a blunder. The engine must agree the move
 * made things worse by a pawn and a half, so sound sacrifices never count.
 */
function gradeWithMaterial(cls: MoveClass | null, cost: number, pawnsLost: number): MoveClass | null {
  if (pawnsLost < 1.5) return cls;
  const floor: MoveClass | null = cost >= 5 ? "blunder" : cost >= 3 ? "mistake" : null;
  if (!floor) return cls;
  return !cls || RANK[floor] > RANK[cls] ? floor : cls;
}

/** The mover's winning chances from a White-view eval. */
const forSide = (e: PositionEval, side: Color) => (side === "white" ? e.whiteWin : 100 - e.whiteWin);

/** Builds the review from stored engine output. Pure and deterministic, so improvements apply to old games without re-analysis. */
export function buildReview(input: ReviewInput): GameReview {
  const { startFen, moves, positions, playerColor, bookPlies } = input;
  const line = replaySanFromUci(startFen, moves);
  const startTurn = startFen.split(" ")[1] === "b" ? 1 : 0;
  const plyIndexOffset = (Number(startFen.split(" ")[5] ?? 1) - 1) * 2 + startTurn;

  // Pieces given away: moves that lost a piece or more the best move kept (PLAN-3 phase 21), beside the accuracy.
  const piecesLost = { white: 0, black: 0 };
  const graded: Omit<ReviewPly, "kind">[] = line.map((m, i) => {
    const mover: Color = (i + startTurn) % 2 === 0 ? "white" : "black";
    const before = positions[i];
    const after = positions[i + 1];
    const best = before.pv[0] ?? m.uci;
    const bestLine = pvToSan(m.fenBefore, before.pv, 4);
    const winBefore = forSide(before, mover);
    const winAfter = forSide(after, mover);
    // Playing the engine's own move is never a mistake, whatever the depth noise says.
    const loss = best === m.uci ? 0 : Math.max(0, Math.round((winBefore - winAfter) * 10) / 10);
    const book = bookPlies !== null && i < bookPlies;
    let cls = book ? null : classify(loss);
    if (!book && best !== m.uci) {
      const pawnsLost = cappedPawns(before, mover) - cappedPawns(after, mover);
      if (pawnsLost >= 1.5) {
        const cost = materialCost({ fenBefore: m.fenBefore, fenAfter: m.fenAfter, playedUci: m.uci, mover, before, after });
        if (cls !== "blunder") cls = gradeWithMaterial(cls, cost, pawnsLost);
        if (cost >= 3) piecesLost[mover]++;
      }
    }
    return {
      index: i,
      mover,
      san: m.san,
      uci: m.uci,
      fenBefore: m.fenBefore,
      fenAfter: m.fenAfter,
      best: bestLine[0] ?? m.san,
      bestUci: best,
      bestLine,
      bestPv: before.pv.slice(0, 6),
      loss,
      cls,
      book,
      missedWin: !book && winBefore >= 90 && winAfter < 70,
      whiteWin: after.whiteWin,
      cp: after.cp,
      mate: after.mate,
    };
  });

  // The ten kinds (brilliant to blunder) need each move's neighbours, so they are named in a second pass.
  const kinds = moveKinds(graded.map((p, i) => ({ ...p, winAfter: forSide(positions[i + 1], p.mover), reply: positions[i + 1].pv, theory: i < (input.theoryPlies ?? 0) })));
  const plies: ReviewPly[] = graded.map((p, i) => ({ ...p, kind: kinds[i] }));

  // Accuracy uses the same loss numbers as the classification.
  const accuracy = { white: gameAccuracy(plies, "white"), black: gameAccuracy(plies, "black") };

  const label = (i: number) => moveNumberLabel(i + plyIndexOffset);
  const ownPlies = plies.filter((p) => (playerColor ? p.mover === playerColor : true));
  const candidates = ownPlies
    .filter((p) => p.cls !== null || p.missedWin)
    // The most serious kind first (a blunder before a mistake), then by how much it cost.
    .sort((a, b) => (b.cls ? RANK[b.cls] : 2) - (a.cls ? RANK[a.cls] : 2) || b.loss + (b.missedWin ? 10 : 0) - (a.loss + (a.missedWin ? 10 : 0)));
  const chosen = candidates.slice(0, 3).sort((a, b) => a.index - b.index);
  const turningPoint = candidates[0]?.index;

  const moments: Moment[] = chosen.map((p) => {
    const opponentName = playerColor ? "your opponent" : p.mover === "white" ? "Black" : "White";
    const motifs = detectMotifs({
      fenBefore: p.fenBefore,
      fenAfter: p.fenAfter,
      playedUci: p.uci,
      mover: p.mover,
      before: positions[p.index],
      after: positions[p.index + 1],
      plyIndex: p.index + plyIndexOffset,
      earlierDestinations: plies.filter((q) => q.mover === p.mover && q.index < p.index).map((q) => q.uci.slice(2, 4)),
    });
    const kind: MoveClass = p.cls ?? "mistake";
    const arrows: Moment["arrows"] = [
      { from: p.uci.slice(0, 2), to: p.uci.slice(2, 4), tone: "bad" },
      { from: p.bestUci.slice(0, 2), to: p.bestUci.slice(2, 4), tone: "good" },
    ];
    const reply = positions[p.index + 1].pv[0];
    if (reply && motifs[0] && ["hangs", "fork", "materialLoss", "allowsMate"].includes(motifs[0].kind)) {
      arrows.push({ from: reply.slice(0, 2), to: reply.slice(2, 4), tone: "muted" });
    }
    const explanation = motifExplanation(motifs, {
      mover: p.mover,
      opponent: opponentName,
      // White's view: describeAdvantage converts to the mover's.
      winBefore: positions[p.index].whiteWin,
      winAfter: positions[p.index + 1].whiteWin,
      moveLabel: label(p.index),
    });
    return {
      ply: p.index,
      kind,
      title: motifTitle(motifs[0], kind, p.index === turningPoint),
      // A game with no side of yours is told of White and Black, not of "you".
      explanation: playerColor ? explanation : thirdPerson(explanation, p.mover),
      better: betterLine(label(p.index), p.bestLine, (k) => label(p.index + k)),
      motifs,
      arrows,
    };
  });

  return { plies, accuracy, piecesLost, moments, story: story(input, plies, turningPoint, label), wentWell: wentWell(plies, playerColor, label) };
}

function story(input: ReviewInput, plies: ReviewPly[], turningPoint: number | undefined, label: (i: number) => string): string {
  const you = input.playerColor;
  const fullMoves = Math.ceil(plies.length / 2);
  const end = input.termination ? ` (${input.termination.toLowerCase()})` : "";
  const parts: string[] = [];
  if (you) {
    const outcome = outcomeOf(input.result, you);
    const opp = you === "white" ? input.black : input.white;
    const colour = you === "white" ? "White" : "Black";
    const length = `${fullMoves} ${fullMoves === 1 ? "move" : "moves"}`;
    parts.push(
      outcome
        ? `You ${outcome === "win" ? "beat" : outcome === "draw" ? "drew with" : "lost to"} ${opp} with ${colour} in ${length}${end}.`
        : // No result recorded: say what happened without inventing a winner.
          `You played ${colour} against ${opp}. The game has no result; it stopped after ${length}${end}.`,
    );
    const early = plies[Math.min(plies.length - 1, 19)];
    if (early && plies.length > 24) parts.push(`After the opening, ${pastTense(describeAdvantage(early.whiteWin, you))}.`);
    // How the game went for you, move by move: your winning chances after each one.
    const mine = plies.map((p) => (you === "white" ? p.whiteWin : 100 - p.whiteWin));
    const moveOf = (i: number) => label(i).replace(/[.…]$/, "");
    const low = mine.indexOf(Math.min(...mine));
    const high = mine.indexOf(Math.max(...mine));
    if (outcome === "win" && mine[low] <= 25) parts.push(`You were losing on move ${moveOf(low)} and turned it round.`);
    else if (outcome === "loss" && mine[high] >= 75) parts.push(`You were winning on move ${moveOf(high)} and let it slip.`);
    else if (outcome === "win" && plies.length > 20 && Math.min(...mine.slice(10)) >= 45) parts.push("From the opening on you were never in trouble.");
    // Who was clearly ahead, and how often that changed.
    let side = 0;
    let changes = 0;
    for (const w of mine) {
      const now = w >= 65 ? 1 : w <= 35 ? -1 : 0;
      if (now !== 0 && side !== 0 && now !== side) changes++;
      if (now !== 0) side = now;
    }
    if (changes >= 2) parts.push(`The lead changed hands ${changes} times.`);
    if (turningPoint !== undefined) {
      const p = plies[turningPoint];
      parts.push(`The biggest moment came on move ${moveOf(turningPoint)}, with ${label(turningPoint)}${p.san}.`);
    } else {
      parts.push("You didn't make a single serious mistake.");
    }
    // The serious errors of each side, counted.
    const errors = (who: Color) => {
      const blunders = plies.filter((p) => p.mover === who && p.cls === "blunder").length;
      const mistakes = plies.filter((p) => p.mover === who && p.cls === "mistake").length;
      const said = [blunders ? `${blunders} ${blunders === 1 ? "blunder" : "blunders"}` : "", mistakes ? `${mistakes} ${mistakes === 1 ? "mistake" : "mistakes"}` : ""].filter(Boolean);
      return said.length ? said.join(" and ") : null;
    };
    const yours = errors(you);
    const theirs = errors(you === "white" ? "black" : "white");
    if (yours && theirs) parts.push(`You made ${yours}; ${opp} made ${theirs}.`);
    else if (yours) parts.push(`You made ${yours}; ${opp} made no serious error.`);
    else if (theirs) parts.push(`${opp} made ${theirs}.`);
  } else {
    // Nobody's side: the same account as for a game of your own, told of the two players.
    const W = input.white;
    const B = input.black;
    const length = `${fullMoves} ${fullMoves === 1 ? "move" : "moves"}`;
    parts.push(
      input.result === "1-0"
        ? `${W} beat ${B} with White in ${length}${end}.`
        : input.result === "0-1"
          ? `${B} beat ${W} with Black in ${length}${end}.`
          : input.result === "1/2-1/2"
            ? `${W} and ${B} drew in ${length}${end}.`
            : `${W} against ${B}: the game has no result yet; ${length} have been played.`,
    );
    const whites = plies.map((p) => p.whiteWin);
    const moveOf = (i: number) => label(i).replace(/[.…]$/, "");
    const early = plies[Math.min(plies.length - 1, 19)];
    if (early && plies.length > 24) parts.push(early.whiteWin >= 60 ? `After the opening ${W} stood better.` : early.whiteWin <= 40 ? `After the opening ${B} stood better.` : "After the opening the game was level.");
    let side = 0;
    let changes = 0;
    for (const w of whites) {
      const now = w >= 65 ? 1 : w <= 35 ? -1 : 0;
      if (now !== 0 && side !== 0 && now !== side) changes++;
      if (now !== 0) side = now;
    }
    if (changes >= 2) parts.push(`The lead changed hands ${changes} times.`);
    else if (plies.length > 20 && side === 0) parts.push("Neither side was ever clearly ahead.");
    if (turningPoint !== undefined) parts.push(`The biggest moment came on move ${moveOf(turningPoint)}, with ${label(turningPoint)}${plies[turningPoint].san}.`);
    const errors = (who: Color) => {
      const blunders = plies.filter((p) => p.mover === who && p.cls === "blunder").length;
      const mistakes = plies.filter((p) => p.mover === who && p.cls === "mistake").length;
      const said = [blunders ? `${blunders} ${blunders === 1 ? "blunder" : "blunders"}` : "", mistakes ? `${mistakes} ${mistakes === 1 ? "mistake" : "mistakes"}` : ""].filter(Boolean);
      return said.length ? said.join(" and ") : null;
    };
    const white = errors("white");
    const black = errors("black");
    if (white && black) parts.push(`${W} made ${white}; ${B} made ${black}.`);
    else if (white) parts.push(`${W} made ${white}; ${B} made no serious error.`);
    else if (black) parts.push(`${B} made ${black}; ${W} made no serious error.`);
    else parts.push("Neither player made a serious mistake.");
  }
  return parts.join(" ");
}


function wentWell(plies: ReviewPly[], you: Color | null, label: (i: number) => string): string | null {
  if (!you) return null;
  let best: [number, number] | null = null;
  let start: number | null = null;
  const own = plies.filter((p) => p.mover === you && !p.book);
  own.forEach((p, k) => {
    if (p.loss < 2) {
      start ??= k;
      if (!best || k - start > best[1] - best[0]) best = [start, k];
    } else start = null;
  });
  if (!best) return null;
  const [a, b] = best as [number, number];
  if (b - a < 3) return null;
  const from = label(own[a].index).replace(/[.…]$/, "");
  const to = label(own[b].index).replace(/[.…]$/, "");
  return `From move ${from} to move ${to} every one of your moves was accurate.`;
}

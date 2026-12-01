import { describeAdvantage } from "@/lib/chess/analysis";
import type { Color, MoveClass } from "@/lib/chess/types";
import type { LineTactic, Motif, Role } from "./types";

/**
 * Plain-language explanations built only from motif facts and engine
 * numbers. Used as-is when there's no AI coach, and as the source of truth
 * the coach rewrites when there is (PLAN.md 6.1, 6.5).
 */

const NAME: Record<Role, string> = { pawn: "pawn", knight: "knight", bishop: "bishop", rook: "rook", queen: "queen", king: "king" };

function list(items: string[]): string {
  if (items.length <= 1) return items[0] ?? "";
  return `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;
}

export function motifTitle(m: Motif | undefined, cls: MoveClass, isTurningPoint: boolean): string {
  switch (m?.kind) {
    case "allowsMate":
      return m.inMoves === 1 ? "Allowed checkmate" : "Allowed a mating attack";
    case "missedMate":
      return "Missed a checkmate";
    case "hangs":
      if (m.role === "pawn") return m.movedPiece || m.undefended ? "A pawn left hanging" : "Lost a pawn";
      return m.movedPiece || m.undefended ? "A piece left hanging" : "Lost material";
    case "fork":
      return "Walked into a fork";
    case "missedMaterial":
      if (m.role && m.role !== "pawn" && m.gain >= VALUE_OF[m.role]) return `Missed a free ${NAME[m.role]}`;
      if (m.role === "rook" && m.gain >= 2 && m.gain < 5) return "Missed winning the exchange";
      if (m.gain < 2) return m.role === "pawn" ? "Missed a free pawn" : "Missed winning a pawn";
      if (m.tactic) return `Missed a ${TACTIC_NAME[m.tactic.kind]}`;
      return "Missed winning material";
    case "materialLoss":
      return m.lost < 2 ? "Lost a pawn" : "Lost material";
    case "pin":
      return "Walked into a pin";
    case "skewer":
      return "Walked into a skewer";
    case "discovered":
      return "Walked into a discovered attack";
    case "missedPromotion":
      return "Missed a promotion";
    case "allowsPromotion":
      return "Let a pawn through";
    case "tradeWhenBehind":
      return "Traded while behind";
    case "avoidedTrade":
      return "Kept pieces on while ahead";
    case "kingOpened":
      return "Weakened the king's shelter";
    case "knightOnRim":
      return "A knight on the edge";
    case "earlyQueen":
      return "The queen came out early";
    case "samePieceTwice":
      return "Lost time in the opening";
  }
  if (isTurningPoint) return "The turning point";
  return cls === "blunder" ? "A costly slip" : cls === "mistake" ? "A missed chance" : "A small slip";
}

/** What went wrong, in one or two sentences. */
export function motifExplanation(
  motifs: Motif[],
  ctx: { mover: Color; opponent: string; winBefore: number; winAfter: number; moveLabel: string },
): string {
  const m = motifs[0];
  const them = ctx.opponent;
  switch (m?.kind) {
    case "allowsMate":
      if (m.inMoves === 1) {
        return `This allows checkmate in one: ${m.firstSan}.${m.backRank ? " Your king was stuck on the [[backRank]] behind its own pawns." : ""}`;
      }
      return `This lets ${them} force checkmate in ${m.inMoves} moves, starting with ${m.firstSan}.${
        m.backRank ? " It ends on the [[backRank]], where your own pawns box your king in." : ""
      }`;
    case "missedMate":
      return m.inMoves === 1
        ? `You had checkmate in one here: ${m.bestSan}.`
        : `You could have forced checkmate in ${m.inMoves} moves, starting with ${m.bestSan}.`;
    case "hangs": {
      const piece = `your ${NAME[m.role]} on ${m.square}`;
      const by = `the ${NAME[m.byRole]} on ${m.bySquare}`;
      // You won something first: say so, then what it cost. No claim about the overall balance.
      if (m.afterTaking) {
        return m.undefended
          ? `You took the ${NAME[m.afterTaking]}, but that left ${piece} undefended, and ${by} can simply take it.`
          : `You took the ${NAME[m.afterTaking]}, but then ${by} takes ${piece}.`;
      }
      if (m.movedPiece && m.undefended) return `Your ${NAME[m.role]} went to ${m.square}, where ${by} can take it for free.`;
      if (m.movedPiece) return `Your ${NAME[m.role]} went to ${m.square}, where ${by} can take it and come out ahead.`;
      if (m.undefended) return `This left ${piece} undefended, and ${by} can simply take it.`;
      return `After this, ${by} takes ${piece}, and you come out behind in the exchanges.`;
    }
    case "fork": {
      const targets = list(m.targets.map((t) => (t.role === "king" ? "your king" : `your ${NAME[t.role]}`)));
      if (m.afterTaking) {
        return `You took the ${NAME[m.afterTaking]}, but that lets ${them} play ${m.replySan}: the ${NAME[m.byRole]} attacks ${targets} at the same time, a [[fork]]. You can only save one.`;
      }
      return `This lets ${them} play ${m.replySan}: the ${NAME[m.byRole]} attacks ${targets} at the same time, a [[fork]]. You can only save one.`;
    }
    case "materialLoss":
      // How much is won depends on the line that follows, so no amount is claimed beyond "a pawn" when that's all it is.
      if (m.afterTaking) return `You took the ${NAME[m.afterTaking]}, but after ${m.replySan}, ${them} can win material back.`;
      if (m.lost < 2) return `After ${m.replySan}, ${them} wins a pawn.`;
      return `After ${m.replySan}, ${them} can win material.`;
    case "pin":
    case "skewer":
    case "discovered": {
      const front = `your ${NAME[m.front.role]}${m.front.role === "king" ? "" : ` on ${m.front.square}`}`;
      const back = m.back ? `your ${NAME[m.back.role]}${m.back.role === "king" ? "" : ` on ${m.back.square}`}` : "";
      const lead = m.afterTaking ? `You took the ${NAME[m.afterTaking]}, but after ${m.replySan}` : `After ${m.replySan}`;
      const wins = m.afterTaking ? `${them} wins material back` : m.lost < 2 ? `${them} wins a pawn` : `${them} wins material`;
      if (m.kind === "pin") return `${lead}, ${front} is caught in a [[pin]]: moving it would expose ${back}. ${capital(wins)}.`;
      if (m.kind === "skewer") return `${lead}, ${front} is attacked with ${back} behind it, a [[skewer]]. ${capital(wins)}.`;
      return `${lead}, moving the ${NAME[m.byRole]} uncovers an attack on ${front}, a [[discovered]] attack. ${capital(wins)}.`;
    }
    case "missedPromotion":
      return `${m.bestSan} would have led to a pawn promoting on ${m.square} ([[promotion]]).`;
    case "allowsPromotion":
      return `This lets ${them}'s pawn through: after ${m.firstSan}, it promotes on ${m.square} ([[promotion]]).`;
    case "tradeWhenBehind":
      return `You were ${m.behind} ${m.behind === 1 ? "point" : "points"} of material behind, and this swaps off a ${NAME[m.role]}. Each trade leaves fewer pieces to fight back with, so the side that's behind usually wants to keep them on.`;
    case "avoidedTrade":
      return `You were ${m.ahead} ${m.ahead === 1 ? "point" : "points"} of material ahead. ${m.bestSan} would have swapped off a piece: when you're ahead, every trade brings a won endgame closer.`;
    case "kingOpened":
      return `Moving the pawn from ${m.pawnFrom} weakens the pawns in front of your castled king, and ${m.check ? `the engine's line soon checks your king, starting with ${m.firstSan}` : `after ${m.firstSan} the attack comes straight at your king`}.`;
    case "missedMaterial": {
      const shape = m.tactic ? ` ${tacticSentence(m.tactic)}` : "";
      if (m.role && m.role !== "pawn" && m.gain >= VALUE_OF[m.role]) return `You could have won a ${NAME[m.role]} for nothing here with ${m.bestSan}.${shape}`;
      if (m.role === "rook" && m.gain >= 2 && m.gain < 5) {
        return `You could have won the exchange here with ${m.bestSan}: a rook for one of your bishops or knights.${shape}`;
      }
      // "With Bxd5" only when that move itself takes something; otherwise the pawn comes later in the line.
      if (m.gain < 2) return m.role ? `You could have won a pawn here with ${m.bestSan}.${shape}` : `There was a pawn to win here, starting with ${m.bestSan}.${shape}`;
      return `There was a chance to win material here, starting with ${m.bestSan}.${shape}`;
    }
    case "knightOnRim":
      return `On ${m.square} your knight controls only ${m.controls} squares; where it was, it controlled ${m.couldControl}. Knights are strongest near the center.`;
    case "earlyQueen":
      return `Bringing the queen out this early, with your knights and bishops still at home, gives ${them} targets to attack while they develop. Pieces first, queen later ([[development]]).`;
    case "samePieceTwice":
      return `This moves your ${NAME[m.role]} a second time while other pieces are still on their starting squares. In the opening, each move should usually bring a new piece into play ([[development]]).`;
  }
  // winBefore/winAfter are White's winning chances; describeAdvantage turns them into the mover's view.
  const before = pastTense(describeAdvantage(ctx.winBefore, ctx.mover));
  const after = pastTense(describeAdvantage(ctx.winAfter, ctx.mover));
  if (before === after) return `This let ${them} improve their position. The engine's move kept more pressure.`;
  return `Before this move, ${before}. After it, ${after}.`;
}

/** "You're a little better" becomes "you were a little better". */
export function pastTense(s: string): string {
  if (s === "About equal") return "it was about equal";
  return s.replace("You're", "you were").replace("Your opponent is", "your opponent was");
}

const VALUE_OF: Record<Role, number> = { pawn: 1, knight: 3, bishop: 3, rook: 5, queen: 9, king: 0 };

const TACTIC_NAME: Record<LineTactic["kind"], string> = { fork: "fork", pin: "pin", skewer: "skewer", discovered: "discovered attack" };

const capital = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

const kingFirst = <T extends { role: Role }>(xs: T[]) => [...xs].sort((a, b) => (b.role === "king" ? 1 : 0) - (a.role === "king" ? 1 : 0));

/** What the better move does, from the board after it: "It attacks their king and rook at once, a fork." */
function tacticSentence(t: LineTactic): string {
  const theirs = (x: { square: string; role: Role }) => (x.role === "king" ? "their king" : `their ${NAME[x.role]} on ${x.square}`);
  switch (t.kind) {
    case "fork":
      return `It attacks ${list(kingFirst(t.targets).map(theirs))} at once, a [[fork]].`;
    case "pin":
      return `It catches ${theirs(t.targets[0])} in a [[pin]] against ${theirs(t.targets[1])}.`;
    case "skewer":
      return `It attacks ${theirs(t.targets[0])} with ${theirs(t.targets[1])} behind it, a [[skewer]].`;
    case "discovered":
      return `Moving that piece uncovers an attack on ${list(t.targets.map(theirs))}, a [[discovered]] attack.`;
  }
}

/** "Better was 13…Bg5+, then 14.Kb1 Rf4." */
export function betterLine(moveLabel: string, bestLine: string[], nextLabel: (i: number) => string): string {
  if (bestLine.length === 0) return "";
  const rest = bestLine
    .slice(1, 3)
    .map((s, i) => `${nextLabel(i + 1)}${s}`)
    .join(" ");
  return `Better was ${moveLabel}${bestLine[0]}${rest ? `, then ${rest}` : ""}.`;
}

/**
 * An explanation written to you ("You could have won a pawn", "your opponent was better"), said of
 * a named side instead, for a game that isn't yours (a master game, a game you watched): "White
 * could have won a pawn", "Black was better". `mover` is the side the explanation is about.
 */
export function thirdPerson(text: string, mover: "white" | "black"): string {
  const me = mover === "white" ? "White" : "Black";
  const them = mover === "white" ? "Black" : "White";
  return text
    .replace(/\byour opponent's\b/gi, `${them}'s`)
    .replace(/\byour opponent\b/gi, them)
    .replace(/\byou were\b/gi, `${me} was`)
    .replace(/\byou(?:'re| are)\b/gi, `${me} is`)
    .replace(/\byou have\b/gi, `${me} has`)
    .replace(/\byou(?:'ve)\b/gi, `${me} has`)
    .replace(/\byours\b/gi, `${me}'s`)
    .replace(/\byour\b/gi, `${me}'s`)
    .replace(/\byou\b/gi, me);
}

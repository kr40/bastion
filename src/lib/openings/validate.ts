import { Chess } from "chessops/chess";
import { parseFen } from "chessops/fen";
import { materialBalance } from "@/lib/analysis/motifs";
import { START_FEN, gameEnd, replaySan, sideToMove } from "@/lib/chess/position";
import type { Color } from "@/lib/chess/types";
import type { Chapter, Opening } from "./types";

/**
 * Rules every lesson must pass (PLAN.md 6.2). Structural checks need no
 * engine; engine checks are in validate-engine.ts.
 */

export interface Problem {
  where: string;
  message: string;
}

export interface ChapterPositions {
  fens: string[]; // start + after each move
  ucis: string[];
}

export function chapterPositions(c: Chapter): ChapterPositions {
  const played = replaySan(START_FEN, c.line.map((s) => s.san));
  return { fens: [START_FEN, ...played.map((p) => p.fen)], ucis: played.map((p) => p.uci) };
}

export const moverAt = (fens: string[], i: number): Color => sideToMove(fens[i]);

export function structuralProblems(openings: Opening[]): Problem[] {
  const problems: Problem[] = [];
  const slugs = new Set<string>();
  for (const o of openings) {
    const at = (m: string, ch?: string) => problems.push({ where: `${o.slug}${ch ? `/${ch}` : ""}`, message: m });
    if (slugs.has(o.slug)) at("duplicate slug");
    slugs.add(o.slug);
    if (o.chapters.length === 0) at("no chapters");
    try {
      replaySan(START_FEN, o.tabiya);
    } catch (e) {
      at(`tabiya: ${(e as Error).message}`);
    }
    if (o.category === "gambit" && !o.gambit) at("gambit without gambit details");
    if (o.category === "trap" && !o.trap) at("trap without trap details");
    if ((o.category === "gambit" || o.category === "trap") && !o.risk) at("missing risk label");
    if (o.category === "gambit") {
      const sides = new Set(o.chapters.map((c) => c.side));
      if (sides.size < 2) at("a gambit must be preparable from both sides");
    }
    if (o.category === "trap" && !(o.chapters.some((c) => c.kind === "spring") && o.chapters.some((c) => c.kind === "avoid"))) {
      at("a trap needs a spring and an avoid chapter");
    }
    const ids = new Set<string>();
    for (const c of o.chapters) {
      const here = (m: string) => at(m, c.id);
      if (ids.has(c.id)) here("duplicate chapter id");
      ids.add(c.id);
      let pos: ChapterPositions;
      try {
        pos = chapterPositions(c);
      } catch (e) {
        here((e as Error).message);
        continue;
      }
      if (c.known < 0 || c.known >= c.line.length) here("known must leave at least one move to play");
      const learnerMoves = c.line.map((_, i) => i).filter((i) => i >= c.known && moverAt(pos.fens, i) === c.side);
      if (learnerMoves.length === 0) here("the learner never gets to move");
      c.line.forEach((s, i) => {
        if (!s.why.trim()) here(`move ${i + 1} (${s.san}) has no explanation`);
        if (s.mistake && moverAt(pos.fens, i) === c.side) here(`move ${s.san}: 'mistake' is only for the opponent's moves`);
      });
      const final = pos.fens.at(-1)!;
      if (c.claim === "mate") {
        const end = gameEnd(final);
        if (end?.kind !== "checkmate" || end.winner !== c.side) here("claims mate, but the line doesn't end in mate for the learner");
      }
      if (c.claim === "material") {
        const start = Chess.fromSetup(parseFen(pos.fens[0]).unwrap()).unwrap();
        const end = Chess.fromSetup(parseFen(final).unwrap()).unwrap();
        const gain = materialBalance(end, c.side) - materialBalance(start, c.side);
        // "Wins material" means at least two pawns' worth net, e.g. a knight for a pawn.
        if (gain < 2) here(`claims to win material, but the learner is only ${gain} ahead at the end`);
      }
      if ((c.kind === "spring" || c.kind === "avoid") && o.category !== "trap") here("spring/avoid chapters belong to traps");
      if (c.kind === "spring" && !c.line.some((s) => s.mistake)) here("a spring chapter needs the opponent's mistake marked");
    }
  }
  return problems;
}

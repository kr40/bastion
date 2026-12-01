import type { BoardArrow, Color, MoveClass } from "@/lib/chess/types";
import { tuesdayGameFinalFen, tuesdayGamePlies } from "./tuesday-game";

export interface KeyMoment {
  /** Index into plies of the move being discussed. */
  ply: number;
  kind: MoveClass;
  title: string;
  /** What went wrong, in plain words. Every claim here was checked against the engine and the board. */
  explanation: string;
  better: string;
  /** Extra arrows: threats or ideas, in addition to the played and better moves. */
  arrows?: BoardArrow[];
}

export interface SampleGame {
  id: string;
  site: "Lichess" | "Chess.com";
  playedOn: string;
  dayLabel: string;
  timeControl: string;
  you: { color: Color; rating: number };
  opponent: { name: string; rating: number };
  result: "win" | "loss" | "draw";
  ending: string;
  opening: { name: string; eco: string };
  story: string;
  wentWell: string;
  plies: typeof tuesdayGamePlies;
  finalFen: string;
  moments: KeyMoment[];
}

export const tuesdayGame: SampleGame = {
  id: "rookpusher-tue",
  site: "Lichess",
  playedOn: "2026-11-17",
  dayLabel: "Tuesday",
  timeControl: "Rapid 10+0",
  you: { color: "black", rating: 1012 },
  opponent: { name: "rookpusher_88", rating: 1047 },
  result: "loss",
  ending: "Checkmate on move 16",
  opening: { name: "Two Knights Defense, Fried Liver Attack", eco: "C57" },
  story:
    "You walked into the Fried Liver Attack on move 6, then fought back and were level again by move 13. One rook move let White's queen in, and the game ended three moves later.",
  wentWell: "Moves 9 to 12 were all accurate, and 12…Rf8 put your rook on the open file.",
  plies: tuesdayGamePlies,
  finalFen: tuesdayGameFinalFen,
  moments: [
    {
      ply: 9,
      kind: "inaccuracy",
      title: "You left the book",
      explanation:
        "Taking back with the knight lets White sacrifice on f7. This is the Fried Liver Attack, and it drags your king into the middle of the board.",
      better: "The book move 5…Na5 attacks the bishop on c4 instead.",
      arrows: [{ from: "g5", to: "f7", tone: "bad" }],
    },
    {
      ply: 25,
      kind: "blunder",
      title: "The turning point",
      explanation:
        "Your rook chased the queen, but the queen simply took your e5 pawn with check. Only your king guarded that pawn, and White's d4 pawn guards e5, so your king couldn't take back.",
      better: "13…Bg5+ first. The check makes White's king step aside, and then …Rf4 hits the queen with gain of time.",
      arrows: [{ from: "e4", to: "e5", tone: "bad" }],
    },
    {
      ply: 29,
      kind: "mistake",
      title: "The last chance",
      explanation:
        "Taking the knight opened the diagonal to your king, and 16.Bb5 was checkmate. The c6 pawn was the only thing blocking the bishop.",
      better: "You were already in trouble, but 15…Rf6 kept the c6 pawn in place and the game going.",
      arrows: [{ from: "c4", to: "b5", tone: "bad" }],
    },
  ],
};

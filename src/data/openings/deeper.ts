import type { Chapter, LineStep, Opening } from "@/lib/openings/types";
import { line } from "./helpers";

/**
 * The depth pass (23 November 2026): the openings the owner meets most go further than their first
 * lesson did. Each chapter here starts where an existing chapter stops (its moves are shown as known)
 * and carries the line on into the middlegame, to the point where a plan can be named. Every
 * continuation was probed with the engine and passes the validator.
 */

/** A chapter that continues another: the first chapter's whole line is the known part. */
function deeper(o: Opening, from: string, c: Omit<Chapter, "line" | "known" | "side" | "kind"> & { more: LineStep[] }): Chapter {
  const base = o.chapters.find((x) => x.id === from);
  if (!base) throw new Error(`${o.slug} has no chapter "${from}" to continue`);
  const { more, ...rest } = c;
  return { ...rest, kind: base.kind, side: base.side, known: base.line.length, line: [...base.line, ...more] };
}

/** The opening with its deeper chapters added, each placed right after the chapter it continues. */
export function withDepth(o: Opening, extra: (o: Opening) => { after: string; chapter: Chapter }[]): Opening {
  const chapters = [...o.chapters];
  for (const { after, chapter } of extra(o)) {
    const at = chapters.findIndex((c) => c.id === after);
    chapters.splice(at < 0 ? chapters.length : at + 1, 0, chapter);
  }
  return { ...o, chapters };
}

/** Vienna Game, main line: from the castled position to the ending it leads to. */
export const viennaDeeper = (o: Opening) => [
  {
    after: "main-line",
    chapter: deeper(o, "main-line", {
      id: "main-line-deeper",
      title: "Deeper: the main line to move 16",
      intro: "Black's best is to challenge the centre with the knight. A run of forced trades follows, and you come out with the more active queen and nothing to fear.",
      more: line(
        ["Nc6", "Black attacks d4 a second time."],
        ["Nxe4", "Take the strong knight: the d-pawn recaptures and your bishop then wins the pawn back."],
        ["dxe4", "Black recaptures."],
        ["Bxe4", "The pawn is back, with the bishop aimed at h7."],
        ["Nxd4", "Black takes your centre pawn: it looks free."],
        ["Ng5", "It isn't quite: the knight threatens h7 and uncovers the queen on the d-file.", { arrows: [{ from: "f3", to: "g5", tone: "brass" }] }],
        ["Bf5", "Black blocks the bishop's diagonal, the only good defence."],
        ["c3", "Attack the knight, which is also the defender of the bishop on f5."],
        ["Bxg5", "Black gives up the bishop pair to remove your knight."],
        ["Bxg5", "Recapture with tempo on the queen."],
        ["Qxg5", "Black takes: your bishop is gone but so is his defender of d4."],
        ["Qxd4", "Collect the knight."],
        ["Bxe4", "Black trades the last minor pieces."],
        ["Qxe4", "Level material, your queen in the centre and the open f-file for your rook. An easy position to play."],
      ),
      outro: "Remember 12.Ng5: without it Black is simply a pawn up.",
    }),
  },
];

/** Italian Game as White: from h3 to the central break and the trade of dark bishops. */
export const italianDeeper = (o: Opening) => [
  {
    after: "giuoco-piano",
    chapter: deeper(o, "giuoco-piano", {
      id: "giuoco-piano-deeper",
      title: "Deeper: the knight tour and Black's …d5",
      intro: "Your queen's knight goes d2-f1-g3. Black breaks with …d5; you take, and trade the bishop that was aimed at f2.",
      more: line(
        ["h6", "Black keeps your pieces out of g5 too."],
        ["Nbd2", "The knight starts its tour to g3.", { arrows: [{ from: "d2", to: "f1", tone: "brass" }, { from: "f1", to: "g3", tone: "brass" }] }],
        ["Re8", "Black puts the rook behind the e-pawn."],
        ["Nf1", "Second step."],
        ["Be6", "Black offers to trade your Italian bishop."],
        ["Bc2", "Decline: on c2 it backs up e4 and will look at h7 once the centre opens."],
        ["d5", "Black's freeing break."],
        ["exd5", "Take: the e-file opens for your rook and Black's e5 pawn becomes a target."],
        ["Bxd5", "Black recaptures with the bishop."],
        ["Ng3", "The knight arrives, eyeing f5 and h5."],
        ["Qd7", "Black connects the rooks."],
        ["Be3", "Offer to trade the bishop on a7: it is Black's best piece."],
        ["Bxe3", "Black takes."],
        ["Rxe3", "Recapture with the rook: it is ready to double on the e-file, and Nf5 or d4 comes next."],
      ),
      outro: "Nbd2-f1-g3, Bc2, and trade on e3 with the rook: the plan of the slow Italian.",
    }),
  },
];

/** Two Knights with 4.d3, as Black: the two setups White chooses between on move seven. */
export const twoKnightsDeeper = (o: Opening) => [
  {
    after: "quiet",
    chapter: deeper(o, "quiet", {
      id: "quiet-c3",
      title: "Deeper: White plays c3, and you take space",
      intro: "The position is a Ruy Lopez in slow motion, so borrow its plan: chase the bishop with the knight, then …c5 and …Qc7.",
      more: line(
        ["c3", "White prepares d4 and gives the bishop a retreat."],
        ["Na5", "Hit the bishop while it has few squares.", { arrows: [{ from: "c6", to: "a5", tone: "brass" }] }],
        ["Bb5", "The bishop steps aside."],
        ["a6", "Ask it again."],
        ["Ba4", "It retreats along the diagonal."],
        ["c5", "Take space in the centre: this is what the knight move was for."],
        ["Nbd2", "White begins the knight tour to g3."],
        ["Qc7", "Support e5 and connect."],
        ["Nf1", "The knight continues."],
        ["b5", "Gain more space with tempo."],
        ["Bc2", "The bishop is pushed all the way back."],
        ["Nc6", "The knight returns to the centre now that its work is done."],
        ["Ng3", "White's knight arrives."],
        ["Re8", "Put the rook behind the e-pawn."],
        ["h3", "White stops …Bg4."],
        ["Bf8", "Tuck the bishop away: the rook is free and …g6 and …Bg7 can follow. You have more space on the queenside and a solid king."],
      ),
      outro: "…Na5, …c5, …Qc7, …b5: space first, then bring the pieces back.",
    }),
  },
  {
    after: "quiet-c3",
    chapter: deeper(o, "quiet", {
      id: "quiet-a4",
      title: "Deeper: White plays a4, and you trade the bishop",
      intro: "With a4 the bishop has a square on a2, so chasing it gains nothing. Offer a trade on e6 instead and use the open f-file.",
      more: line(
        ["a4", "White makes room for the bishop and holds back …b5."],
        ["Be6", "Offer the trade.", { arrows: [{ from: "c8", to: "e6", tone: "brass" }] }],
        ["Bxe6", "White takes."],
        ["fxe6", "Recapture with the pawn: it covers d5 and f5 and opens the f-file for your rook."],
        ["c3", "White prepares d4."],
        ["Qd7", "Connect the rooks and support the centre."],
        ["Nbd2", "White develops."],
        ["a5", "Fix the queenside so that b4 never comes."],
        ["Nf1", "The knight heads for g3."],
        ["Nh5", "Yours heads for f4, the square in front of his king."],
        ["Be3", "White develops."],
        ["Nf4", "The knight lands. With the f-file behind it, your pieces are pointed at the king."],
      ),
      outro: "The doubled e-pawns are a strength here: they control the centre and open the f-file.",
    }),
  },
];

/** Scotch as Black with …Bc5: the main line after the bishop steps back to b6. */
export const scotchBlackDeeper = (o: Opening) => [
  {
    after: "bc5",
    chapter: deeper(o, "bc5", {
      id: "bc5-deeper",
      title: "Deeper: after Nc2, break with …d5",
      intro: "White retreats the knight to trade your bishop. You let it happen, complete development, and strike in the centre with …d5.",
      more: line(
        ["Nc2", "White uncovers the bishop on e3 against yours."],
        ["d6", "Open the queen's bishop and cover e5."],
        ["Bxb6", "White trades."],
        ["axb6", "Recapture towards the centre: the a-file is open for your rook."],
        ["f4", "White takes space on the kingside."],
        ["Be6", "Challenge the Italian bishop."],
        ["Nd2", "White defends it."],
        ["Bxc4", "Trade it off: f7 and d5 are no longer under its eye."],
        ["Nxc4", "White recaptures."],
        ["Qe6", "Attack the knight and the e4 pawn at once."],
        ["Qd3", "White defends both."],
        ["d5", "The break: White's centre is challenged while his pieces are tied to it. The game is level and yours is the easier side.", { arrows: [{ from: "d6", to: "d5", tone: "brass" }] }],
      ),
      outro: "Trade both of White's bishops, then …d5.",
    }),
  },
];

import type { Chapter, Opening } from "@/lib/openings/types";
import { line } from "./helpers";

/**
 * The traps PLAN-7 still owed (27 November 2026), looked up and checked with the engine. Three are
 * here: the trap of Petrosian against Ree in the English as a lesson of its own, and two chapters added
 * to lessons that exist, the knight sacrifice on d5 against the Najdorf and the Slav's version of the
 * pawn-grab on b5. The Riga Variation and the Dilworth Attack were already chapters of the two Ruy
 * Lopez lessons. Three did not hold up and are not here: see docs/HISTORY.md.
 */

type Steps = Parameters<typeof line>;

/** 1.c4 e5 2.Nc3 Nf6 3.Nf3 Nc6 4.g3 Bb4 5.Nd5 Nxd5 6.cxd5. */
const FOUR_KNIGHTS_ND5: Steps = [
  ["c4", "The English."],
  ["e5", "Black takes the centre: a Sicilian with colours reversed."],
  ["Nc3", "Develop, with an eye on d5."],
  ["Nf6", "Black develops."],
  ["Nf3", "Attack e5."],
  ["Nc6", "Black defends it. This is the Four Knights."],
  ["g3", "The bishop is going to g2."],
  ["Bb4", "Black threatens to take on c3 and double your pawns."],
  ["Nd5", "Step out of it. The knight attacks the bishop and stands on the square the English is played for.", { arrows: [{ from: "c3", to: "d5", tone: "brass" }] }],
  ["Nxd5", "Black trades."],
  ["cxd5", "Take back. The pawn now attacks the knight on c6."],
];

export const petrosianRee: Opening = {
  slug: "petrosian-ree-trap",
  name: "The Petrosian trap in the English",
  category: "trap",
  side: "white",
  style: "Eight moves: Black counter-attacks instead of moving the knight",
  difficulty: 2,
  theory: "Light",
  risk: "Sound",
  idea:
    "In the English Four Knights you answer …Bb4 with Nd5, and after the knights are traded your pawn attacks the knight on c6. If Black hits your knight back with …e4 instead of moving his own, both knights go, and then Qb3 attacks the bishop on b4 while your pawn on c6 is about to take a second piece. Petrosian won a game against Ree this way in 1971, and Black resigned on move eight.",
  plans: {
    you: ["5.Nd5: do not let Black double your pawns", "Take back on d5 with the c-pawn, so that it attacks c6", "After …e4: take on c6 first, then Qb3"],
    them: ["Move the knight: 6…Nd4 is the right answer", "Trade it on f3 or d4 and castle", "Do not count attackers when two of your pieces hang at once"],
  },
  tabiya: ["c4", "e5", "Nc3", "Nf6", "Nf3", "Nc6", "g3", "Bb4", "Nd5"],
  trap: {
    springs: "white",
    bait: "5.Nd5 and 6.cxd5: your knight on f3 looks as easy to hit as Black's on c6",
    punish: "6…e4? 7.dxc6 exf3 8.Qb3!, and the bishop on b4 and the pawn on b7 cannot both be saved.",
  },
  chapters: [
    {
      id: "spring",
      title: "Spring it",
      kind: "spring",
      side: "white",
      intro: "Every move of yours is the normal one. The trap is Black's sixth move: it looks like a clever in-between move and it loses a piece.",
      known: 8,
      claim: "material",
      line: line(
        ...FOUR_KNIGHTS_ND5,
        ["e4", "Black attacks your knight instead of moving his own.", { mistake: true }],
        ["dxc6", "Take first. You are a knight up for a moment."],
        ["exf3", "Black takes yours. The pieces are level again, but your pawn is on c6."],
        ["Qb3", "The point. The queen attacks the bishop, and the pawn will take on b7 next.", { arrows: [{ from: "b3", to: "b4", tone: "brass" }, { from: "c6", to: "b7", tone: "brass" }], hint: "Which black piece has nothing guarding it?" }],
        ["Qe7", "Black guards the bishop."],
        ["a3", "Ask the bishop to move. Whatever it does, the pawn takes on b7 next."],
        ["Bc5", "The bishop steps back."],
        ["cxb7", "The pawn takes, and attacks the rook and the bishop."],
        ["Bxb7", "Black has to take."],
        ["Qxb7", "And the queen takes the bishop. You are a piece up."],
        ["O-O", "Black castles."],
        ["Qxf3", "Take the last pawn and bring the queen home."],
      ),
      outro: "Nd5, cxd5, and if …e4: dxc6 and Qb3. In the game Black resigned as soon as the queen came to b3.",
    },
    {
      id: "avoid",
      title: "Avoid it",
      kind: "avoid",
      side: "black",
      intro: "When your knight is attacked by a pawn, move it. Here it has a fine square in the middle, and the game is level.",
      known: 11,
      line: line(
        ...FOUR_KNIGHTS_ND5,
        ["Nd4", "Step into the centre. The knight is safe and offers a trade.", { arrows: [{ from: "c6", to: "d4", tone: "brass" }] }],
        ["Nxd4", "White trades."],
        ["exd4", "Take back. Your pawn on d4 cramps White a little."],
        ["Qc2", "White attacks c7."],
        ["Qe7", "Guard it, and look down the e-file at e2."],
        ["Bg2", "White finishes the fianchetto."],
        ["Bc5", "The bishop goes back to guard d4."],
        ["O-O", "White castles."],
        ["O-O", "And so do you."],
        ["e3", "White challenges your pawn."],
        ["d6", "Open the other bishop. The game is level."],
      ),
      outro: "6…Nd4. One attacked piece is a nuisance; two attacked pieces lose one of them.",
    },
  ],
};

/** Added to the Najdorf lesson: the pattern from White's side. */
export const najdorfNd5More: Chapter[] = [
  {
    id: "nd5-sacrifice",
    title: "The knight sacrifice on d5",
    kind: "face",
    side: "white",
    intro: "The pattern every Najdorf player must know, shown from White's side. When Black leaves the king on e8 with your rook on e1, a knight can be given on d5 to open the e-file.",
    known: 10,
    line: line(
      ["e4", "Take the centre."],
      ["c5", "The Sicilian."],
      ["Nf3", "Develop."],
      ["d6", "Black prepares …Nf6."],
      ["d4", "Open the game."],
      ["cxd4", "Black trades."],
      ["Nxd4", "The knight takes its central square."],
      ["Nf6", "Black attacks e4."],
      ["Nc3", "Guard it."],
      ["a6", "The Najdorf."],
      ["Bc4", "Fischer's move: the bishop looks at e6 and f7."],
      ["e6", "Black shuts the diagonal."],
      ["Bb3", "Step back before …b5 comes."],
      ["b5", "Black gains space."],
      ["O-O", "Castle."],
      ["Bb7", "Black develops the bishop before the king is safe."],
      ["Re1", "The rook faces the king on e8. Only the pawn on e6 is in the way."],
      ["Nbd7", "Another developing move, and still the king has not moved."],
      ["Bg5", "Pin the knight that guards d5."],
      ["Qb6", "Black attacks your knight on d4."],
      ["a4", "Hit the pawn on b5 first, to drive it forward."],
      ["b4", "Black attacks the knight on c3."],
      ["Nd5", "The sacrifice. If Black takes, the e-file opens with check.", { arrows: [{ from: "c3", to: "d5", tone: "brass" }, { from: "e1", to: "e8", tone: "brass" }], hint: "Do not move the knight back." }],
      ["exd5", "Black takes it."],
      ["exd5+", "Check from the rook. The pawn on d5 also shuts the bishop on b7 out of the game."],
      ["Ne5", "Black blocks."],
      ["a5", "Push the queen away from the defence."],
      ["Qc5", "The queen stays as close as it can."],
      ["Be3", "The bishop lines up against the queen. Black's king is stuck in the middle, the knight on e5 is pinned, and f4 will win it back.", { arrows: [{ from: "g5", to: "e3", tone: "brass" }] }],
    ),
    outro: "As Black: play …Be7 and castle before …Bb7 and …Nbd7. As White: when the king is still on e8 and your rook is on e1, look at Nd5.",
  },
];

/** Added to the lesson on the b5 trap in the Queen's Gambit Accepted: the same idea in the Slav. */
export const slavPawnGrabMore: Chapter[] = [
  {
    id: "slav",
    title: "The same idea in the Slav",
    kind: "face",
    side: "white",
    intro: "In the Slav Black also takes on c4 and tries to keep the pawn with …b5. The cure is the same, a4, and if Black guards b5 with …a6 you win material on the a-file.",
    known: 6,
    line: line(
      ["d4", "Take the centre."],
      ["d5", "Black matches it."],
      ["c4", "The Queen's Gambit."],
      ["c6", "The Slav."],
      ["Nc3", "Develop."],
      ["dxc4", "Black takes the pawn."],
      ["e3", "Open the bishop: it attacks c4."],
      ["b5", "Black tries to keep the pawn."],
      ["a4", "Hit the pawn that guards c4.", { arrows: [{ from: "a2", to: "a4", tone: "brass" }] }],
      ["a6", "The natural move, and the wrong one. Black had to push on with …b4."],
      ["axb5", "Take. If Black takes back with the a-pawn, the rook on a8 is lost at once."],
      ["cxb5", "Black takes with the c-pawn."],
      ["Nxb5", "Take the pawn anyway. The a-pawn is pinned to the rook.", { arrows: [{ from: "a1", to: "a8", tone: "brass" }], hint: "The pawn on a6 cannot really take." }],
      ["axb5", "Black takes the knight."],
      ["Rxa8", "And you take the rook."],
      ["Bb7", "Black attacks your rook."],
      ["Ra1", "Come home. You have a rook for a knight, and the pawn on c4 will fall too."],
    ),
    outro: "…b5 to hold the c4 pawn is met by a4 in the Queen's Gambit Accepted and in the Slav alike. Black's only good answer here was 5…b4.",
  },
];

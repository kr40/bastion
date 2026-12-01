import type { Chapter } from "@/lib/openings/types";
import { line } from "./helpers";

/**
 * PLAN-7, step 1: the lines of the London System that the lesson did not have.
 * The lesson's own two chapters (against …d5, and against a fianchetto) stay
 * first; these follow them.
 */

type Steps = Parameters<typeof line>;

/** 1.d4 d5 2.Bf4 Nf6 3.e3. */
const LONDON: Steps = [
  ["d4", "Take the centre with the queen's pawn."],
  ["d5", "Black does the same."],
  ["Bf4", "The London bishop comes out before e3."],
  ["Nf6", "Black develops."],
  ["e3", "Support d4 and open the way for your other bishop."],
];

/** To Black's queen sortie: 3…c5 4.c3 Nc6 5.Nd2 Qb6 6.Qb3. */
const QB6: Steps = [
  ...LONDON,
  ["c5", "Black hits your centre at once."],
  ["c3", "Keep d4 solid."],
  ["Nc6", "More pressure on d4."],
  ["Nd2", "Develop, and leave c3 to the pawn."],
  ["Qb6", "The move every London player has to be ready for: the queen attacks b2, which your bishop left behind."],
  ["Qb3", "Meet the queen with yours. b2 is guarded, and you are happy to trade.", { arrows: [{ from: "d1", to: "b3", tone: "brass" }] }],
];

/** The Dutch met by the London: 1.d4 f5 2.Bf4 Nf6 3.e3. */
const DUTCH: Steps = [
  ["d4", "Take the centre."],
  ["f5", "The Dutch Defence: Black fights for e4 with the f-pawn."],
  ["Bf4", "Your usual bishop. Against the Dutch it has an extra point: e5 is a square Black has given up."],
  ["Nf6", "Black develops."],
  ["e3", "Your usual pawn."],
];

export const londonMore: Chapter[] = [
  {
    id: "qb6",
    title: "Against …c5 and …Qb6: trade the queens",
    kind: "main",
    side: "white",
    intro:
      "The London bishop leaves b2 without a defender, and …Qb6 is how Black tries to use it. The answer is always the same: Qb3. If Black trades queens, you take back with the a-pawn and your rook has an open file for the rest of the game.",
    known: 10,
    line: line(
      ...QB6,
      ["Qxb3", "Black trades."],
      ["axb3", "Take with the a-pawn. The doubled pawns do not matter: your rook on a1 now looks straight down an open file.", { arrows: [{ from: "a1", to: "a7", tone: "brass" }] }],
      ["cxd4", "Black trades in the centre."],
      ["exd4", "Take back toward the centre, and open the e-file."],
      ["Bf5", "Black develops the bishop."],
      ["Ngf3", "Develop."],
      ["e6", "Black opens the other bishop."],
      ["b4", "The front b-pawn marches. It gains space and threatens b5, driving the knight from c6.", { arrows: [{ from: "b3", to: "b4", tone: "brass" }] }],
    ),
    outro:
      "An ending where you have the easier game: the open a-file, a queenside that is moving, and a bishop on f4 that looks at c7 and b8. Typical next moves: b5, Nb3, and Bb5 or Be2.",
  },
  {
    id: "qb6-c4",
    title: "Against …c5 and …Qb6: Black pushes …c4",
    kind: "main",
    side: "white",
    intro:
      "Black may not trade on b3 but push the c-pawn, driving your queen away with gain of space. Step back to c2 and strike in the centre with e4: the pawn on c4 can no longer attack your d4, so your centre is free to move.",
    known: 11,
    line: line(
      ...QB6,
      ["c4", "Black gains space and attacks the queen."],
      ["Qc2", "Step back, with an eye on f5. (If Black now plays …Bf5, Qxf5 wins the bishop: after …Qxb2 your queen returns to b1.)"],
      ["g6", "Black prepares …Bf5 properly."],
      ["e4", "Strike in the centre. With …c4 played, nothing attacks d4 any more.", { arrows: [{ from: "e3", to: "e4", tone: "brass" }] }],
      ["dxe4", "Black takes."],
      ["Nxc4", "Take the c-pawn, with tempo on the queen."],
      ["Qd8", "The queen goes home."],
      ["Ne3", "The knight stops on e3, where it guards d5 and f5."],
    ),
    outro:
      "Material is level. Black's pawn on e4 stands alone, far from its friends, and Black's queen has spent three moves going nowhere. Typical next moves: Bc4, Ne2 and castle; f3 later trades the e4 pawn off and opens the f-file.",
  },
  {
    id: "bf5",
    title: "Against the copycat …Bf5: c4 and Qb3",
    kind: "main",
    side: "white",
    intro:
      "Some players answer the London with a London of their own and put the bishop on f5. Then it is Black's b7 pawn that has lost its defender. Leave your usual set-up for once: play c4 and bring the queen to b3.",
    known: 5,
    line: line(
      ...LONDON,
      ["Bf5", "Black copies you."],
      ["c4", "Not c3 this time. The pawn attacks d5 and opens the way for the queen.", { arrows: [{ from: "c2", to: "c4", tone: "brass" }] }],
      ["e6", "Black supports d5."],
      ["Nc3", "More pressure on d5."],
      ["c6", "Black supports it again."],
      ["Qb3", "The point: b7 is attacked, and the bishop that guarded it is on f5.", { arrows: [{ from: "b3", to: "b7", tone: "brass" }] }],
      ["Qb6", "Black defends with the queen and offers a trade."],
      ["c5", "Push, with tempo on the queen. The pawn takes space on the queenside for good."],
      ["Qxb3", "Black trades."],
      ["axb3", "Take with the a-pawn, opening the file for your rook."],
      ["Nbd7", "Black develops."],
      ["b4", "The pawns roll. b5 is next.", { arrows: [{ from: "b4", to: "b5", tone: "brass" }] }],
    ),
    outro:
      "You own the queenside: pawns on b4 and c5, an open a-file, and b5 to come. Black has to find play in the centre with …e5, and your bishop on f4 is watching that square. Typical next moves: b5, Nf3 and h3.",
  },
  {
    id: "bd6",
    title: "Against …Bd6: keep the bishop and build the pyramid",
    kind: "main",
    side: "white",
    intro:
      "Black offers to trade your London bishop with …Bd6. Step back to g3: if Black takes there, your h-pawn takes back and the h-file opens. Then the classic plan: a knight on e5 with the f-pawn behind it.",
    known: 6,
    line: line(
      ...LONDON,
      ["e6", "Black opens the dark-squared bishop."],
      ["Nf3", "Develop and watch e5."],
      ["Bd6", "Black offers to trade your good bishop."],
      ["Bg3", "Keep it. If Black takes on g3, recapture with the h-pawn and the h-file opens for your rook.", { arrows: [{ from: "f4", to: "g3", tone: "brass" }] }],
      ["O-O", "Black castles."],
      ["Nbd2", "Develop."],
      ["c5", "Black hits your centre."],
      ["c3", "Keep d4 solid."],
      ["Nc6", "More pressure on d4."],
      ["Bd3", "The bishop aims at Black's king."],
      ["b6", "Black prepares …Bb7."],
      ["Ne5", "The knight takes its outpost.", { arrows: [{ from: "f3", to: "e5", tone: "brass" }] }],
      ["Bb7", "Black develops."],
      ["f4", "Support the knight. Pawns on c3, d4, e3 and f4 with a knight on top: London players call it the pyramid."],
    ),
    outro:
      "Your pieces point at Black's king. Typical next moves: Qf3 and Qh3, castle, and the bishop on g3 can come to h4. If Black takes the knight on e5, take back with the f-pawn and the f-file opens too.",
  },
  {
    id: "h4",
    title: "The h4 attack on a fianchetto",
    kind: "main",
    side: "white",
    intro:
      "The lesson's quiet line against …g6 puts the bishop on e2 and plays h3. This is the aggressive one: push the h-pawn at once. If Black lets it reach h5, the h-file opens against the king. If Black stops it with …h5, the square g5 is yours for a knight.",
    known: 4,
    line: line(
      ["d4", "Take the centre."],
      ["Nf6", "A flexible reply."],
      ["Bf4", "The London bishop comes out first, as always."],
      ["g6", "Black prepares to put the bishop on g7."],
      ["e3", "Your usual pawn."],
      ["Bg7", "The bishop takes the long diagonal."],
      ["h4", "The attack: h5 is coming, to open the file in front of your rook.", { arrows: [{ from: "h2", to: "h4", tone: "brass" }, { from: "h4", to: "h5", tone: "brass" }] }],
      ["h5", "Black stops the pawn. The price is the square g5."],
      ["Nf3", "Develop. The knight can go to g5, where no pawn can chase it now.", { arrows: [{ from: "f3", to: "g5", tone: "brass" }] }],
      ["d6", "Black prepares …e5."],
      ["Be2", "Develop."],
      ["O-O", "Black castles."],
      ["Nc3", "The knight comes to c3 here, not d2: you are going to castle on the other side."],
      ["Nbd7", "Black develops."],
      ["Qd2", "Connect, and get ready to castle long."],
    ),
    outro:
      "Castle long next. Then Ng5, and Bh6 to trade the bishop that guards Black's king. With the kings on opposite sides the game is a race, and yours has started.",
  },
  {
    id: "dutch",
    title: "Against the Dutch: the classical set-up",
    kind: "main",
    side: "white",
    intro:
      "Against the Dutch your set-up stays the same, with one change: the c-pawn goes to c4, not c3. Black's f-pawn has left e5 without a guard, and your bishop on f4 already looks at it.",
    known: 5,
    line: line(
      ...DUTCH,
      ["e6", "The Classical Dutch: …e6, …Be7 and …d6."],
      ["Nf3", "Develop and watch e5."],
      ["Be7", "Black develops."],
      ["h3", "A home for the bishop on h2, in case of …Nh5."],
      ["O-O", "Black castles."],
      ["c4", "More space than c3. Against the Dutch you want the queenside.", { arrows: [{ from: "c2", to: "c4", tone: "brass" }] }],
      ["d6", "Black prepares …e5."],
      ["Nc3", "Develop, and fight for e4."],
      ["Qe8", "The queen heads for the kingside by way of g6 or h5."],
      ["Be2", "Develop."],
      ["Ne4", "Black takes the square the Dutch is played for."],
      ["O-O", "Castle. If Black trades on c3, the b-pawn takes back and your centre is stronger."],
    ),
    outro:
      "You are fully developed and Black's …e5 is hard to get in. Typical next moves: Qc2 and Rad1, Nd2 to challenge the knight on e4, and b4 to gain space on the queenside.",
  },
  {
    id: "dutch-stonewall",
    title: "Against the Dutch: the Stonewall",
    kind: "main",
    side: "white",
    intro:
      "In the Stonewall Black puts pawns on f5, e6, d5 and c6. It is hard to break, but it leaves a hole on e5 and shuts in the bishop on c8. Your London bishop is already aimed at that hole.",
    known: 5,
    line: line(
      ...DUTCH,
      ["e6", "Black opens the bishop."],
      ["Nf3", "Develop and watch e5."],
      ["d5", "The Stonewall. From now on no black pawn can ever guard e5."],
      ["c4", "Attack the wall from the side."],
      ["c6", "Black completes it."],
      ["Nc3", "Develop."],
      ["Bd6", "Black offers to trade the bishop that guards the dark squares."],
      ["Bd3", "Develop, and let Black take on f4 if they like: the e-pawn takes back and holds e5 for good."],
      ["O-O", "Black castles."],
      ["O-O", "Castle."],
    ),
    outro:
      "Ne5 is next, and nothing can drive the knight away. Black's bishop on c8 is behind its own pawns. Typical next moves: Ne5, Qc2, Rac1 and cxd5 at the right moment to open the c-file.",
  },
  {
    id: "dutch-leningrad",
    title: "Against the Dutch: the h4 attack on the Leningrad",
    kind: "main",
    side: "white",
    intro:
      "When Black adds …g6 to the Dutch, the kingside is full of holes before the king has even arrived. Push the h-pawn. If Black takes it with the knight, you give the rook for it: the queen comes in with check and Black's king never finds a home.",
    known: 5,
    line: line(
      ...DUTCH,
      ["g6", "The Leningrad Dutch."],
      ["h4", "Straight at it: h5 will tear the kingside open.", { arrows: [{ from: "h2", to: "h4", tone: "brass" }] }],
      ["Bg7", "Black develops and ignores the pawn."],
      ["h5", "Offer it."],
      ["Nxh5", "Black takes. It is the natural move, and it is a mistake."],
      ["Rxh5", "Give the rook for the knight. The king's defences go with it.", { arrows: [{ from: "h1", to: "h5", tone: "brass" }] }],
      ["gxh5", "Black takes."],
      ["Qxh5+", "The queen comes in with check."],
      ["Kf8", "The king has lost the right to castle."],
      ["Qxf5+", "A second pawn, with check."],
      ["Kg8", "The king steps back."],
      ["Nc3", "Bring more pieces. You have two pawns for the exchange and an attack that will last."],
      ["e6", "Black attacks the queen."],
      ["Qh5", "Back to h5, still next to the king."],
      ["d6", "Black opens the bishop."],
      ["Nf3", "Every piece joins in. Ng5 is the threat.", { arrows: [{ from: "f3", to: "g5", tone: "brass" }] }],
    ),
    outro:
      "A rook for a knight and two pawns, and Black's king is in the open with no pawns in front of it. Typical next moves: Ng5, Bd3 and castle long to bring the last rook. If Black does not take on h5, play hxg6 and enjoy the open file.",
  },
  {
    id: "b6",
    title: "Against …b6 and …Bb7",
    kind: "main",
    side: "white",
    intro:
      "Black fianchettoes on the queenside and waits. Nothing special is needed: your usual set-up, with h3 to keep the London bishop safe, and a slow build-up toward e4.",
    known: 4,
    line: line(
      ["d4", "Take the centre."],
      ["Nf6", "A flexible reply."],
      ["Bf4", "The London bishop."],
      ["e6", "Black opens the bishop."],
      ["e3", "Your usual pawn."],
      ["b6", "Black prepares …Bb7, where the bishop will watch e4."],
      ["Nf3", "Develop."],
      ["Bb7", "The bishop takes the long diagonal."],
      ["h3", "A home for the bishop on h2, in case of …Nh5."],
      ["Be7", "Black develops."],
      ["Bd3", "The bishop takes its best diagonal."],
      ["O-O", "Black castles."],
      ["O-O", "Castle."],
      ["c5", "Black hits your centre."],
      ["c3", "Keep d4 solid."],
      ["d6", "A small centre: Black keeps the pawns back and stays flexible."],
      ["Nbd2", "Develop."],
      ["Nbd7", "Black develops."],
      ["Qe2", "Support e4, and connect the rooks.", { arrows: [{ from: "e3", to: "e4", tone: "brass" }] }],
    ),
    outro:
      "Next comes e4, and you have the centre. Typical next moves: e4, Rfe1 and Rad1, and a4 to gain space on the queenside.",
  },
  {
    id: "c5-early",
    title: "Against an early …c5 and …Qb6 without …d5",
    kind: "main",
    side: "white",
    intro:
      "When Black has not played …d5, the queen can come to b6 as early as move three. Qb3 is not possible yet, so defend in another way: bring the knight to c3. If the queen takes on b2, Nb5 threatens a fork on c7 and the queen is short of squares.",
    known: 3,
    line: line(
      ["d4", "Take the centre."],
      ["Nf6", "A flexible reply."],
      ["Bf4", "The London bishop."],
      ["c5", "Black attacks d4 at once."],
      ["e3", "Support it."],
      ["Qb6", "The queen attacks b2 before you are ready for Qb3."],
      ["Nc3", "Develop and let b2 go. After …Qxb2 comes Nb5, with the threat of Nc7+.", { arrows: [{ from: "c3", to: "b5", tone: "brass" }, { from: "b5", to: "c7", tone: "brass" }] }],
      ["cxd4", "Black prefers to trade in the centre."],
      ["exd4", "Take back, and open the e-file."],
      ["a6", "Black takes b5 away from your knight, so that the pawn on b2 really is attacked."],
      ["a3", "Now …Qxb2 loses the queen to Na4.", { arrows: [{ from: "c3", to: "a4", tone: "brass" }] }],
      ["d6", "Black develops quietly."],
      ["Nf3", "Develop."],
      ["Nc6", "Black develops."],
      ["Be2", "Develop, and castle next."],
    ),
    outro:
      "You have more space and Black's queen is doing nothing on b6. Typical next moves: castle, d5 to push the knight away, and Be3 to chase the queen.",
  },
];

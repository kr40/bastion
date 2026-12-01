import type { Color } from "@/lib/chess/types";
import type { Chapter, ChapterKind, LineStep } from "@/lib/openings/types";

/**
 * PLAN-10: the last named gambit lines from the measure, each as one short chapter added to the
 * lesson of its opening. As the owner asked for niche things: the main idea, and no more. Every line
 * was tried on the engine first and then run through the validator.
 */

type Step = [san: string, why: string, extra?: Omit<LineStep, "san" | "why">];

const ch = (id: string, title: string, kind: ChapterKind, side: Color, known: number, intro: string, outro: string, steps: Step[]): Chapter => ({
  id,
  title,
  kind,
  side,
  intro,
  known,
  line: steps.map(([san, why, extra]) => ({ san, why, ...extra })),
  outro,
});

/** Added to "Trompowsky Attack". */
export const trompowskyGambitsMore: Chapter[] = [
  ch("vaganian", "The Vaganian Gambit: 2…c5 3.d5 Qb6 4.Nc3", "play", "white", 6,
    "Black attacks b2 as soon as your bishop has left. Let him take it: the queen loses three moves, and you take the centre with e4 and f4.",
    "Nc3, Bd2, e4, f4. A pawn for a big centre and a lead in development.", [
      ["d4", "Take the centre."],
      ["Nf6", "Black develops."],
      ["Bg5", "The Trompowsky."],
      ["c5", "Black hits d4."],
      ["d5", "Push past."],
      ["Qb6", "The queen attacks b2."],
      ["Nc3", "Develop, and leave the pawn.", { arrows: [{ from: "b1", to: "c3", tone: "brass" }] }],
      ["Qxb2", "Black takes it."],
      ["Bd2", "Guard the knight. Now Rb1 would trap the queen."],
      ["Qb6", "The queen comes back out."],
      ["e4", "Take the centre."],
      ["d6", "Black holds e5."],
      ["f4", "A broad centre. Black's queen has moved three times and his pieces are at home."],
    ]),
  ch("raptor", "The Raptor: 2…Ne4 3.h4", "play", "white", 4,
    "The knight attacks your bishop. Do not move it: guard it with the h-pawn, and if Black takes, the h-file opens for your rook.",
    "h4, Nd2, hxg5. The h-file is open and Black cannot castle short in comfort.", [
      ["d4", "Take the centre."],
      ["Nf6", "Black develops."],
      ["Bg5", "The Trompowsky."],
      ["Ne4", "The knight attacks the bishop."],
      ["h4", "Guard it with a pawn.", { arrows: [{ from: "h2", to: "h4", tone: "brass" }] }],
      ["d5", "Black takes the centre."],
      ["Nd2", "Offer to trade the strong knight."],
      ["Nxg5", "Black takes the bishop."],
      ["hxg5", "Take back. The h-file is yours."],
      ["e5", "Black strikes in the centre."],
      ["dxe5", "Take."],
      ["Qxg5", "Black wins the pawn back."],
      ["Ngf3", "Develop with a gain of time on the queen."],
    ]),
];

/** Added to "Dutch Defence: the Classical, and the anti-Dutch lines". */
export const dutchGambitsMore: Chapter[] = [
  ch("krejcik", "The Krejcik Gambit: 2.g4", "face", "black", 3,
    "White offers the g-pawn to break up your king's side. The engine's answer is not to take it: put a pawn in the centre and let the g-pawn run past.",
    "…d5, …c5, …Nc6. White's g-pawn has run to g5 and left holes behind it.", [
      ["d4", "White takes the centre."],
      ["f5", "The Dutch."],
      ["g4", "The Krejcik Gambit."],
      ["d5", "Decline. The pawn guards e4 and opens the bishop, which now guards f5 too.", { arrows: [{ from: "d7", to: "d5", tone: "brass" }] }],
      ["g5", "The pawn runs past."],
      ["c5", "Hit the centre."],
      ["e3", "White holds d4."],
      ["Nc6", "Develop. White has no safe home for his king on the king's side."],
    ]),
  ch("korchnoi", "The Korchnoi Attack: 2.h3", "face", "black", 3,
    "White prepares g4 with the h-pawn behind it, so that taking opens the h-file. Develop, and when g4 comes, take both pawns.",
    "…Nf6, …fxg4, …Nxg4, …d6. A pawn up; the knight goes back to f6.", [
      ["d4", "White takes the centre."],
      ["f5", "The Dutch."],
      ["h3", "The Korchnoi Attack: g4 is coming."],
      ["Nf6", "Develop."],
      ["g4", "The pawn offer."],
      ["fxg4", "Take it."],
      ["hxg4", "White takes back and opens the h-file."],
      ["Nxg4", "Take again."],
      ["e4", "White takes the centre for the pawn."],
      ["d6", "Open the bishop and cover e5. You are a pawn up."],
    ]),
];

/** Added to "Against 1.d4 without c4". */
export const hubschMore: Chapter[] = [
  ch("hubsch", "The Hübsch Gambit: 3.e4 Nxe4", "face", "black", 5,
    "White offers a Blackmar-Diemer with the knights out. Take with the knight, not the pawn: after the trade he has less to attack with.",
    "…Nxe4, …dxe4, …Nd7, …c5. A pawn up.", [
      ["d4", "White takes the centre."],
      ["d5", "And so do you."],
      ["Nc3", "White develops."],
      ["Nf6", "Develop."],
      ["e4", "The pawn offer."],
      ["Nxe4", "Take with the knight.", { hint: "Take with the piece, so that a pair of knights comes off." }],
      ["Nxe4", "White trades."],
      ["dxe4", "Take back."],
      ["Bf4", "White develops."],
      ["Nd7", "Develop toward f6, to guard e4."],
      ["f3", "White offers a trade to open the f-file."],
      ["c5", "Hit the centre instead of taking. You are a pawn up."],
    ]),
];

/** Added to "Against the Scandinavian". */
export const scandinavianC6More: Chapter[] = [
  ch("c6-gambit", "2…c6: the Scandinavian Gambit", "face", "white", 4,
    "Black offers a pawn for two developed pieces. Take it, and develop with a pin.",
    "dxc6, Nc3, Nf3, Bb5. A pawn up.", [
      ["e4", "Take the centre."],
      ["d5", "The Scandinavian."],
      ["exd5", "Take."],
      ["c6", "Black offers the pawn."],
      ["dxc6", "Take it."],
      ["Nxc6", "Black develops with the recapture."],
      ["Nc3", "Develop."],
      ["Nf6", "Black develops."],
      ["Nf3", "Develop."],
      ["e5", "Black takes the centre."],
      ["Bb5", "Pin the knight that guards e5. You are a pawn up."],
    ]),
];

/** Added to "The Catalan". */
export const catalanB5More: Chapter[] = [
  ch("b5-gambit", "The Open Catalan: Black holds the pawn with …b5", "face", "white", 10,
    "Black takes on c4 and keeps it with …b5. That turns your opening into a gambit. Hit the chain with a4, and jump into e5.",
    "a4, axb5, Ne5, Nc3. Your bishop on g2 looks through to a8, and Black's queen's side is under fire.", [
      ["d4", "Take the centre."],
      ["Nf6", "Black develops."],
      ["c4", "More space."],
      ["e6", "Black opens the bishop."],
      ["g3", "The Catalan."],
      ["d5", "Black takes his share of the centre."],
      ["Bg2", "The bishop takes the long diagonal."],
      ["dxc4", "Black takes."],
      ["Nf3", "Develop."],
      ["b5", "Black holds the pawn."],
      ["a4", "Hit the chain.", { arrows: [{ from: "a2", to: "a4", tone: "brass" }] }],
      ["c6", "Black supports it."],
      ["axb5", "Trade."],
      ["cxb5", "Black takes back, and the long diagonal is open to a8."],
      ["Ne5", "The knight uncovers the bishop. The rook on a8 is attacked.", { arrows: [{ from: "g2", to: "a8", tone: "brass" }] }],
      ["Nd5", "Black blocks the diagonal."],
      ["Nc3", "Attack the blocker. You are a pawn down with every piece in play."],
    ]),
];

/** Added to "Polish Opening (the Sokolsky)". */
export const polishGambitMore: Chapter[] = [
  ch("gambit", "The Polish Gambit: 2…f6 3.e4", "play", "white", 4,
    "Black guards e5 with the f-pawn, which opens the diagonal to his king. You give the b-pawn to put a bishop on c4, where it stops him castling.",
    "e4, Bc4, c3, Nf3. A pawn for a king that cannot castle.", [
      ["b4", "The Polish."],
      ["e5", "Black takes the centre."],
      ["Bb2", "The bishop attacks e5."],
      ["f6", "Black guards it with a pawn."],
      ["e4", "Give the b-pawn. The diagonal from c4 to g8 is worth more.", { dubious: true, arrows: [{ from: "e2", to: "e4", tone: "brass" }] }],
      ["Bxb4", "Black takes."],
      ["Bc4", "The bishop takes the diagonal. Black cannot castle."],
      ["Nc6", "Black develops."],
      ["c3", "Gain a move on the bishop."],
      ["Ba5", "It steps back."],
      ["Nf3", "Develop. Next come castling and d4."],
    ]),
];

/** Added to "Against the Englund Gambit". */
export const zilbermintsMore: Chapter[] = [
  ch("zilbermints", "The Zilbermints Gambit: 3…Nge7", "face", "white", 6,
    "The knight goes round to g6 to win the pawn back. Develop with a pin, and it does not come back.",
    "Nc3, Bg5, Bxe7, Nd5. A pawn up.", [
      ["d4", "Take the centre."],
      ["e5", "The Englund Gambit."],
      ["dxe5", "Take it."],
      ["Nc6", "Black attacks the pawn."],
      ["Nf3", "Guard it."],
      ["Nge7", "The Zilbermints Gambit: the knight heads for g6."],
      ["Nc3", "Develop."],
      ["Ng6", "The knight attacks e5."],
      ["Bg5", "Develop with a gain of time on the queen."],
      ["Be7", "Black blocks."],
      ["Bxe7", "Trade."],
      ["Qxe7", "Black takes back and attacks e5 again."],
      ["Nd5", "Hit the queen. The pawn on e5 stays."],
    ]),
];

/** Added to "Smith-Morra Gambit". */
export const morraDeclinedMore: Chapter[] = [
  ch("declined-d5", "The gambit declined with 3…d5", "face", "white", 6,
    "Black does not take on c3 and strikes in the centre. You get an Alapin Sicilian with an isolated pawn and free development.",
    "exd5, cxd4, Nf3, Be2. The queen on d5 will be chased by Nc3.", [
      ["e4", "Take the centre."],
      ["c5", "The Sicilian."],
      ["d4", "Strike at once."],
      ["cxd4", "Black takes."],
      ["c3", "The Smith-Morra."],
      ["d5", "Black declines."],
      ["exd5", "Take."],
      ["Qxd5", "Black takes back with the queen."],
      ["cxd4", "Take the pawn back."],
      ["Nc6", "Black attacks d4."],
      ["Nf3", "Guard it."],
      ["Bg4", "Black pins the guard."],
      ["Be2", "Break the pin. Nc3 comes next, with a gain of time on the queen."],
    ]),
];

/** Added to "Against the odd defences". */
export const oddDefencesMore: Chapter[] = [
  ch("balogh", "1.e4 d6 2.d4 f5, the Balogh Defence", "face", "white", 4,
    "A Dutch against the king's pawn. The f-pawn has opened the diagonal to Black's king. Develop, and take back on e4 with pieces.",
    "Nc3, Bd3, and take back on e4 twice. Your bishop on e4 looks at h7 and b7.", [
      ["e4", "Take the centre."],
      ["d6", "Black keeps his options open."],
      ["d4", "The second centre pawn."],
      ["f5", "The Balogh Defence."],
      ["Nc3", "Guard e4 with a piece."],
      ["Nf6", "Black attacks it."],
      ["Bd3", "Guard it again."],
      ["fxe4", "Black takes."],
      ["Nxe4", "Take back."],
      ["Nxe4", "Black trades."],
      ["Bxe4", "Take back with the bishop. It dominates the board, and Qh5+ is in the air."],
    ]),
  ch("fred", "1…f5, the Fred, or Duras Gambit", "face", "white", 2,
    "Black gives the f-pawn on move one. Take it and build the centre.",
    "exf5, d4, Bd3. A pawn up.", [
      ["e4", "Take the centre."],
      ["f5", "The Fred."],
      ["exf5", "Take it."],
      ["Nf6", "Black develops and stops the check on h5."],
      ["d4", "Take the centre."],
      ["d5", "Black takes his share."],
      ["Bd3", "Guard the extra pawn. You are a pawn up."],
    ]),
];

/** Added to "After 2.Nf3 Nc6: the quiet third moves". */
export const thirdMovesMore: Chapter[] = [
  ch("irish", "3.Nxe5, the Irish Gambit", "face", "black", 5,
    "White gives a knight for a pawn and a centre. Its inventor is said to have asked on his deathbed how he could have known it was so bad. Take it, and step the knight out of the way of d4.",
    "…Nxe5 and …Ng6. A piece up.", [
      ["e4", "White takes the centre."],
      ["e5", "And so do you."],
      ["Nf3", "White attacks e5."],
      ["Nc6", "Defend it."],
      ["Nxe5", "The Irish Gambit."],
      ["Nxe5", "Take the knight."],
      ["d4", "White attacks yours."],
      ["Ng6", "Step back to a safe square. You are a piece up for a pawn."],
    ]),
  ch("konstantinopolsky", "3.g3, the Konstantinopolsky Opening", "face", "black", 5,
    "A quiet fianchetto. Develop to the best squares: knight to f6, bishop to c5.",
    "…Nf6, …Bc5, …d6, castle. An easy, level game.", [
      ["e4", "White takes the centre."],
      ["e5", "And so do you."],
      ["Nf3", "White attacks e5."],
      ["Nc6", "Defend it."],
      ["g3", "White prepares the fianchetto."],
      ["Nf6", "Attack e4."],
      ["Nc3", "White guards it."],
      ["Bc5", "The bishop takes its best diagonal."],
      ["Bg2", "White finishes the fianchetto."],
      ["d6", "Guard e5 and open the other bishop."],
      ["O-O", "White castles."],
      ["O-O", "And so do you."],
    ]),
];

/** Added to "Caro-Kann Defense". */
export const caroBayonetMore: Chapter[] = [
  ch("bayonet", "The Advance with 4.g4, the Bayonet", "face", "black", 7,
    "White attacks your bishop at once. Do not go straight back: first make the f-pawn move, so that White's own king's side is weakened too, and then stop the h-pawn.",
    "…Be4, …Bg6, …h5. The bishop is safe, and White's pawns have left holes.", [
      ["e4", "White takes the centre."],
      ["c6", "The Caro-Kann."],
      ["d4", "Two pawns in the centre."],
      ["d5", "Hit e4."],
      ["e5", "The Advance."],
      ["Bf5", "The bishop comes out."],
      ["g4", "The Bayonet."],
      ["Be4", "Attack the rook first, to make f3 come.", { hint: "Go forward before you go back." }],
      ["f3", "White blocks and attacks the bishop."],
      ["Bg6", "Now step back."],
      ["h4", "White threatens to trap the bishop with h5."],
      ["h5", "Stop it. The bishop has h7 if it needs it, and g4 is under fire.", { arrows: [{ from: "h7", to: "h5", tone: "brass" }] }],
    ]),
];

/** Added to "Queen's Indian Defence". */
export const polugaevskyMore: Chapter[] = [
  ch("polugaevsky", "The Polugaevsky Gambit: 7.d5 exd5 8.Nh4", "face", "black", 13,
    "White gives a pawn to pin your d-pawn against the bishop on b7 and bring a knight to f5. Stop the knight with …g6 and develop.",
    "…g6, …Bg7, …h6. A pawn up; White has pressure on d5 for it.", [
      ["d4", "White takes the centre."],
      ["Nf6", "Develop."],
      ["c4", "White takes space."],
      ["e6", "Open the bishop."],
      ["Nf3", "White develops."],
      ["b6", "The Queen's Indian."],
      ["g3", "White fianchettoes too."],
      ["Bb7", "The bishop takes the long diagonal."],
      ["Bg2", "White's bishop faces it."],
      ["c5", "Hit d4."],
      ["d5", "White gives a pawn."],
      ["exd5", "Take it."],
      ["Nh4", "The knight uncovers the bishop and heads for f5."],
      ["g6", "Keep the knight out of f5."],
      ["Nc3", "White attacks d5."],
      ["Bg7", "Develop."],
      ["Bg5", "White pins the knight that guards d5."],
      ["h6", "Ask the bishop."],
      ["Bxf6", "White takes."],
      ["Bxf6", "Take back with a gain of time on the knight. You are a pawn up."],
    ]),
];

/** Added to "1.d4 and 2.c4 against the Indian defences". */
export const grunfeldGambitMore: Chapter[] = [
  ch("grunfeld-gambit", "The Grünfeld with 4.Bf4: Black castles and offers c7", "face", "white", 10,
    "Black castles and leaves the c7 pawn to be won after a trade on d5. It is a real gambit with compensation. The quiet answer is to leave it and develop the rook.",
    "Rc1, dxc5, Nf3. A small, safe edge.", [
      ["d4", "Take the centre."],
      ["Nf6", "Black develops."],
      ["c4", "More space."],
      ["g6", "Black prepares the fianchetto."],
      ["Nc3", "Develop."],
      ["d5", "The Grünfeld."],
      ["Bf4", "The bishop comes out before e3."],
      ["Bg7", "Black finishes the fianchetto."],
      ["e3", "A solid centre."],
      ["O-O", "The Grünfeld Gambit: c7 can be won after cxd5 and Nxd5."],
      ["Rc1", "Decline, and put the rook on the file that will open.", { hint: "Do not win the pawn. Develop the rook." }],
      ["c5", "Black hits the centre."],
      ["dxc5", "Take."],
      ["Be6", "Black develops and attacks c4."],
      ["Nf3", "Develop. You are a pawn up for the moment with a sound position."],
    ]),
];

/** Added to "Against the Ruy Lopez". */
export const gajewskiMore: Chapter[] = [
  ch("gajewski", "The Gajewski Gambit: 10…d5 in the Chigorin", "play", "black", 19,
    "A modern pawn sacrifice in the oldest main line. After …Na5 and Bc2 you strike with …d5 at once, give the e-pawn, and get the two bishops on open diagonals against White's king.",
    "…d5, …e4, …Nxe4, …Bb7. A pawn down with both bishops aimed at the king's side.", [
      ["e4", "White takes the centre."],
      ["e5", "And so do you."],
      ["Nf3", "White attacks e5."],
      ["Nc6", "Defend it."],
      ["Bb5", "The Ruy Lopez."],
      ["a6", "Ask the bishop."],
      ["Ba4", "White keeps it."],
      ["Nf6", "Attack e4."],
      ["O-O", "White castles."],
      ["Be7", "Develop."],
      ["Re1", "White guards e4."],
      ["b5", "Drive the bishop back."],
      ["Bb3", "It looks at f7."],
      ["d6", "Guard e5."],
      ["c3", "White prepares d4."],
      ["O-O", "Castle."],
      ["h3", "White stops …Bg4."],
      ["Na5", "The Chigorin: the knight hunts the bishop."],
      ["Bc2", "The bishop steps back."],
      ["d5", "The Gajewski Gambit.", { arrows: [{ from: "d6", to: "d5", tone: "brass" }] }],
      ["exd5", "White takes."],
      ["e4", "Push past and attack the knight."],
      ["Bxe4", "White takes the pawn."],
      ["Nxe4", "Take the bishop."],
      ["Rxe4", "White takes back."],
      ["Bb7", "The bishop takes the long diagonal with a gain of time on the rook. You will win d5 back."],
    ]),
];

/** Added to "Italian Game". */
export const italianCastleFirstMore: Chapter[] = [
  ch("castle-first", "Castling first: 4.O-O Nf6 5.d3", "main", "white", 6,
    "You can castle before deciding on c3 or d3. It leads to the same quiet Italian, with the rook ready for e1.",
    "Castle, d3, c3, Re1. Then Nbd2 and Nf1, as in the quiet Italian chapters.", [
      ["e4", "Take the centre."],
      ["e5", "Black does the same."],
      ["Nf3", "Attack e5."],
      ["Nc6", "Black defends it."],
      ["Bc4", "The Italian."],
      ["Bc5", "Black develops the same way."],
      ["O-O", "Castle first."],
      ["Nf6", "Black attacks e4."],
      ["d3", "Guard it."],
      ["d6", "Black opens his bishop."],
      ["c3", "Prepare d4 and give the bishop a square on c2."],
      ["a5", "Black takes space and makes room for his bishop on a7."],
      ["Re1", "The rook backs up the centre."],
    ]),
];

/** Added to "Two Knights Defense". */
export const twoKnightsQf3More: Chapter[] = [
  ch("qf3", "The main line with 8.Qf3", "face", "black", 15,
    "In the main line with 5…Na5 White can pin your c-pawn with the queen. Develop and castle: you are a pawn down with every piece coming out with tempo.",
    "…Be7, castle, …h6, …Nd5. The knight on g5 is driven back and yours takes the centre.", [
      ["e4", "White takes the centre."],
      ["e5", "And so do you."],
      ["Nf3", "White attacks e5."],
      ["Nc6", "Defend it."],
      ["Bc4", "The Italian bishop."],
      ["Nf6", "The Two Knights."],
      ["Ng5", "White goes for f7."],
      ["d5", "Block the bishop."],
      ["exd5", "White takes."],
      ["Na5", "The main line: hit the bishop."],
      ["Bb5+", "White checks."],
      ["c6", "Block with a pawn offer."],
      ["dxc6", "White takes."],
      ["bxc6", "Take back with an attack on the bishop."],
      ["Qf3", "White pins the pawn against the rook on a8."],
      ["Be7", "Develop. The bishop on b5 still has to move."],
      ["Bd3", "It steps back."],
      ["O-O", "Castle."],
      ["Nc3", "White develops."],
      ["h6", "Drive the knight back."],
      ["Nge4", "It goes to e4."],
      ["Nd5", "Your knight takes the centre. Next …f5 gains more time."],
    ]),
];

/** Added to "Against the Philidor". */
export const philidorWhiteMore: Chapter[] = [
  ch("lopez-counter", "The Lopez Countergambit: 3.Bc4 f5", "face", "white", 6,
    "If you play 3.Bc4 Black can answer with …f5. Strike in the centre at once: his king's diagonal is open and his e-pawn is under fire.",
    "d4 and Nc3. Black's king cannot castle while your bishop looks at g8.", [
      ["e4", "Take the centre."],
      ["e5", "Black does the same."],
      ["Nf3", "Attack e5."],
      ["d6", "The Philidor."],
      ["Bc4", "The bishop aims at f7."],
      ["f5", "The Lopez Countergambit."],
      ["d4", "Strike in the centre.", { arrows: [{ from: "d2", to: "d4", tone: "brass" }] }],
      ["Nc6", "Black holds e5."],
      ["Nc3", "Develop. Black cannot castle, and Ng5 is coming."],
    ]),
  ch("albin-blackburne", "The Albin-Blackburne Gambit: 3…Bg4 4.dxe5 Nd7", "face", "white", 8,
    "Black pins your knight and gives the pawn. Take it, and break the pin quietly.",
    "exd6 and Be2. A pawn up.", [
      ["e4", "Take the centre."],
      ["e5", "Black does the same."],
      ["Nf3", "Attack e5."],
      ["d6", "The Philidor."],
      ["d4", "Open the centre."],
      ["Bg4", "Black pins the knight."],
      ["dxe5", "Take."],
      ["Nd7", "The gambit: Black develops and does not take back."],
      ["exd6", "Take another."],
      ["Bxd6", "Black takes back with a developing move."],
      ["Be2", "Break the pin. You are a pawn up."],
    ]),
  ch("shirov", "The Shirov Gambit: 5.g4 against the Hanham", "play", "white", 8,
    "A modern idea against the solid Hanham. You give the g-pawn to open the file for your rook and gain two moves on the knight. The engine thinks it is fully sound.",
    "g4, Rg1, Bc4. A pawn for the g-file and the initiative; castle long.", [
      ["e4", "Take the centre."],
      ["e5", "Black does the same."],
      ["Nf3", "Attack e5."],
      ["d6", "The Philidor."],
      ["d4", "Open the centre."],
      ["Nd7", "The Hanham."],
      ["Nc3", "Develop."],
      ["Ngf6", "Black develops."],
      ["g4", "The Shirov Gambit.", { arrows: [{ from: "g2", to: "g4", tone: "brass" }] }],
      ["Nxg4", "Black takes."],
      ["Rg1", "The rook takes the open file and attacks the knight."],
      ["Ngf6", "The knight goes back."],
      ["Bc4", "Aim at f7. Ng5 and Bxf7+ are in the air."],
    ]),
];

/** Added to "Philidor Defence". */
export const philidorBlackMore: Chapter[] = [
  ch("bird-gambit", "The Bird Gambit: 3.d4 exd4 4.c3", "face", "black", 7,
    "A Danish Gambit against the Philidor. Take the pawn and develop both knights before the bishop.",
    "…dxc3, …Nc6, …Nf6. A pawn up.", [
      ["e4", "White takes the centre."],
      ["e5", "And so do you."],
      ["Nf3", "White attacks e5."],
      ["d6", "The Philidor."],
      ["d4", "White opens the centre."],
      ["exd4", "Take."],
      ["c3", "The Bird Gambit."],
      ["dxc3", "Take it."],
      ["Nxc3", "White takes back."],
      ["Nc6", "Develop."],
      ["Bc4", "White aims at f7."],
      ["Nf6", "Develop the knight first; the bishop follows to e7. You are a pawn up."],
    ]),
  ch("morphy-gambit", "The Morphy Gambit: 3.d4 exd4 4.Bc4", "face", "black", 7,
    "White develops the bishop before taking back. Develop too, and let him take the pawn back.",
    "…Nf6, …Be7, castle. A level game.", [
      ["e4", "White takes the centre."],
      ["e5", "And so do you."],
      ["Nf3", "White attacks e5."],
      ["d6", "The Philidor."],
      ["d4", "White opens the centre."],
      ["exd4", "Take."],
      ["Bc4", "The Morphy Gambit."],
      ["Nf6", "Attack e4."],
      ["Qxd4", "White takes the pawn back."],
      ["Be7", "Develop."],
      ["Nc3", "White guards e4."],
      ["O-O", "Castle. Next …Nc6 gains a move on the queen."],
    ]),
];

/** Added to "Against the Scotch". */
export const scotchGambitsBlackMore: Chapter[] = [
  ch("relfsson", "The Relfsson Gambit: 4.Bb5", "face", "black", 7,
    "White pins your knight and does not take back on d4. Develop the bishop to c5, where it guards the pawn, and the knight to e7.",
    "…Bc5 and …Nge7. A pawn up.", [
      ["e4", "White takes the centre."],
      ["e5", "And so do you."],
      ["Nf3", "White attacks e5."],
      ["Nc6", "Defend it."],
      ["d4", "The Scotch."],
      ["exd4", "Take."],
      ["Bb5", "The Relfsson Gambit."],
      ["Bc5", "Guard the pawn with a developing move."],
      ["O-O", "White castles."],
      ["Nge7", "Guard the knight on c6, so that the pin costs nothing. You are a pawn up."],
    ]),
  ch("e5-gambit", "The Alekhine Gambit: 5.e5", "face", "black", 9,
    "After 4…Nf6 White pushes the e-pawn instead of guarding it. Take it; the pin on the e-file is answered by your queen.",
    "…Nxe5 and …Qe7. A pawn up.", [
      ["e4", "White takes the centre."],
      ["e5", "And so do you."],
      ["Nf3", "White attacks e5."],
      ["Nc6", "Defend it."],
      ["d4", "The Scotch."],
      ["exd4", "Take."],
      ["Nxd4", "White takes back."],
      ["Nf6", "Attack e4."],
      ["e5", "The pawn runs at the knight and can be taken."],
      ["Nxe5", "Take it."],
      ["Qe2", "White pins the knight to your king."],
      ["Qe7", "Guard it and unpin. You are a pawn up."],
    ]),
  ch("napoleon", "The Napoleon Gambit: 3…Nxd4 4.Nxd4 exd4 5.Bc4", "face", "black", 9,
    "If you trade knights on d4, White can develop the bishop and leave the pawn. Give a pawn back to gain time on the bishop.",
    "…d5, …Nf6, …Be7. Level material and safe development.", [
      ["e4", "White takes the centre."],
      ["e5", "And so do you."],
      ["Nf3", "White attacks e5."],
      ["Nc6", "Defend it."],
      ["d4", "The Scotch."],
      ["Nxd4", "Trade knights."],
      ["Nxd4", "White takes."],
      ["exd4", "Take back."],
      ["Bc4", "The Napoleon Gambit: White aims at f7 and leaves d4."],
      ["d5", "Give a pawn back to block the bishop."],
      ["Bxd5", "White takes."],
      ["Nf6", "Develop with an attack on the bishop."],
      ["Qxd4", "White takes the other pawn and guards the bishop."],
      ["Be7", "Develop and castle next. Then …Nxd5 trades the bishop and the game is level."],
    ]),
];

import type { StrategyLesson, StrategyStep } from "./strategy";

/**
 * PLAN-10: the pawn structures on Wikipedia's list that had no lesson of their own, and hypermodern
 * play. Lessons to read, with the position shown, as the other structure lessons are. Every position
 * was reached by replaying a real opening line.
 */
const read = (text: string, fen?: string): StrategyStep => (fen ? { kind: "read", text, fen } : { kind: "read", text });

export const PLAN10_STRUCTURES: StrategyLesson[] = [
  {
    id: "botvinnik-setup",
    group: "pawns",
    title: "The Botvinnik set-up: pawns on c4 and e4",
    minutes: 4,
    summary: "Two pawns hold d5 twice, with a bishop on g2 behind them. The price is the square d4.",
    reading: true,
    steps: [
      read("White's pawns on c4, d3 and e4, with the bishop on g2 behind them, are the Botvinnik set-up. The two pawns guard d5 twice over, so a white knight can settle there, and Black can hardly ever free himself with …d5. The price is d4: no white pawn can guard it again.", "r1bq1rk1/ppp1npbp/2np2p1/4p3/2P1P3/2NP2P1/PP2NPBP/R1BQ1RK1 b - - 2 8"),
      read("White develops the king's knight to e2, not f3, so that the f-pawn stays free. Then he chooses a wing: f4 and f5 on the king's side, or Rb1 and b4 on the queen's side. A knight goes to d5 when the moment is right."),
      read("Black's answers mirror White's plans. A knight heads for d4, the hole. The f-pawn goes to f5 first, to fight for e4. Or …a6, …Rb8 and …b5 open the queen's side. The same set-up with colours reversed is common for Black against the English and the Closed Sicilian."),
    ],
  },
  {
    id: "closed-sicilian-formation",
    group: "pawns",
    title: "The Closed Sicilian formation",
    minutes: 4,
    summary: "A closed centre with both bishops on long diagonals: White attacks on the king's side, Black on the queen's.",
    reading: true,
    steps: [
      read("White has pawns on d3, e4, f4 and g3, Black on c5, d6, e6 and g6. Nothing is traded in the centre and both bishops sit on long diagonals. The position is closed, so plans matter more than exact moves.", "r1bq1rk1/pp2npbp/2npp1p1/2p5/4PP2/2NP1NP1/PPP3BP/R1BQ1RK1 w - - 4 9"),
      read("White plays on the king's side, where his pawns point: Be3 and Qd2, then g4 and f5, or h4 and h5. Black plays on the queen's side: …Rb8 and …b5 to b4, driving the knight from c3, and a knight on d4. Black's knight stands on e7, not f6, so that …f5 can answer f5 and the bishop on g7 stays open."),
      read("It is a race, and a slow one. The side that wastes moves on the wrong wing loses it."),
    ],
  },
  {
    id: "benko-structure",
    group: "pawns",
    title: "The Benko structure",
    minutes: 4,
    summary: "A pawn down for two open files and a bishop on g7: pressure that lasts into the ending.",
    reading: true,
    steps: [
      read("Black has given the b-pawn. In return he has the a-file and the b-file half-open for his rooks, a bishop on g7 that looks all the way to b2, and a white king that has had to walk to g2. White has an extra pawn on a2 and nothing else to show for it yet.", "r2q1rk1/3nppbp/3p1np1/2pP4/4P3/2N2NP1/PP3PKP/R1BQ3R w - - 5 12"),
      read("Black's rooks go to a8 and b8 and his queen to a5 or b6. Everything aims at a2 and b2. Trades do not hurt him: with fewer pieces the pressure on the two pawns grows, which is unusual for the side that is a pawn down."),
      read("White has two plans. Break in the centre with e5, while Black's pieces are on the other wing. Or block the queen's side with a4 and a knight on b5, and bring the extra pawn home slowly. Often the best practical choice is to give the pawn back for a quiet position."),
    ],
  },
  {
    id: "nimzo-doubled-pawns",
    group: "pawns",
    title: "The Nimzo-Indian doubled pawns",
    minutes: 4,
    summary: "White has the two bishops and doubled c-pawns. Black keeps the game closed and attacks the pawn on c4.",
    reading: true,
    steps: [
      read("Black has given his bishop for the knight on c3, and White's c-pawns are doubled. White has the two bishops and a broad centre. Black has a target: the front pawn, on c4, can be guarded by pieces only.", "r1bq1rk1/p2p1ppp/1pn1pn2/2p5/2PP4/P1PBP3/4NPPP/R1BQK2R w KQ - 0 9"),
      read("Black's plan against c4 is always the same: …b6 and …Ba6, a knight to a5, a rook to c8. He keeps the centre closed, often with …d6 and …e5, so that White's bishops have no open lines."),
      read("White wants the opposite: to open the position for the bishops. He plays e4 and f4, pushes on the king's side, and does not mind losing the pawn on c4 if the attack arrives first."),
    ],
  },
  {
    id: "scheveningen-centre",
    group: "pawns",
    title: "The Scheveningen centre: pawns on d6 and e6",
    minutes: 4,
    summary: "A small centre with no holes. Black waits behind it and breaks with …d5 or …b5.",
    reading: true,
    steps: [
      read("Black's pawns on d6 and e6 are the small centre of the Scheveningen. They guard c5, d5, e5 and f5, and they leave no hole behind them. White has a pawn on e4, often one on f4, and more space.", "r1bq1rk1/1p2bppp/p1nppn2/8/3NPP2/2N1B3/PPP1B1PP/R2Q1RK1 w - - 0 10"),
      read("White attacks on the king's side: f5 to press on e6, or g4 and g5 to drive the knight from f6. Black's counterplay is on the c-file and with …b5 and …b4 against the knight on c3. His great freeing move is …d5: when it works, the centre opens and his pieces are better placed than White's."),
      read("The rule of thumb for Black: answer an attack on the wing with a blow in the centre. The rule for White: make sure …d5 does not work before you push pawns in front of your king."),
    ],
  },
  {
    id: "dragon-formation",
    group: "pawns",
    title: "The Dragon formation",
    minutes: 4,
    summary: "Pawns on d6, e7 and g6 with the bishop on g7: kings on opposite sides, and a race.",
    reading: true,
    steps: [
      read("Black's pawns on d6, e7 and g6 with the bishop on g7 are the Dragon. The bishop looks down the long diagonal at c3 and b2, and the c-file is half-open for the rooks. White has castled long, with a pawn on f3 to hold e4.", "r1bq1rk1/pp2ppbp/2np1np1/8/3NP3/2N1BP2/PPPQ2PP/2KR1B1R b - - 4 9"),
      read("White's attack is simple and dangerous: h4 and h5 to open the h-file, Bh6 to trade the Dragon bishop, and the queen to h6. Black's attack is against c3 and b2: a rook on c8, a knight to c4 by way of e5, the queen to a5, and very often a rook given for the knight on c3."),
      read("Both attacks are fast, so neither side can afford a defensive move it does not need. Black's most useful one is …h5, which stops the h-pawn in its tracks."),
    ],
  },
  {
    id: "boleslavsky-hole",
    group: "pawns",
    title: "The Boleslavsky hole: why Black plays …e5",
    minutes: 4,
    summary: "Black accepts a hole on d5 and a backward pawn, and gets d4 and f4 in return.",
    reading: true,
    steps: [
      read("For a long time …e5 in the Sicilian was thought a mistake: it leaves a hole on d5 and a backward pawn on d6. Isaac Boleslavsky showed what Black gets for it. The pawn on e5 takes d4 and f4 from White's knights, drives the knight from d4 to a poor square, and gives Black an equal share of the centre.", "r1bq1rk1/pp2bppp/2np1n2/4p3/4P3/1NN5/PPP1BPPP/R1BQ1RK1 w - - 4 9"),
      read("The whole game turns on d5. Black guards it with the knight on f6 and the bishop on e6 and prepares …d5: if that move is played safely, the hole is gone and Black stands well. White tries to win the square first: Bg5 to trade the knight, Nd5, and the f-pawn to f4 or f5 against the bishop on e6."),
      read("The pawn on d6 looks weak and is easy to guard, with the bishop on e7. It is the square in front of it that matters."),
    ],
  },
  {
    id: "boleslavsky-wall",
    group: "pawns",
    title: "The Boleslavsky Wall: pawns on c6 and d6",
    minutes: 4,
    summary: "Against pawns on c4 and e4, Black's pawns on c6 and d6 look weak and hold everything.",
    reading: true,
    steps: [
      read("White has the Maróczy pawns on c4 and e4. Black has traded his e-pawn and stands with pawns on c6 and d6. The pawn on d6 is backward on an open file. It is also guarded with ease, and together the two pawns take b5 and d5 from White's knights.", "rnbqr1k1/pp3pbp/2pp1np1/8/2PNP3/2N2P2/PP2B1PP/R1BQ1RK1 w - - 0 10"),
      read("Behind the wall Black's pieces are active: the bishop on g7, a rook on e8 against e4, a knight on c5 held there by …a5, the queen on b6. He looks for …d5 or …a4 and …a3. White presses on d6 with rooks and a bishop on f4, and keeps his own pawns where they are: every pawn move in front of them gives Black a square."),
    ],
  },
  {
    id: "rauzer-formation",
    group: "pawns",
    title: "The Rauzer formation: c4 and e4 against c6 and e5",
    minutes: 3,
    summary: "The d-pawns are gone. White has a hole on d4 that cannot be covered, and Black's on d6 can.",
    reading: true,
    steps: [
      read("The d-pawns have been traded and the d-file is open. White's pawns stand on c4 and e4, Black's on c6 and e5. Each side has a hole: White on d4, Black on d6. They are not equal. Black's pawn on c6 covers d5 and his pieces cover d6, while nothing of White's can ever cover d4 with a pawn.", "rnb1r1k1/pp3pbp/2p2np1/4p1B1/2P1P3/2N2N2/PP2BPPP/3RK2R w K - 0 11"),
      read("So Black's plan is a knight on d4, by way of e6 or c5 and e6. White's is to trade pieces on the d-file and reach a level ending, or to push c5 and bring a knight to d6 by way of c4. The structure comes most often from the King's Indian and the Old Indian when White takes on e5."),
    ],
  },
  {
    id: "hypermodern-play",
    group: "planning",
    title: "Hypermodern play: the centre from a distance",
    minutes: 5,
    summary: "You do not have to put pawns in the centre to control it. Aim pieces at it, and let the pawns that stand there become targets.",
    reading: true,
    steps: [
      read("The classical rule says: put pawns on e4 and d4. In the 1920s Réti, Nimzowitsch and others showed another way. Control the centre with pieces from the wings, the bishops above all, and let your opponent fill it with pawns. Pawns in the centre are strong while they are guarded and weak when they have to be defended.", "r1bq1rk1/pp2bppp/2n1pn2/2pp4/2P5/1P2PNP1/PB1P1PBP/RN1Q1RK1 b - - 0 8"),
      read("In the position shown White has no pawn beyond the third rank in the centre. Both his bishops aim at it, and the pawn on c4 attacks d5. He will trade on d5 when it suits him and then strike with d4 or e4 at whatever remains. Black's centre is fine for now, and it is also the only thing on the board to attack."),
      read("The openings built on this idea are among the best there are: the Réti and the English for White, and for Black the Alekhine, the Grünfeld, the King's Indian and the Nimzo-Indian. In every one of them the plan has two halves: first restrain the enemy pawns, then hit them. A player who only restrains and never hits is simply short of space."),
    ],
  },
];

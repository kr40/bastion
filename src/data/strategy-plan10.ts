import type { StrategyLesson, StrategyStep } from "./strategy";

/**
 * PLAN-10: the middlegame lessons the measure of 27 November 2026 found missing. Built as the others
 * are: a question the engine agrees with where one move can teach the idea, and a lesson to read with
 * the position shown where none can.
 */
const read = (text: string, fen?: string): StrategyStep => (fen ? { kind: "read", text, fen } : { kind: "read", text });

export const PLAN10_LESSONS: StrategyLesson[] = [
  {
    id: "luft",
    group: "habits",
    title: "An escape square for the king (luft)",
    minutes: 4,
    summary: "One pawn move in front of the castled king ends every back-rank mate before it starts.",
    steps: [
      read("A castled king behind three pawns that have not moved has no square to step to. A rook or queen that reaches the back rank then gives mate, however far ahead you are. The cure costs one move: push the h-pawn or the g-pawn one square, and the king has a way out. Players call that square luft, the German word for air."),
      read("Make luft when nothing more urgent is happening, and always before your last rook leaves the back rank. The h-pawn is the usual choice, because it weakens least. Push the g-pawn one square only if no enemy bishop or queen can use the holes it leaves on f3 and h3. Do not make luft while your pieces are still at home: development comes first."),
      {
        kind: "choose",
        fen: "4r1k1/p1p2pp1/b4n1p/8/3N4/1P6/PB3PPP/2R3K1 w - - 0 1",
        prompt: "Your rook can take the pawn on c7, or go to c6 and attack the bishop and the knight together. Black's king already has a square on h7. Yours has none, and Black's bishop covers f1.",
        options: [
          { text: "Rxc7: take the pawn", move: "c1c7", right: false, why: "The rook was the only piece guarding your back rank. Black plays …Re1, and it is mate." },
          { text: "Rc6: attack two pieces at once", move: "c1c6", right: false, why: "The same answer: …Re1 is mate. A threat against two pieces is worth nothing against a threat of mate." },
          { text: "h3: give the king a square first", move: "h2h3", right: true, why: "Now a check on e1 is only a check, and next move the rook is free to go where it likes. One quiet move has given your rook its freedom." },
        ],
      },
      read("The other half of the habit: look at your opponent's king too. If it has no air and yours has, every trade and every tactic on the back rank works for you and not for him. The lessons on the back-rank mate show how to use that."),
    ],
  },
  {
    id: "two-pieces-for-a-rook",
    group: "habits",
    title: "Two pieces for a rook and a pawn: the trade on f7",
    minutes: 4,
    summary: "A bishop and a knight for a rook and a pawn looks like an even trade. In the opening and middlegame it loses.",
    steps: [
      read("Count the points and the trade is level: bishop and knight are six, rook and pawn are six. That is why so many players take on f7 with knight and bishop as soon as Black has castled. But the count misleads. In the opening and the middlegame two minor pieces are worth clearly more than a rook and a pawn."),
      read("The reason is activity. Your two pieces were developed and attacking; they leave the board. The rook you won was not yet in the game, and the rook you kept is still in its corner with no open file. Your opponent now has more pieces in play than you, and they come at your king. A rook needs open files and a clear board to show its strength, and that is the endgame."),
      {
        kind: "choose",
        fen: "r1bq1rk1/pppp1ppp/2n2n2/2b1p1N1/2B1P3/8/PPPP1PPP/RNBQ1RK1 w - - 6 6",
        prompt: "An Italian Game. Your knight and bishop both attack f7, and only the rook and the king guard it. What do you play?",
        options: [
          { text: "Nxf7: take with the knight, then with the bishop", move: "g5f7", right: false, why: "After …Rxf7 and Bxf7+ Kxf7 you have a rook and a pawn for two pieces, your only developed pieces are gone, and Black is ahead in development with the centre to follow. The engine puts Black about three pawns ahead." },
          { text: "Bxf7+: take with the bishop first", move: "c4f7", right: false, why: "The same trade in another order, with the same result: two active pieces given for a rook that had not moved." },
          { text: "Nc3: develop another piece", move: "b1c3", right: true, why: "The attack on f7 was never a threat, so there is nothing to cash in. Bring the rest of your pieces out. The knight on g5 has moved twice for nothing, and it will soon have to go back." },
        ],
      },
      read("When the trade is right: in the endgame, where rooks are at their best. When you get two pawns with the rook, not one. Or when taking on f7 drags the king into the open and your other pieces are ready to attack it at once. If none of the three is true, keep your pieces."),
    ],
  },
  {
    id: "castling-by-hand",
    group: "habits",
    title: "Castling by hand",
    minutes: 3,
    summary: "When the king has moved and cannot castle, walk it to safety in three moves.",
    reading: true,
    steps: [
      read("A king that has moved may not castle. It can still reach the castled position on foot, and that is called castling by hand, or artificial castling. It takes a move or two longer, so do it early, before the centre opens.", "r1bq2nr/pppp1kpp/2n5/2b1p3/4P3/5N2/PPPP1PPP/RNBQK2R b KQ - 0 4"),
      read("In the position shown White gave a bishop on f7 to pull the king out. Black is a piece up, and all he needs is a safe king. The recipe: develop the knight to f6, bring the rook to f8 or e8, and step the king back to g8. Three moves, and the pieces stand exactly as if Black had castled."),
      read("The same walk works for White: king to f1, a rook move, king to g1. With the rook still on h1 the king can also go to g1 first and then h2, once the h-pawn has moved. You will need this after an early check that forced the king to move, as in the King's Gambit when the queen checks on h4.", "rnb1kbnr/pppp1ppp/8/8/2B1Pp1q/8/PPPP2PP/RNBQ1KNR b kq - 2 4"),
      read("Two warnings. Do not start the walk while the opponent's pieces are already aimed at the squares you must cross. And count the moves: if the king needs four moves and the centre is opening now, close the centre or trade queens first."),
    ],
  },
];

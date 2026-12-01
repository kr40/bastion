import type { EndgameItem } from "./basics";

/**
 * PLAN-10: the endings PLAN-7 still owed and those the measure of 27 November 2026 found missing.
 * Every position with seven pieces or fewer was put to the tablebase before it was written in, and
 * the others to the engine. Where the full ending is too deep to play against an engine (rook and
 * bishop against rook, queen and pawn against queen), the lesson shows one idea on one position, as
 * the owner asked for niche things. src/data/endgames.test.ts checks them all again.
 */
export const PLAN10_ENDGAMES: EndgameItem[] = [
  // The queen
  {
    kind: "endgame",
    id: "queen-vs-two-rooks",
    title: "Queen against two rooks",
    intro:
      "Two rooks are worth a little more than a queen. With no pawns on the board it is a draw, as long as the rooks guard each other and stay near their king. You are White. Hold for fifteen moves.",
    fen: "8/6k1/8/4q3/3R4/8/3R2K1/8 w - - 0 1",
    goal: "draw",
    moves: 15,
    result: "draw",
    tips: [
      "Keep the rooks guarding each other, on the same file or the same rank.",
      "Before every move, look for a queen check that also attacks a rook. That fork is the only danger.",
      "Keep the king next to the rooks.",
    ],
    outro: "With pawns on the board the rooks are usually the stronger side: two rooks attack a pawn twice, and the queen can guard it only once.",
  },
  {
    kind: "endgame",
    id: "queen-pawn-vs-queen",
    title: "Queen and pawn against queen: the far-off king",
    intro:
      "Queen and pawn against queen is the longest ending there is, and nobody learns it move by move. One idea decides most of it: the pawn wins when the defending king is far away from it, and usually draws when that king stands in front. Here Black's king is in the far corner. Queen the pawn, and win with two queens against one.",
    fen: "8/1P6/8/8/5q2/8/1Q6/K6k w - - 0 1",
    goal: "win",
    moves: 30,
    result: "win",
    tips: [
      "Promote at once. The checks that follow run out.",
      "Answer a check by putting a queen in the way when you can. With two queens a trade wins for you.",
      "Then bring both queens toward the king together.",
    ],
    outro: "Move Black's king in front of the pawn and the same material is a draw. In this ending, look at the defending king before you look at anything else.",
  },
  // Rook endings
  {
    kind: "endgame",
    id: "outside-pawn-rook-in-front",
    title: "The extra outside pawn: the rook in front of it",
    intro:
      "White is a pawn up, and the pawn is one step from queening. But White's own rook stands in front of it, and that rook can never move without losing the pawn. Your rook is behind the pawn, where a rook belongs. You are Black. Hold.",
    fen: "R7/P4pk1/6p1/7p/7P/6P1/r4PK1/8 b - - 0 1",
    goal: "draw",
    moves: 20,
    result: "draw",
    tips: [
      "Keep the king on g7 or h7. On any other square White moves the rook away with a check or a threat, and the pawn queens.",
      "Keep the rook on the a-file, behind the pawn.",
      "If White's king walks across to free his rook, check it from behind when it reaches the pawn. It has no shelter there.",
    ],
    outro: "A rook in front of its own passed pawn is the worst place for it. With the pawn on the seventh and the defender's king on g7, the extra pawn is worth nothing.",
  },
  {
    kind: "endgame",
    id: "outside-pawn-rook-at-side",
    title: "The extra outside pawn: the rook at the side",
    intro:
      "The same extra pawn, with White's rook beside it on b6. From there the rook guards the pawn and is not stuck: it also holds the sixth rank. That frees the king to walk across the board. You are White.",
    fen: "8/5pk1/PR4p1/7p/7P/6P1/r4PK1/8 w - - 0 1",
    goal: "win",
    moves: 35,
    result: "win",
    tips: [
      "March the king to the queen's side: f3, e4, d5, c6, b7.",
      "When the king reaches the pawn, the rook is free and the pawn can advance.",
      "Black will go after your pawns on the king's side. Let him: what matters is that your pawn costs him his rook.",
    ],
    outro: "The rook behind the pawn is best, the rook at the side is good, the rook in front is a draw. Choose where your rook goes before you push the pawn too far.",
  },
  {
    kind: "endgame",
    id: "umbrella",
    title: "The umbrella",
    intro:
      "Your king stands on f6, straight in front of Black's pawn on f4, and Black's rook is behind that pawn. So the rook cannot check you along the file: Black's own pawn is an umbrella over your king. Use the time to queen.",
    fen: "3k4/R7/4PK2/8/5p2/8/8/5r2 w - - 0 1",
    goal: "promote",
    moves: 12,
    result: "win",
    tips: [
      "Push the pawn with check.",
      "Never take the pawn on f4. It is the reason the rook has no checks.",
      "If the rook leaves the file to check from the side, your rook blocks, or your king steps up to the seventh rank.",
    ],
    outro: "When you need shelter from a rook, an enemy pawn serves as well as one of your own. In the Lucena position the shelter is built from your own rook, and that is called the bridge.",
  },
  {
    kind: "endgame",
    id: "two-pawns-sixth-vs-rook",
    title: "Two connected pawns on the sixth against a rook",
    intro:
      "Two connected passed pawns on the sixth rank beat a rook by themselves when the defending king is too far away to help. Your own king is not needed. You are White.",
    fen: "7k/8/1PP5/8/8/8/1r6/7K w - - 0 1",
    goal: "promote",
    moves: 8,
    result: "win",
    tips: [
      "Push the pawn the rook is not attacking.",
      "When the rook attacks one pawn, push the other. If the rook takes, the second one queens.",
    ],
    outro: "On the fifth rank the pawns are too slow, and the rook wins. Count the ranks before you trade down into this ending.",
  },
  {
    kind: "endgame",
    id: "rook-vs-connected-pawns-draw",
    title: "Rook against two connected pawns: when the king is near",
    intro:
      "Black's two pawns are two steps from queening and his king is beside them. A rook alone would lose. But your king is close, and one pin saves the game: take a pawn, and when the other steps forward, pin it against its own king. You are White. Hold the draw.",
    fen: "8/8/8/8/8/1pp5/k7/2R1K3 w - - 0 1",
    goal: "draw",
    moves: 12,
    result: "draw",
    tips: [
      "Take the pawn on c3.",
      "When the b-pawn advances, put the rook on c2. The pawn is pinned against the king and cannot queen.",
      "Then give the rook for the last pawn if you must. Rook for pawn is a draw.",
    ],
    outro: "With your king one file farther away this is lost. A study by Ladislav Prokeš from 1939 is the most famous case of a rook holding two such pawns with the king's help.",
  },
  // Bishops and knights
  {
    kind: "endgame",
    id: "knight-pawn-vs-knight",
    title: "Knight and pawn against knight",
    intro:
      "Knight endings are like pawn endings: an extra pawn usually wins when your king is near it. Your pawn is two steps from queening and Black's knight is far away. It will race back to give itself for the pawn. Push, and use your own knight to take away its squares. You are White.",
    fen: "8/2K5/3P4/8/3N4/8/5n2/6k1 w - - 0 1",
    goal: "promote",
    moves: 12,
    result: "win",
    tips: [
      "Push the pawn at once.",
      "A knight stops a pawn by reaching the square in front of it, or by a fork just after it queens. Check for both before every move.",
      "Your own knight's job is to cover the squares their knight needs.",
    ],
    outro: "If the defending king stands in front of the pawn, the ending is nearly always a draw. Without it, the knight alone is too slow.",
  },
  {
    kind: "endgame",
    id: "bishop-vs-pawns",
    title: "The bishop against two pawns: one diagonal",
    intro:
      "A bishop can hold two passed pawns by itself if it watches both from a single diagonal. Here both pawns must cross the diagonal from a2 to g8: the a-pawn on a2, the c-pawn on c4. Your bishop stands on that diagonal. You are White. Hold the draw.",
    fen: "8/6k1/8/2pB4/8/p7/8/3K4 w - - 0 1",
    goal: "draw",
    moves: 20,
    result: "draw",
    tips: [
      "Keep the bishop on the diagonal from a2 to g8. It never needs to leave.",
      "Bring your king in front of the pawns.",
      "If Black's king comes to help one pawn through, give the bishop for that pawn and stop the other with the king.",
    ],
    outro: "If the pawns had to be watched on two different diagonals, the bishop would be torn in two and one pawn would queen. That is the first thing to look at in any ending of bishop against pawns.",
  },
  {
    kind: "endgame",
    id: "knight-wrong-rook-pawn",
    title: "The rook pawn with a knight: the move it cannot lose",
    intro:
      "White's king is shut in the corner in front of his own rook pawn. To get out he must make you leave c7 and c8, and for that he needs to lose a move. A king or a bishop could. A knight never can: every knight move changes the colour of its square, so it always arrives at the wrong moment. You are Black. Step between c8 and c7.",
    fen: "K7/P1k5/8/8/8/3N4/8/8 b - - 0 1",
    goal: "draw",
    moves: 20,
    result: "draw",
    tips: [
      "Two squares only: c8 and c7. Never anything else.",
      "When the knight attacks one of them, you are standing on it or stepping to the other. One of the two is always free.",
    ],
    outro: "Put the knight on a square of the other colour in the starting position and Black loses. The whole ending is decided by which square the knight stands on when the king is shut in.",
  },
  {
    kind: "endgame",
    id: "bishop-pawn-vs-knight",
    title: "Bishop and pawn against knight: the blockade",
    intro:
      "A bishop is usually better than a knight in the ending. A knight has one great strength: it can sit on a square of the colour the bishop never touches. Your knight stands on d5, a light square, in front of the pawn, and White's bishop runs on dark squares. It can never drive the knight away. You are Black. Hold.",
    fen: "8/8/3k4/3n4/3P4/3KB3/8/8 b - - 0 1",
    goal: "draw",
    moves: 15,
    result: "draw",
    tips: [
      "Keep the knight on d5, or bring it back there at once.",
      "Keep the king beside it, so that White's king cannot push it off.",
      "The pawn must never be allowed to step forward.",
    ],
    outro: "Against a bishop, block the pawn on a square of the other colour. Against a knight no square is safe for ever, which is why the knight's pawn is harder to stop.",
  },
  {
    kind: "endgame",
    id: "knight-pawn-vs-bishop",
    title: "Knight and pawn against bishop",
    intro:
      "The defender draws if his king stands in front of the pawn, or if his bishop watches a square the pawn must cross and cannot be shut off from it. You have both: the king is in front, and the bishop looks at the pawn's path. You are Black. Hold.",
    fen: "8/3b4/4k3/8/3PN3/3K4/8/8 b - - 0 1",
    goal: "draw",
    moves: 15,
    result: "draw",
    tips: [
      "Keep the king in front of the pawn.",
      "Keep the bishop on a diagonal that crosses the pawn's path, and far from the knight.",
      "If the pawn advances with check, step in front of it again.",
    ],
    outro: "The knight wins this only when it can block the bishop's diagonal while the king shoulders yours away. With your king in front, it cannot do both.",
  },
  // Rook against minor pieces
  {
    kind: "endgame",
    id: "two-minors-vs-rook",
    title: "Two minor pieces against a rook",
    intro:
      "Bishop and knight together are worth more than a rook in the middlegame. With no pawns left they cannot win: there is no way to force mate against a rook that stays active. You are Black. Hold.",
    fen: "8/8/4k3/8/8/3BN3/3K4/7r b - - 0 1",
    goal: "draw",
    moves: 15,
    result: "draw",
    tips: [
      "Keep the rook far from the pieces, where it cannot be forked or trapped.",
      "Keep the king away from the edge and the corners.",
      "Before each move, look for a knight fork of king and rook.",
    ],
    outro: "With pawns on the board the two pieces usually win, because they can attack a pawn twice. Without pawns, remember that it is a draw before you trade the last one.",
  },
  {
    kind: "endgame",
    id: "rook-bishop-vs-rook-win",
    title: "Rook and bishop against rook: the end of Philidor's win",
    intro:
      "Rook and bishop against rook is a draw with correct defence, and very hard to defend. The winning set-up is Philidor's position, more than 250 years old: your king on the sixth rank opposite his on the edge, your bishop beside your king. From there the win takes about forty moves. This is the end of it. You are White: mate in six.",
    fen: "3k4/8/3K4/3B4/1R6/2r5/8/8 w - - 0 1",
    goal: "mate",
    moves: 8,
    result: "win",
    tips: [
      "Move the bishop to c4. It takes the checking square d3 from the rook and uncovers a threat of Rb8+.",
      "When the king steps to c8, the bishop checks on e6 and the king must come back.",
      "Then Rb8+, and the rook has to block on c8.",
    ],
    outro: "Bc4, Be6+, Rb8+, and the rook takes on c8 with mate. The whole win uses this one idea again and again: the bishop moves with a threat, and the defending rook runs out of safe squares.",
  },
  {
    kind: "endgame",
    id: "rook-bishop-vs-rook-cochrane",
    title: "Rook and bishop against rook: Cochrane's defence",
    intro:
      "The simplest way to hold this ending. Your rook pins White's bishop against his king from as far away as it can. White cannot bring his king forward without leaving the bishop, and when the king steps to one side, your king goes to the other. You are Black. Hold for twenty moves.",
    fen: "4k3/7R/8/4K3/4B3/8/8/4r3 b - - 0 1",
    goal: "draw",
    moves: 20,
    result: "draw",
    tips: [
      "Keep the rook on the e-file, far away, pinning the bishop.",
      "When White's king steps aside, move your king the opposite way.",
      "Get your king off the back rank when you can. The edge is where the mates are.",
    ],
    outro: "In a game the fifty-move rule is on your side: White has to make progress, and you only have to wait.",
  },
  // Practical endings
  {
    kind: "endgame",
    id: "pawn-up-queens",
    title: "A pawn up with queens on",
    intro:
      "Queen endings a pawn up are won more often than rook endings, for one reason: a queen can push a passed pawn all the way without help from the king. The danger is perpetual check. You have an outside passed pawn. Centralise the queen, push, and keep your king covered. You are White.",
    fen: "6k1/5pp1/1q5p/8/P7/6P1/5PKP/3Q4 w - - 0 1",
    goal: "win",
    moves: 40,
    result: "win",
    tips: [
      "Put the queen in the centre first. From d5 it supports the pawn and guards your king.",
      "Push the pawn whenever Black's checks lead nowhere.",
      "Hide the king from checks behind your pawns.",
      "Trade queens whenever you can: the pawn ending is won.",
    ],
    outro: "With all the rooks on, an extra pawn on one wing is usually a draw: the lesson on four pawns against three shows why. With queens, an outside passed pawn usually wins.",
  },
  {
    kind: "endgame",
    id: "converting-the-exchange",
    title: "Converting the exchange",
    intro:
      "You have a rook for a knight, with pawns on both wings. That is the easy case: a rook is at its best when there is work on both sides of the board, and a knight at its worst. You are White.",
    fen: "6k1/pp3pp1/7p/3n4/8/1P6/P4PPP/2R3K1 w - - 0 1",
    goal: "win",
    moves: 40,
    result: "win",
    tips: [
      "Get the rook to the seventh or eighth rank.",
      "Make a passed pawn on the side where the knight is not.",
      "Bring the king up. In the end the rook can be given back for the knight and a pawn, to reach a won pawn ending.",
      "Look for knight forks before every move.",
    ],
    outro: "With all the pawns on one wing the same material is often a draw. Before you trade pawns, ask whether you are helping the defender.",
  },
  {
    kind: "endgame",
    id: "bishop-pair-ending",
    title: "The bishop pair in the endgame",
    intro:
      "Two bishops and an extra pawn against two knights, with pawns on both wings. Together the bishops cover squares of both colours and reach either wing in one move, and the pawns take the knights' outposts away. In an open position the pair alone is worth about half a pawn. You are White.",
    fen: "8/pp3pk1/4n1p1/2n4p/7P/2P1B1P1/PP3PK1/5B2 w - - 0 1",
    goal: "win",
    moves: 40,
    result: "win",
    tips: [
      "Bring the king to the centre.",
      "Use the pawns to take squares from the knights. A knight without an outpost is a poor piece.",
      "Make a passed pawn on the queen's side, where you have the extra pawn.",
      "Trade a bishop for a knight when that wins a pawn or leaves a good bishop against a bad knight. The pair is there to be cashed in.",
    ],
    outro: "The defender's best hope is to close the position and fix pawns on the colour of one bishop. Keep the pawns moving and the lines open.",
  },
];

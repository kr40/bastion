/**
 * Tactic lessons for the ideas that are not a puzzle theme (PLAN-7, part C): overloading, the
 * desperado, the windmill, the perpetual check and the rest. Each says which puzzle theme comes
 * nearest, because the collection has no puzzles under these names.
 *
 * Positions marked with the players' names are from those games, reached by replaying the moves;
 * the others were set up for the lesson. The same tests as the theme lessons replay every line, and
 * the engine check confirms each first move and what the line wins.
 */
import type { TacticLesson } from "./tactics";

export const TACTIC_IDEAS: TacticLesson[] = [
  // Beginner
  {
    theme: "overloading",
    title: "Overloading",
    level: "Beginner",
    puzzles: "deflection",
    what: "One piece has two jobs: it guards a piece and the back rank, or two pieces at once. It cannot do both. Make it do one, and take what the other job was guarding.",
    spot: [
      "For each enemy piece that defends something, ask what else it defends. A piece with two jobs is overloaded.",
      "Take the first thing it guards. When it recaptures, it has left the second.",
      "The queen is overloaded most often, because players trust her to guard everything.",
    ],
    examples: [
      {
        fen: "3r2k1/5ppp/8/3n4/8/8/5PPP/3RR1K1 w - - 0 1",
        line: ["d1d5", "d8d5", "e1e8"],
        note: "The rook on d8 had two jobs: guard the knight, and guard the back rank. When it took back on d5 it left the back rank, and Re8 was mate. If Black does not take back, White has simply won a knight.",
        claim: "mate",
      },
      {
        fen: "3r2k1/5ppp/5q2/5b2/8/1N3Q1P/5PP1/3R2K1 w - - 0 1",
        line: ["d1d8", "f6d8", "f3f5"],
        note: "The queen on f6 guarded the rook on d8 and the bishop on f5. Rook takes rook with check, the queen has to take back, and the bishop is left alone.",
        claim: "wins",
      },
    ],
  },
  {
    theme: "perpetual-check",
    title: "The perpetual check",
    level: "Beginner",
    puzzles: "equality",
    what: "A check that can be repeated for ever. The king can never get away, the same position comes three times, and the game is a draw. It is how lost games are saved: you can be a queen behind and still draw if their king has no shelter.",
    spot: [
      "When you are losing, look at their king before you resign. Missing pawns in front of it mean checks.",
      "Two squares are enough: the queen checks on one, the king steps aside, the queen checks on the other, the king steps back.",
      "Check that nothing can block and that the king cannot run toward your checking piece.",
      "When you are winning, give your king a square before you go pawn hunting.",
    ],
    examples: [
      {
        fen: "r4rk1/5p1p/8/8/8/8/q2Q1PPP/6K1 w - - 0 1",
        line: ["d2g5", "g8h8", "g5f6", "h8g8", "f6g5"],
        note: "White is two rooks behind. But Black's g-pawn is gone, so the queen checks on g5 and f6 in turn and the king can only go between g8 and h8. Nothing of Black's can block. A draw.",
        claim: "draws",
      },
      {
        fen: "7k/7p/6r1/Q7/3q4/8/5PPP/1R3RK1 b - - 0 1",
        line: ["g6g2", "g1g2", "d4g4", "g2h1", "g4f3", "h1g1", "f3g4"],
        note: "Black is a rook behind, and gives up the other one to tear the g-pawn away. Now the queen checks on g4 and f3 for ever. Giving material to reach a perpetual is still a draw, and a draw from a lost position is worth half a point.",
        claim: "draws",
      },
    ],
  },
  {
    theme: "pins-in-full",
    title: "Pins in full",
    level: "Beginner",
    puzzles: "pin",
    what: "A pinned piece cannot move, or should not. If the king is behind it, the pin is absolute: moving is against the rules. If something else is behind it, the pin is relative: moving is legal and sometimes right. Three things follow: attack a pinned piece again, never count on a pinned piece to defend, and check whether a pin against you is real.",
    spot: [
      "A pinned piece is a target: attack it with a pawn, or with more pieces than defend it.",
      "A piece pinned to its king defends nothing. What it seems to guard is free.",
      "Break a pin by blocking it, by chasing the pinning piece, or by moving the piece behind with a threat.",
      "A relative pin can be ignored when the pinned piece gives check or mate as it moves. Légal's mate is the famous case.",
    ],
    examples: [
      {
        fen: "4k3/pp2nppp/8/3P4/8/8/PP3PPP/4R1K1 w - - 0 1",
        line: ["d5d6", "e8d7", "d6e7"],
        note: "The knight is pinned to its king by the rook, so it cannot run. A pawn attacks it and wins it. Piling on a pinned piece is the first thing to look for when you have a pin.",
        claim: "wins",
      },
      {
        fen: "r1b1kbnr/ppp2ppp/2n5/1B6/3q4/8/PPP2PPP/RNBQK1NR w KQkq - 0 1",
        line: ["d1d4"],
        note: "Black put the queen on d4 because the knight on c6 guards it. But the knight is pinned to the king by the bishop on b5: it cannot take back. The queen was never defended.",
        claim: "wins",
      },
    ],
    more: { label: "Légal's mate: the pin that is not one", href: "/train/basics/legal" },
  },
  {
    theme: "double-attack",
    title: "The double attack",
    level: "Beginner",
    puzzles: "fork",
    what: "One move makes two threats, and only one can be answered. A fork is a double attack by one piece. The queen does it most, because she looks in eight directions. A discovered double attack uses two pieces: one moves away with a threat, and the piece behind it attacks something else.",
    spot: [
      "A queen check that also looks at a loose piece wins that piece. Qa4+ and Qh5+ in the opening are the usual ones.",
      "Look for a piece of yours standing in front of your queen, rook or bishop. If it can move with check, the piece behind attacks for free.",
      "Loose pieces are what double attacks feed on. Count theirs before every move.",
    ],
    examples: [
      {
        fen: "r1bqk2r/ppp2ppp/3p1n2/4p3/1bP1P3/5N2/PP1P1PPP/R1BQKB1R w KQkq - 0 1",
        line: ["d1a4", "c8d7", "a4b4"],
        note: "The bishop on b4 has no defender, and the diagonal to the king is open. The queen checks on a4 and attacks the bishop in the same move. Black blocks the check and the bishop goes.",
        claim: "wins",
      },
      {
        fen: "r1b2rk1/ppp2ppp/2n5/3q4/8/3B4/PPP2PPP/R2Q1RK1 w - - 0 1",
        line: ["d3h7", "g8h7", "d1d5"],
        note: "The bishop stood between the two queens. It leaves with check, and now White's queen attacks Black's, which nothing defends. The king must deal with the check, and the queen is lost for a bishop.",
        claim: "wins",
      },
    ],
  },
  // Intermediate
  {
    theme: "desperado",
    title: "The desperado",
    level: "Intermediate",
    puzzles: "intermezzo",
    what: "A piece that is going to be lost anyway takes whatever it can first. It comes up when both sides have a piece attacked: before you take theirs, ask what your doomed piece can take on its way out.",
    spot: [
      "When each side has a piece hanging, do not trade at once. See what your attacked piece can capture first.",
      "A capture with check, or one that attacks the queen, is best: they must answer it, and your other capture is still there.",
      "Expect it from them too. When you attack a piece that cannot be saved, look at what it can take.",
    ],
    examples: [
      {
        fen: "r2q1rk1/ppp2pp1/5n1p/6B1/1n6/P4N2/1PP2PPP/1R1Q1RK1 w - - 0 1",
        line: ["g5f6", "d8f6", "a3b4"],
        also: ["d1d8"],
        note: "A pawn attacks White's bishop and a pawn attacks Black's knight. Taking the knight on b4 at once lets Black take the bishop: an even trade. The bishop was lost anyway, so it took a knight first. Then the pawn took the other one.",
        claim: "wins",
      },
    ],
  },
  {
    theme: "windmill",
    title: "The windmill",
    level: "Intermediate",
    puzzles: "discoveredCheck",
    what: "A rook and a bishop take turns. The rook checks; the king steps aside; the rook moves away and takes something, and as it goes it uncovers a check from the bishop; the king steps back; the rook returns with check. Round and round, and each turn the rook eats another piece. It is also called the see-saw.",
    spot: [
      "A rook on g7 next to a king in the corner, with your bishop on the long diagonal behind it.",
      "The king must have only two squares, so that every discovered check brings it back.",
      "Take the most valuable thing last: the windmill stops when the rook takes something that is not along the rank.",
    ],
    examples: [
      {
        fen: "5rk1/1q3ppp/5B2/4P3/8/6R1/5PPP/6K1 w - - 0 1",
        line: ["g3g7", "g8h8", "g7f7", "h8g8", "f7g7", "g8h8", "g7b7"],
        note: "White is a queen behind. The rook takes on g7 with check, and then every rook move along the seventh rank uncovers the bishop: first a pawn, then back to g7, then the queen.",
        claim: "wins",
      },
      {
        fen: "r3rnk1/pb3pp1/3pp2p/1q4BQ/1P1P4/4N1R1/P4PPP/4R1K1 w - - 4 25",
        line: ["g5f6", "b5h5", "g3g7", "g8h8", "g7f7", "h8g8", "f7g7", "g8h8", "g7b7", "h8g8", "b7g7", "g8h8", "g7g5", "h8h7", "g5h5"],
        note: "Torre against Lasker, Moscow 1925: the most famous windmill. The bishop goes to f6 and lets the queen be taken. Then the rook takes a pawn, a bishop, and at the end wins the queen back. White came out three pawns ahead against a former world champion and won.",
        claim: "wins",
      },
    ],
  },
  {
    theme: "stalemate-tricks",
    title: "Stalemate tricks and the mad rook",
    level: "Intermediate",
    puzzles: "equality",
    what: "If your king has no legal move and is not in check, and you have nothing else that can move, the game is a draw. So when your king is boxed in, your last piece becomes a weapon: give it away with check. If they take it, it is stalemate. A rook that keeps offering itself like this is called a mad rook.",
    spot: [
      "Losing, with your king unable to move? Count your other pieces and pawns that can still move. If there is one, try to give it away with check.",
      "The check must be one they have to take, or one they can only escape by letting you check again.",
      "Winning? Before every quiet move, make sure their king has a square, or that they still have something to move.",
    ],
    examples: [
      {
        fen: "8/8/4b2Q/8/8/8/2k2pp1/K7 w - - 0 1",
        line: ["h6c1"],
        note: "Black is about to make a queen, and White's king cannot move at all. So the queen gives itself up next to the king. When the king takes, White has no legal move and is not in check: stalemate.",
        claim: "draws",
      },
      {
        fen: "8/6R1/8/8/8/7k/5q2/7K w - - 0 1",
        line: ["g7g3"],
        note: "The mad rook. White's king has no move, so the rook can be thrown at the king again and again. Whichever piece takes it, it is stalemate; if the king steps away, the rook checks again from the next square.",
        claim: "draws",
      },
    ],
  },
  {
    theme: "battery",
    title: "The battery, and Alekhine's gun",
    level: "Intermediate",
    puzzles: "kingsideAttack",
    what: "Two or three pieces lined up on one file or diagonal, so that when the first takes, the next one takes back. Queen in front of a bishop aims at h7; two rooks double on an open file. Alekhine's gun is the heaviest: two rooks in front and the queen behind them on the same file.",
    spot: [
      "Count attackers and defenders on the square at the end of the line. One more attacker than defenders wins what stands there.",
      "Put the cheaper piece in front on a file (rooks before the queen), and the queen in front on a diagonal that ends next to the king.",
      "A piece pinned on that file cannot run from the battery.",
    ],
    examples: [
      {
        fen: "3rq1k1/pp1b1ppp/8/8/3R4/8/PP1R1PPP/3Q2K1 w - - 0 1",
        line: ["d4d7", "d8d7", "d2d7"],
        note: "Alekhine's gun: two rooks and the queen behind them on the d-file. Three attack the bishop and two defend it, so White takes and keeps taking. If Black takes the second rook as well, the queen takes the queen.",
        claim: "wins",
      },
    ],
    more: { label: "The queen and bishop battery at h7: Damiano's bishop mate", href: "/train/basics/damiano-bishop" },
  },
  {
    theme: "rook-lift",
    title: "The rook lift",
    level: "Intermediate",
    puzzles: "kingsideAttack",
    what: "A rook stuck behind its own pawns joins the attack by going up first and then across: Rf3 and Rh3, or Re3 and Rg3. It needs no open file, only an empty square on the third rank.",
    spot: [
      "Your queen is near their king and needs one more piece. Look at your rooks.",
      "The third rank must be clear between the rook and the file it wants.",
      "It takes two moves, so make sure they have no counterattack that is faster.",
    ],
    examples: [
      {
        fen: "r4r2/1b2bp1k/ppq1p3/2pp4/5PQ1/1P2P3/P1PP2PP/R4RK1 w - - 2 19",
        line: ["f1f3", "e6e5", "f3h3", "c6h6", "h3h6", "h7h6", "g4d7"],
        note: "Lasker against Bauer, Amsterdam 1889. Two bishops have been given up to strip the king, and the queen alone cannot mate. The rook goes up to f3 and across to h3. Black has to give the queen to stop mate, and then Qd7 attacks both bishops and wins one.",
        claim: "wins",
      },
    ],
  },
  {
    theme: "queen-sacrifice",
    title: "The queen sacrifice",
    level: "Intermediate",
    puzzles: "sacrifice",
    what: "The queen is given up because what follows is worth more: mate, or more material than she cost. It is no different from any other sacrifice, only harder to look at, because the hand does not want to let go of the queen.",
    spot: [
      "When you look at forcing moves, look at queen moves that lose the queen too. Most players never do.",
      "The queen draws a defender away, or draws the king out. Ask what your other pieces can do once that has happened.",
      "Count to the end. A queen sacrifice has to be calculated, not felt.",
    ],
    examples: [
      {
        fen: "5rk1/pp4pp/4p3/2R3Q1/3n4/2q4r/P1P2PPP/5RK1 b - - 1 23",
        line: ["c3g3"],
        note: "Levitsky against Marshall, Breslau 1912. The queen goes to g3, where three things can take it. If the h-pawn takes, Ne2 is mate. If the f-pawn takes, Ne2+ and then the rook mates on f1. If the queen takes, Ne2+ wins it back and Black stays a piece ahead. White resigned.",
        claim: "wins",
      },
      {
        fen: "rn3rk1/pbppq1pp/1p2pb2/4N2Q/3PN3/3B4/PPP2PPP/R3K2R w KQ - 6 11",
        line: ["h5h7", "g8h7", "e4f6", "h7h6", "e5g4", "h6g5", "h2h4", "g5f4", "g2g3", "f4f3", "d3e2", "f3g2", "h1h2", "g2g1", "e1d2"],
        note: "Edward Lasker against Sir George Thomas, London 1912. The queen takes on h7 and the king is pulled out, one check at a time, from g8 all the way to g1. There White's king steps aside and the rook behind it gives mate. Every move was a check.",
        claim: "mate",
      },
    ],
    more: { label: "Famous games: both games in full", href: "/learn/games" },
  },
  {
    theme: "pawn-breakthrough",
    title: "The pawn breakthrough",
    level: "Intermediate",
    puzzles: "pawnEndgame",
    what: "Pawns that face each other look stuck. But by giving one or two away you can pull their pawns aside and let a third run through to become a queen. The kings must be too far away to stop it.",
    spot: [
      "Three pawns against three, yours two ranks further up the board: push the middle one.",
      "Whichever way they take, push the pawn on the other side of the one that took.",
      "Count the race: your new queen must arrive before theirs.",
    ],
    examples: [
      {
        fen: "7k/ppp5/8/PPP5/8/8/8/7K w - - 0 1",
        line: ["b5b6", "c7b6", "a5a6", "b7a6", "c5c6"],
        note: "The middle pawn goes first. If the c-pawn takes, the a-pawn is pushed, and after the next capture the c-pawn has nothing in front of it. If the a-pawn had taken on b6, c6 does the same on the other side. Two pawns were given and the third becomes a queen.",
        claim: "wins",
      },
    ],
    more: { label: "Passed pawns, in the endgame course", href: "/learn/endgames" },
  },
  {
    theme: "swindles",
    title: "Swindles: what to try in a lost position",
    level: "Intermediate",
    puzzles: "defensiveMove",
    what: "A swindle is a trap set in a lost position. It costs nothing, because the game was lost anyway. Most games under 1500 that look lost are not over: the winner relaxes, and one trick turns the result round.",
    spot: [
      "Checks first: look for a perpetual check. Their king is often open because they attacked with their pawns.",
      "Then stalemate: if your king cannot move, try to give away everything else.",
      "Keep the queens on. A queen makes threats; without her there are no tricks.",
      "Set one more problem with every move: a back-rank mate if they take the wrong pawn, a fork if they move the wrong piece.",
      "Do not resign in a blitz game. The clock is a swindle too.",
    ],
    examples: [],
    more: { label: "The perpetual check: the swindle that works most often", href: "/train/tactics/perpetual-check" },
  },
  {
    theme: "calculation",
    title: "Calculation",
    level: "Intermediate",
    puzzles: "long",
    what: "Calculating is saying moves to yourself in order: I go here, he goes there, I take. It is a habit more than a talent, and it has four steps: list the candidate moves, look at the forcing ones first, follow each line until it is quiet, and check the first move once more before you play it.",
    spot: [
      "Candidates: find two or three moves before you look deeply at any of them. The best move is often the second one you think of.",
      "Forcing moves first: checks, then captures, then threats. They leave the opponent few replies, so the lines are short.",
      "Stop when the position is quiet: no more checks or captures. Then count the material.",
      "For each of your moves, look for their best reply, not the reply you hope for.",
      "The blunder check at the end: before your hand moves, ask what the move leaves undefended and which checks they get.",
    ],
    examples: [],
    more: { label: "The calculation drill: follow a line in your head", href: "/train/calculation" },
  },
  // Advanced
  {
    theme: "cross-check",
    title: "The counter-check and the cross-check",
    level: "Advanced",
    puzzles: "queenEndgame",
    what: "You are in check, and you answer by blocking or moving in a way that gives check yourself. Now it is the other side that must respond. In queen endings it is the main way to stop a string of checks: the queen steps in front of the king with check and the queens come off.",
    spot: [
      "In check? Before you move the king, look for a block that gives check.",
      "A king move can uncover a check from a rook or bishop behind it.",
      "In a queen ending with a pawn about to promote, put your king where their checks can be met by a cross-check.",
    ],
    examples: [
      {
        fen: "7k/1Pq4p/8/8/3PQ3/8/7K/8 w - - 0 1",
        line: ["e4e5", "c7e5", "d4e5", "h8g7", "b7b8q"],
        note: "White is in check and the queen also attacks the pawn on b7. A king move loses the pawn. The queen blocks on e5 and gives check at the same time, so Black has to trade queens, and the pawn promotes.",
        claim: "wins",
      },
    ],
  },
  {
    theme: "exchange-sacrifice",
    title: "The exchange sacrifice",
    level: "Advanced",
    puzzles: "sacrifice",
    what: "A rook is given for a knight or a bishop. As a tactic it removes the one piece that holds their position together: the knight on f6 that guards h7, or the knight on c3 that guards the king after castling long.",
    spot: [
      "Find the minor piece their king's safety hangs on. If your rook can take it, look at what follows.",
      "Rxf6 against a castled king works when your queen is already near h7.",
      "…Rxc3 in the Sicilian breaks the pawns in front of a king that castled long, and often wins the e4 pawn as well.",
    ],
    examples: [
      {
        fen: "r2q1rk1/ppp2ppp/5n2/7Q/8/3B4/PPP3PP/4RRK1 w - - 0 1",
        line: ["f1f6", "d8f6", "h5h7"],
        note: "The knight on f6 is all that guards h7. The rook takes it, and if either the queen or the pawn takes back, Qxh7 is mate. Black must leave the rook alone and is a piece behind with the attack still coming.",
        claim: "mate",
      },
      {
        fen: "2r2rk1/pp2ppbp/3p1np1/q7/4P3/2N1BP2/PPP1Q1PP/2KR3R b - - 0 1",
        line: ["c8c3", "b2c3", "f6e4", "f3e4", "a5a3", "c1b1", "a3c3"],
        note: "The Sicilian sacrifice. The rook takes the knight that guards the king, the knight is given on e4 to open the long diagonal for the bishop, and the queen comes in on a3 and c3. Mate on b2 is threatened and White's king has no defenders left.",
        claim: "wins",
      },
    ],
  },
  {
    theme: "double-bishop-sacrifice",
    title: "Lasker's double bishop sacrifice",
    level: "Advanced",
    puzzles: "kingsideAttack",
    what: "Both bishops are given, one on h7 and one on g7, to take away every pawn in front of the castled king. Then the queen checks and a rook comes across the third rank to mate. Emanuel Lasker played it first, in 1889.",
    spot: [
      "Both your bishops aim at the kingside, on b2 and d3, and nothing of theirs defends it: no knight on f6.",
      "Your queen can reach h5 with check after the first sacrifice.",
      "A rook can get to the third rank. Without the rook lift there is only a perpetual check.",
    ],
    examples: [
      {
        fen: "r4rk1/1b2bppp/ppq1p3/2ppB2n/5P2/1P1BP3/P1PPQ1PP/R4RK1 w - - 0 15",
        line: ["d3h7", "g8h7", "e2h5", "h7g8", "e5g7", "g8g7", "h5g4", "g7h7", "f1f3", "e6e5", "f3h3", "c6h6", "h3h6", "h7h6", "g4d7"],
        note: "Lasker against Bauer, Amsterdam 1889. The first bishop takes on h7 and the queen comes to h5 with check. The second takes on g7, and the king has no pawns left. The rook goes to f3 and h3, Black gives the queen to stop mate, and Qd7 wins one of the two bishops. White won easily.",
        claim: "wins",
      },
    ],
    more: { label: "The bishop sacrifice on h7, in the strategy lessons", href: "/learn/strategy/greek-gift" },
  },
  {
    theme: "sacrifices-on-the-king",
    title: "Sacrifices on g7, h6, f7 and e6",
    level: "Advanced",
    puzzles: "kingsideAttack",
    what: "Each pawn in front of a king can be taken by a piece to open it up. On h6, a bishop takes the pawn that pushed forward. On g7, a rook or knight takes the pawn the whole castle stands on. On f7, before castling, a bishop or knight takes the square only the king guards. On e6, a piece takes and the f-pawn has to recapture, which opens the diagonal from h5 to the king.",
    spot: [
      "Count the pieces you have near their king, and the defenders. With three attackers against one defender, a sacrifice usually works.",
      "After …h6, look at Bxh6 when your queen stands behind the bishop.",
      "An open g-file with a bishop on the long diagonal: look at Rxg7.",
      "An uncastled king with a knight on d7 in front of it: look at e6.",
    ],
    examples: [
      {
        fen: "r1bq1rk1/ppp1bpp1/2n4p/8/8/3BBN2/PPPQ1PPP/R3R1K1 w - - 0 1",
        line: ["e3h6", "g7h6", "d2h6"],
        note: "The pawn on h6 can be taken because the queen stands behind the bishop. If Black takes back, the queen lands on h6 and threatens mate on h7, with the knight and the rook ready to join. Black does better to decline, and is then simply a pawn down with a broken king.",
        claim: "wins",
      },
      {
        fen: "r4rk1/ppp2ppp/8/8/8/qP6/PBP2P1P/3Q2RK w - - 0 1",
        line: ["g1g7", "g8h8", "g7g8", "h8g8", "d1g4"],
        note: "The rook takes on g7 with check, and the king cannot take it because of the bishop on b2. Then the rook is given on g8 with a double check, so the king must take, and the queen gives mate from g4: the bishop covers g7 and h8.",
        claim: "mate",
      },
      {
        fen: "r1bqkbnr/pp1nppp1/2p4p/6N1/3P4/8/PPP2PPP/R1BQKBNR w KQkq - 0 6",
        line: ["g5e6", "f7e6", "d1h5", "g7g6", "h5g6"],
        note: "A Caro-Kann in which Black has just played …h6 to drive the knight away. It does not go back: it goes to e6. If the f-pawn takes it, the diagonal from h5 to the king is open, and the queen mates in two. Black has to leave the knight where it is and move his queen, and the knight stays on e6 in the middle of his position.",
        claim: "mate",
      },
    ],
    more: { label: "The weak square f7: its own lesson", href: "/train/tactics/attackingF2F7" },
  },
  {
    theme: "domination",
    title: "Domination",
    level: "Advanced",
    puzzles: "trappedPiece",
    what: "A piece has squares to go to, on an open board, and every one of them is covered. It is not attacked yet, so its owner sees no danger. Then a pawn steps up and wins it. A knight on the edge is the usual victim: it has only four squares, and one bishop can cover them all.",
    spot: [
      "A bishop three squares away on the same rank or file takes all four squares from a knight on the edge.",
      "Look at each of their pieces and count its safe squares. With none, find a way to attack it.",
      "Keep your own knights off the edge unless they have a way back.",
    ],
    examples: [
      {
        fen: "6k1/p4ppp/8/n2B4/8/8/1P3PPP/6K1 w - - 0 1",
        line: ["b2b4", "a5b7", "d5b7"],
        note: "The knight on a5 has four squares: b7, c6, c4 and b3. The bishop on d5 covers every one of them. A pawn attacks the knight and it has nowhere to go.",
        claim: "wins",
      },
    ],
  },
  {
    theme: "combinations",
    title: "Combinations",
    level: "Advanced",
    puzzles: "veryLong",
    what: "A combination is a forced line that uses several tactics one after another, usually with a sacrifice at the start. Each idea on its own is one you know: a deflection, a pin, a double check. The art is in seeing that they fit together. Here are five of the most famous, to play through.",
    spot: [
      "Their king is short of defenders, or their pieces are loose: that is when to look.",
      "Start from the picture you want at the end, a mate or a fork, and ask what stands in the way.",
      "Every move in the line must force the reply. One quiet move and the opponent gets a say.",
    ],
    examples: [
      {
        fen: "3rkb1r/p2nqppp/5n2/1B2p1B1/4P3/1Q6/PPP2PPP/2KR3R w k - 3 13",
        line: ["d1d7", "d8d7", "h1d1", "e7e6", "b5d7", "f6d7", "b3b8", "d7b8", "d1d8"],
        note: "The Opera Game: Morphy, Paris 1858. Rook takes the pinned knight, the second rook comes to d1 at once, the bishop takes with check, and the queen is given on b8 so that the rook can mate on d8. Every White piece took part. Black's kingside pieces never moved.",
        claim: "mate",
      },
      {
        fen: "1r2k1r1/pbppnp1p/1bn2P2/8/Q7/B1PB1q2/P4PPP/3RR1K1 w - - 0 20",
        line: ["e1e7", "c6e7", "a4d7", "e8d7", "d3f5", "d7e8", "f5d7", "e8f8", "a3e7"],
        note: "The Evergreen Game: Anderssen against Dufresne, Berlin 1852. Black threatens mate in one on g2. White gives a rook on e7, then the queen on d7, and mates with two bishops, the first of them giving a double check.",
        claim: "mate",
      },
      {
        fen: "r1b1k1nr/p2p1ppp/n2B4/1p1NPN1P/6P1/3P1Q2/P1P1K3/q5b1 w kq - 2 21",
        line: ["f5g7", "e8d8", "f3f6", "g8f6", "d6e7"],
        note: "The Immortal Game: Anderssen against Kieseritzky, London 1851. White has already given both rooks and a bishop. Now the knight checks, the queen is given on f6 to pull the knight away from e7, and the bishop mates. Three minor pieces against a whole army.",
        claim: "mate",
      },
      {
        fen: "2rr2k1/1b3ppp/pb2p3/1p2P3/1P2BPnq/P1N3P1/1B2Q2P/R4R1K b - - 0 22",
        line: ["c8c3", "g3h4", "d8d2", "e2d2", "b7e4", "d2g2", "c3h3"],
        note: "Rubinstein's Immortal: Rotlewi against Rubinstein, Lodz 1907. The rook takes the knight that guards e4, the queen is left to be taken, and a second rook is given on d2. Each sacrifice pulls a defender away. After Rh3 the threat is Rxh2 mate, and nothing stops it.",
        claim: "wins",
      },
      {
        fen: "r3r1k1/pp3pbp/1qp3p1/2B5/2BP2b1/Q1n2N2/P4PPP/3R1K1R b - - 3 17",
        line: ["g4e6", "c5b6", "e6c4", "f1g1", "c3e2", "g1f1", "e2d4", "f1g1", "d4e2", "g1f1", "e2c3", "f1g1", "a7b6", "a3b4", "a8a4", "b4b6", "c3d1"],
        note: "The Game of the Century: Donald Byrne against Bobby Fischer, New York 1956. Fischer was thirteen. The bishop goes to e6 and leaves the queen to be taken. Then the knight and bishop make a windmill of checks, and at the end Black has a rook, two bishops and a pawn for the queen.",
        claim: "wins",
      },
    ],
    more: { label: "Famous games: all five in full", href: "/learn/games" },
  },
  // Master
  {
    theme: "novotny",
    title: "The Novotny and the Plachutta",
    level: "Master",
    puzzles: "interference",
    what: "Two of their pieces each stop a mate, along two lines that cross. Put a piece on the crossing square, even one that can be taken. Whichever piece takes it stands in the other's way, and one of the two mates goes through. When the two defenders are a rook and a bishop it is a Novotny; when they move the same way, two rooks or a rook and a queen, it is a Plachutta. Both come from chess problems and turn up in games now and then. Their cousin without a sacrifice is the Grimshaw: one of the two defenders steps onto the crossing square by itself and blocks the other, and the attacker only has to wait for it.",
    spot: [
      "You have two different mating threats, and each is held by one defender from far away.",
      "Draw the two lines of defence. If they cross on an empty square you can reach, that is the square.",
      "It does not matter that the piece you put there is lost. That is the point of it.",
    ],
    examples: [
      {
        fen: "7k/p2R2pp/8/n5N1/7Q/7P/6PK/1b1r1B2 w - - 0 1",
        line: ["f1d3", "d1d3", "h4h7"],
        note: "White threatens Qxh7 mate, which the bishop on b1 stops, and Rd8 mate, which the rook on d1 stops. Their lines cross on d3, and the bishop goes there. If the rook takes, it blocks the bishop, and Qxh7 is mate. If the bishop takes, it blocks the rook, and Rd8 is mate.",
        claim: "mate",
      },
    ],
  },
];

import { BASICS_ITEMS, type EndgameItem } from "./basics";
import { MORE_ENDGAMES } from "./endgames-more";
import { PLAN10_ENDGAMES } from "./endgames-plan10";

/**
 * The endgame course (PLAN-3 phase 24): short explanations, then each ending
 * played out against the engine, which defends as well as it can. Written for
 * this app. Every position's result is checked by src/data/endgames.test.ts:
 * legality always, the engine and the tablebase when the validator is run by
 * hand (npm run validate:lessons).
 */

export interface EndgameSection {
  id: string;
  title: string;
  blurb: string;
  /** The material kinds this section covers, to match "the endgames your openings lead to". */
  kinds: string[];
  /** Exercise ids, from this file or the basics track. */
  items: string[];
}

const NEW: EndgameItem[] = [
  {
    kind: "endgame",
    id: "two-rooks-mate",
    title: "Two rooks: the ladder",
    intro: "Two rooks mate on their own. One rook cuts the king off along a rank, the other checks on the next rank, and they leapfrog to the edge.",
    fen: "8/8/8/4k3/8/8/8/R3K2R w - - 0 1",
    goal: "mate",
    moves: 15,
    result: "win",
    tips: [
      "Put one rook on the rank in front of the king to fence it in.",
      "Check with the other rook on the next rank, then swap roles.",
      "If the king comes close to a rook, move that rook to the far side of the board, still on its rank.",
    ],
    outro: "The ladder works with a queen and rook too, and it shows up in real games when a king runs to the edge.",
  },
  {
    kind: "endgame",
    id: "two-bishops-mate",
    title: "Two bishops",
    intro: "Side by side, two bishops make a wall the king can't cross diagonally. Push the king into a corner with your king's help; mate comes in the corner.",
    fen: "8/8/8/4k3/8/8/8/2B1KB2 w - - 0 1",
    goal: "mate",
    moves: 30,
    result: "win",
    tips: [
      "Keep the bishops next to each other: together they cover a wall of squares.",
      "Bring your king up early; the bishops can't do it alone.",
      "Mate happens in a corner, any corner. Watch for stalemate when the king has one square left.",
    ],
    outro: "Rare in games, but a fine exercise in using the king and keeping pieces together.",
  },
  {
    kind: "endgame",
    id: "square-of-the-pawn",
    title: "The square of the pawn",
    intro:
      "Can your king catch a passed pawn? Draw a square from the pawn to its promotion square. If your king can step into that square, it catches the pawn. Here Black's pawn needs four moves; stop it.",
    fen: "8/8/8/p7/5K2/8/8/7k w - - 0 1",
    goal: "draw",
    moves: 6,
    result: "draw",
    tips: [
      "The square runs from a5 to a1 and across to e1 and e5: one step takes your king into it.",
      "Head straight for the pawn's path; kings move diagonally as fast as straight.",
    ],
    outro: "Counting the square takes seconds and saves games: you'll know whether to chase a pawn or race your own.",
  },
  {
    kind: "endgame",
    id: "opposition",
    title: "The opposition",
    intro:
      "Kings facing each other with one square between: whoever has to move gives way. Here Black has the opposition, but White has a spare pawn move that hands the move back. Use it, then walk the king forward and make a queen.",
    fen: "8/8/4k3/8/4K3/8/4P3/8 w - - 0 1",
    goal: "promote",
    moves: 15,
    result: "win",
    tips: [
      "A pawn move that changes nothing else is a 'spare tempo': it passes the move to Black.",
      "With the opposition, your king can step to the side and forward.",
      "Lead with the king; push the pawn only when the square in front is safe.",
    ],
    outro: "The opposition decides most king and pawn endings. Keep a spare pawn move in reserve when you can.",
  },
  {
    kind: "endgame",
    id: "key-squares",
    title: "Key squares",
    intro:
      "For a pawn on e4, the key squares are d6, e6 and f6: if your king reaches one of them, the pawn queens whatever Black does. Get there.",
    fen: "8/4k3/8/3K4/4P3/8/8/8 w - - 0 1",
    goal: "promote",
    moves: 15,
    result: "win",
    tips: ["Go around the black king rather than at it.", "Once your king stands on a key square, the rest is simple: king first, then the pawn."],
    outro: "Aim for the key squares, not the pawn's next square. The pawn can wait.",
  },
  {
    kind: "endgame",
    id: "rook-pawn-draw",
    title: "The rook pawn draw",
    intro: "A pawn on the edge is the weakest: if the defending king reaches the corner, there's no way through. You're Black. Hold the draw.",
    fen: "7k/8/6K1/7P/8/8/8/8 b - - 0 1",
    goal: "draw",
    moves: 10,
    result: "draw",
    tips: ["Stay in the corner: shuffle between h8 and g8.", "If White pushes the pawn to h7 with your king on h8, it's stalemate."],
    outro: "When you're the one with the rook pawn, remember this: get your king in front before the defender does.",
  },
  {
    kind: "endgame",
    id: "two-goals",
    title: "Two goals at once",
    intro:
      "A famous study: White's king looks hopelessly far from Black's pawn. But a king moving diagonally can head for two places at once: towards the pawn, and towards its own pawn's support. Draw it.",
    fen: "7K/8/k1P5/7p/8/8/8/8 w - - 0 1",
    goal: "draw",
    moves: 10,
    result: "draw",
    tips: ["Move along the diagonal towards the centre.", "If Black takes your pawn, you're in the square of theirs; if Black runs, support your pawn."],
    outro: "This idea, from a study by Richard Réti in 1921, shows how far a king can reach. Count diagonally.",
  },
  {
    kind: "endgame",
    id: "defend-opposition",
    title: "Defending with the opposition",
    intro: "Now you're the defender. Only one move holds the draw here: face White's king so that White has to give way. Then keep facing it.",
    fen: "8/8/4k3/8/8/3K4/4P3/8 b - - 0 1",
    goal: "draw",
    moves: 12,
    result: "draw",
    tips: [
      "Kings facing each other with one square between: step to d5, opposite the king on d3.",
      "Stay in front of the pawn, and answer White's king moves by facing it.",
      "When the pawn reaches the sixth rank with check, step back to the eighth rank in front of it.",
    ],
    outro: "Defenders draw a lot of these. If the attacker's king isn't ahead of its pawn, keep facing it.",
  },
  {
    kind: "endgame",
    id: "queen-vs-centre-pawn",
    title: "Queen against a pawn on the seventh",
    intro:
      "Black's pawn is one step from queening, but a queen beats a centre pawn: check, force the king in front of the pawn, and bring your king closer each time. Win it.",
    fen: "8/8/8/8/1K6/8/3pk3/7Q w - - 0 1",
    goal: "win",
    moves: 25,
    result: "win",
    tips: [
      "Check or pin until the king has to stand on the pawn's square, d1.",
      "That buys one move for your king. Repeat.",
      "Once your king is close, win the pawn and mate.",
    ],
    outro: "This works against centre and knight pawns. Against a bishop or rook pawn the defender has a stalemate trick, which is next.",
  },
  {
    kind: "endgame",
    id: "queen-vs-bishop-pawn",
    title: "The stalemate trick",
    intro:
      "Against a bishop pawn, the defender doesn't have to step in front: when the queen gives check, the king can go to the corner, and taking the pawn would leave no legal move. You're Black. Hold the draw.",
    fen: "6K1/8/8/8/8/8/2pk4/7Q b - - 0 1",
    goal: "draw",
    moves: 12,
    result: "draw",
    tips: ["Keep the pawn on c2 and your king next to it.", "When checked, look for the corner square: if the queen takes the pawn there, it's stalemate."],
    outro: "Against rook pawns the same trick works. As the attacker, bring your king closer first when it's near enough.",
  },
  {
    kind: "endgame",
    id: "lucena",
    title: "The Lucena position: building a bridge",
    intro:
      "The most important rook ending to win. Your pawn is on the seventh and your king in front of it, but checks keep it boxed in. Use your rook as a shield: cut the black king off, then block the checks with the rook on the fourth rank.",
    fen: "1K1k4/1P6/8/8/8/8/r7/2R5 w - - 0 1",
    goal: "promote",
    moves: 15,
    result: "win",
    tips: ["Check the black king one file further away first.", "Move your rook to the fourth rank.", "Walk your king out; when the checks come, block with the rook."],
    outro: "If you reach the Lucena, you've won. Every rook ending player knows the bridge.",
  },
  {
    kind: "endgame",
    id: "philidor",
    title: "The Philidor position: the third-rank defence",
    intro:
      "The most important rook ending to draw. Keep your rook on your third rank (here the sixth) so White's king can't come forward. When the pawn steps onto that rank, go to the back and check from behind.",
    fen: "4k3/R7/1r6/3KP3/8/8/8/8 b - - 0 1",
    goal: "draw",
    moves: 12,
    result: "draw",
    tips: ["Wait with the rook along the sixth rank.", "Once the pawn reaches e6, your rook goes to the first rank and gives checks from behind."],
    outro: "With the Philidor and the Lucena you know the two positions most rook endings come down to.",
  },
  {
    kind: "endgame",
    id: "rook-behind-passer",
    title: "Rooks belong behind passed pawns",
    intro: "Your rook is behind your passed pawn: every push makes it stronger, while Black's rook in front is stuck guarding. Bring your king over and win.",
    fen: "8/r5k1/P7/8/8/1K6/8/R7 w - - 0 1",
    goal: "win",
    moves: 40,
    result: "win",
    tips: ["Your rook keeps the black rook tied to the pawn.", "March your king towards the pawn; the black king can't be in two places."],
    outro: "Behind the passed pawn: yours to push it, theirs to stop it.",
  },
  {
    kind: "endgame",
    id: "wrong-rook-pawn",
    title: "The wrong bishop",
    intro: "Bishop and rook pawn can't win if the bishop doesn't control the promotion square and the defending king reaches the corner. You're Black. Hold it.",
    fen: "7k/8/6KP/8/8/8/8/5B2 b - - 0 1",
    goal: "draw",
    moves: 8,
    result: "draw",
    tips: ["Stay on h8 and g8.", "White can't drive you out without stalemating you."],
    outro: "When you're the one with the extra bishop, check the corner's colour before trading into this.",
  },
  {
    kind: "endgame",
    id: "opposite-bishops",
    title: "Opposite-coloured bishops",
    intro: "Bishops on different colours draw even a pawn down: your bishop and king blockade squares the other bishop can never attack. Hold the draw.",
    fen: "8/8/4k3/2b5/4PK2/3B4/8/8 b - - 0 1",
    goal: "draw",
    moves: 12,
    result: "draw",
    tips: ["Put your king in front of the pawn on the squares White's bishop doesn't cover.", "Your bishop watches the pawn's path from a distance."],
    outro: "If you're behind, trading into opposite-coloured bishops is often the way to save the game.",
  },
  {
    kind: "endgame",
    id: "outside-passer",
    title: "The outside passed pawn",
    intro: "Your a-pawn is far from the other pawns. Push it to drag Black's king away, then your king eats the pawns on the other side.",
    fen: "8/8/4k1p1/7p/P6P/4K1P1/8/8 w - - 0 1",
    goal: "win",
    moves: 30,
    result: "win",
    tips: ["Advance the a-pawn while your king stays central.", "When the black king goes after it, march your king to the kingside pawns."],
    outro: "An outside passed pawn wins most king and pawn endings: it's a decoy the defender can't ignore.",
  },
  {
    kind: "endgame",
    id: "trade-into-pawn-ending",
    title: "Trade into a won pawn ending",
    intro: "You're a pawn up with rooks on. Swap them off: in a pawn ending an extra pawn usually wins, and the defender's counterplay disappears.",
    fen: "3r4/pp2kppp/8/8/2P5/8/PP3PPP/3R2K1 w - - 0 1",
    goal: "win",
    moves: 40,
    result: "win",
    tips: ["Offer the trade on the open file.", "Then bring your king to the centre and make a passed pawn with your extra pawn."],
    outro: "When you're ahead, every trade brings a won ending closer. Check first that the pawn ending is really won.",
  },
  {
    kind: "endgame",
    id: "shouldering",
    title: "Shouldering",
    intro: "Both kings are racing to the a-pawns. Yours wants to take on a7 and queen; Black's wants to reach c7 in time to shut yours in. The shortest route isn't the right one: take the route that also gets in the other king's way.",
    fen: "8/p4K2/P7/8/8/8/1k6/8 w - - 0 1",
    goal: "win",
    moves: 30,
    result: "win",
    tips: [
      "Going straight along the seventh rank lets Black's king come up the board and reach c7 in time.",
      "Go on the diagonal: e6, then d5. On d5 your king stands in the black king's path, and it has to go round.",
      "Then c6, b7 and take on a7. If Black's king isn't on c7 or c8 by then, the pawn queens.",
    ],
    outro: "This is shouldering: using your king's body to make the other king take the long way. It decides a great many pawn and rook endings. The position is from Schlage against Ahues, Berlin 1921, where White went the wrong way and only drew.",
  },
  {
    kind: "endgame",
    id: "active-king",
    title: "Activate the king",
    intro: "You're a pawn up with only kings and pawns left. The pawns don't win this by themselves: the king does. Bring it to the middle of the board before you push anything.",
    fen: "8/p4kp1/8/8/8/8/PP3KP1/8 w - - 0 1",
    goal: "win",
    moves: 40,
    result: "win",
    tips: [
      "Walk the king up the board first: e3, d4, and on towards Black's queenside pawn.",
      "When Black's king has to choose a side, go to the other one.",
      "Push pawns only when your king is in front of them, or when the enemy king can't get back.",
    ],
    outro: "In the endgame the king is worth about as much as a knight or bishop. The side whose king reaches the centre first usually wins the pawn ending.",
  },
  {
    kind: "endgame",
    id: "cut-off-king",
    title: "Cutting the king off",
    intro: "Rook and pawn against rook. Your rook on the e-file is a fence: Black's king can't cross it to get in front of your pawn. Keep the fence up and walk the pawn in with your king.",
    fen: "r7/3k4/8/6PK/8/8/8/4R3 w - - 0 1",
    goal: "promote",
    moves: 30,
    result: "win",
    tips: [
      "Leave the rook on the e-file. As long as Black's king can't cross it, it can't help.",
      "Advance the king and pawn together, the king in front or beside.",
      "When Black's rook starts checking, shelter in front of your pawn or walk towards the rook. If you get stuck on the eighth rank, it's the Lucena position: build a bridge.",
    ],
    outro: "A king cut off by two files from a pawn that has reached the fifth rank is too far away. Cutting the king off is the first thing to look for in any rook ending.",
  },
  {
    kind: "endgame",
    id: "rook-vs-pawn",
    title: "Rook against pawn",
    intro: "A rook against a single pawn wins only if your king gets back in time. The rook can't stop a pawn that has its king beside it, so every move counts: start running.",
    fen: "8/6K1/8/8/2kp4/8/8/7R w - - 0 1",
    goal: "win",
    moves: 25,
    result: "win",
    tips: [
      "The king first. It heads for the pawn's path by the shortest route: f6, e5 and on.",
      "Don't waste moves on rook checks: they push Black's king where it wants to go.",
      "Once your king is close, the rook attacks the pawn from behind or from the side, and it falls.",
    ],
    outro: "The rule of thumb: count the moves your king needs to reach the pawn, and the moves the pawn and its king need to queen. When it's close, it depends on whose turn it is.",
  },
  {
    kind: "endgame",
    id: "vancura",
    title: "The Vancura position",
    intro: "White's rook is stuck in front of its own a-pawn, and White's king wants to walk over and free it. You hold the draw by attacking the pawn from the side: your rook stays on the sixth rank and your king stays on g7 or h7.",
    fen: "R7/6k1/P4r2/6K1/8/8/8/8 b - - 0 1",
    goal: "draw",
    moves: 20,
    result: "draw",
    tips: [
      "Keep the rook on the sixth rank, attacking the pawn from the side: White's rook can't leave a8 without losing it.",
      "If White's king comes to defend the pawn, check it from the side. It has nowhere to hide, and when it walks away you go back to the sixth rank.",
      "If the pawn steps to a7, put your rook behind it on the a-file at once, and keep your king on g7 or h7 so the rook can't check and promote.",
    ],
    outro: "Josef Vančura published this in 1924. It is why an extra rook's pawn, with the rook in front of it, is so often only a draw.",
  },
  {
    kind: "endgame",
    id: "keep-the-rooks",
    title: "When not to trade",
    intro: "You're a pawn down with all the pawns on one side. With rooks on the board this is a draw. Without them it's lost: a pawn ending a pawn down nearly always is. So the one thing you must not do is trade rooks.",
    fen: "3r4/5pk1/6p1/8/8/5PP1/R4K1P/8 b - - 0 1",
    goal: "draw",
    moves: 25,
    result: "draw",
    tips: [
      "Keep your rook active: behind White's pawns or on an open file, where it can check and attack.",
      "Never offer a rook trade, and move away if White offers one.",
      "Keep your king in front of White's pawns, and leave your own pawns where they are unless you have to move them.",
    ],
    outro: "Before any trade in an ending, ask what's left afterwards. Rook endings are the most drawish of all; pawn endings are the least.",
  },
  {
    kind: "endgame",
    id: "connected-pawns",
    title: "Two connected passed pawns",
    intro: "Two connected passed pawns that have both reached the sixth rank beat a rook by themselves: whichever one the rook stops, the other goes through. Black's king is too far away to help.",
    fen: "8/6k1/1PP5/8/8/8/6K1/r7 w - - 0 1",
    goal: "promote",
    moves: 15,
    result: "win",
    tips: [
      "Push one pawn to the seventh. When the rook goes in front of it or behind it, push the other.",
      "The rook can take one pawn, never both: while it deals with one, the other queens.",
      "Your king isn't needed. Just keep it away from a check that would win a pawn.",
    ],
    outro: "On the sixth rank, side by side, two pawns are worth more than a rook. One rank further back the rook stops them, so in these endings a single move decides.",
  },
  {
    kind: "endgame",
    id: "queen-vs-rook",
    title: "Queen against rook",
    intro: "Queen against rook is a win, but the rook is safe while it stays next to its king. This is the key position, found by Philidor in 1777. If it were Black's move, any rook move would lose the rook. It's your move, so the task is to reach the same position with Black to move.",
    fen: "1k6/1r6/2K5/Q7/8/8/8/8 w - - 0 1",
    goal: "win",
    moves: 20,
    result: "win",
    tips: [
      "Lose a move with three queen moves: check on e5, check on a1 (or h8), then back to a5.",
      "Now Black must move the rook away from the king, and a queen check that also attacks the rook wins it.",
      "After each rook move, look for the check that forks king and rook.",
    ],
    outro: "The method is always the same: force the rook away from its king, then fork. Strong players still find this ending hard against the clock, so it's worth knowing this one position by heart.",
  },
  {
    kind: "endgame",
    id: "bishop-knight-mate",
    title: "Bishop and knight: the last steps",
    intro: "Bishop and knight can force mate, but only in a corner the bishop can attack. Your bishop is on dark squares and h8 is a dark corner, so the king is already where you want it. Finish the job without letting it out.",
    fen: "6k1/8/5K2/8/4N3/2B5/8/8 w - - 0 1",
    goal: "mate",
    moves: 14,
    result: "win",
    tips: [
      "Keep your king on f6 or g6: it takes f7, g7 and h7 away.",
      "The knight and bishop take the last squares, and one of them gives the final check.",
      "Before each move, make sure Black still has a move unless it's mate: stalemate is the only way to spoil it.",
    ],
    outro: "The full mate from the middle of the board takes about thirty moves: you drive the king to an edge, then walk it along to the corner of your bishop's colour. This last step is the part to know.",
  },
  {
    kind: "endgame",
    id: "knight-vs-bad-bishop",
    title: "Knight against bad bishop",
    intro: "Material is level, but every black pawn stands on a light square, the colour of Black's bishop. The bishop can only defend. Your knight can attack all of those pawns, and your king can walk in on the dark squares, which the bishop can never touch.",
    fen: "8/8/2b1k3/1p1p1p1p/1P1K1P1P/4N3/8/8 w - - 0 1",
    goal: "win",
    moves: 40,
    result: "win",
    tips: [
      "Go in with the king on the dark squares: c5 first.",
      "Use the knight to attack a pawn the bishop must defend, so the bishop runs out of safe moves.",
      "When Black has to move and every move gives something up, take what's offered. That's zugzwang.",
    ],
    outro: "A bishop is bad when its own pawns are fixed on its colour. Before you trade into an ending, look at which colour the pawns stand on.",
  },
];

export const ENDGAME_ITEMS: EndgameItem[] = [...NEW, ...MORE_ENDGAMES, ...PLAN10_ENDGAMES];

export const ENDGAME_SECTIONS: EndgameSection[] = [
  {
    id: "mates",
    title: "Basic mates",
    blurb: "Finish with what's left on the board.",
    kinds: ["queen", "rook"],
    items: ["queen-mate", "rook-mate", "two-rooks-mate", "two-bishops-mate", "bishop-knight-mate", "bishop-knight-full", "two-knights-draw"],
  },
  {
    id: "pawns",
    title: "King and pawn",
    blurb: "The endings everything else turns into.",
    kinds: ["pawn"],
    items: ["pawn-promotion", "square-of-the-pawn", "opposition", "key-squares", "defend-opposition", "rook-pawn-draw", "knight-pawn-win", "two-goals", "shouldering", "active-king", "protected-passer", "split-pawns", "breakthrough", "triangulation", "trebuchet", "mined-squares"],
  },
  {
    id: "queen-pawn",
    title: "The queen in the endgame",
    blurb: "Against a pawn that queens one move too late, and against a rook.",
    kinds: ["queen"],
    items: ["queen-vs-centre-pawn", "queen-vs-bishop-pawn", "queen-vs-rook-pawn-win", "queen-vs-rook", "queen-vs-two-rooks", "queen-pawn-vs-queen"],
  },
  {
    id: "rooks",
    title: "Rook endings",
    blurb: "The most common endings in chess.",
    kinds: ["rook", "rookMinor", "rookVsMinor"],
    items: ["lucena", "philidor", "short-side", "back-rank-defence", "passive-rook-loses", "rook-behind-passer", "cut-off-king", "rule-of-five", "frontal-defence", "rook-vs-pawn", "rook-in-front-draw", "skewer-trick", "vancura", "rook-pawn-king-in-front", "rook-pawn-cut-off", "keep-the-rooks", "four-against-three", "connected-pawns", "rook-two-connected-pawns", "rook-f-h-pawns", "outside-pawn-rook-in-front", "outside-pawn-rook-at-side", "umbrella", "two-pawns-sixth-vs-rook", "rook-vs-connected-pawns-draw"],
  },
  {
    id: "minors",
    title: "Bishops and knights",
    blurb: "Colours, corners and blockades.",
    kinds: ["knightVsBishop", "bishops", "knights", "minor"],
    items: ["wrong-rook-pawn", "opposite-bishops", "opposite-bishops-two-pawns", "knight-vs-bad-bishop", "knight-vs-rook-pawn", "centurini", "knight-pawn-vs-knight", "bishop-vs-pawns", "knight-wrong-rook-pawn", "bishop-pawn-vs-knight", "knight-pawn-vs-bishop"],
  },
  {
    id: "rook-minor",
    title: "Rook against bishop or knight",
    blurb: "Usually a draw, if the defender knows which corner to run to.",
    kinds: ["rookVsMinor"],
    items: ["rook-vs-bishop-right-corner", "rook-vs-bishop-wrong-corner", "rook-pawn-vs-bishop", "rook-vs-knight", "two-minors-vs-rook", "rook-bishop-vs-rook-win", "rook-bishop-vs-rook-cochrane"],
  },
  {
    id: "practical",
    title: "Practical endings",
    blurb: "Turning an advantage into a win.",
    kinds: ["pawn", "rook"],
    items: ["outside-passer", "trade-into-pawn-ending", "fortress-queen", "pawn-up-queens", "converting-the-exchange", "bishop-pair-ending"],
  },
  {
    id: "famous",
    title: "Famous studies and endings",
    blurb: "Positions every strong player has seen: three studies, and five endings from games between the great players.",
    kinds: [],
    items: ["reti-study", "saavedra", "lasker-steps", "capablanca-tartakower", "rubinstein-lasker", "botvinnik-fischer", "fischer-taimanov", "kotov-botvinnik"],
  },
];

/** Every exercise in the course, in order, from this file and the basics track. */
export function courseItems(): { item: EndgameItem; section: EndgameSection }[] {
  const all = new Map<string, EndgameItem>([...BASICS_ITEMS.filter((i): i is EndgameItem => i.kind === "endgame"), ...ENDGAME_ITEMS].map((i) => [i.id, i]));
  return ENDGAME_SECTIONS.flatMap((section) => section.items.map((id) => ({ item: all.get(id)!, section })));
}

export function courseItem(id: string) {
  return courseItems().find((x) => x.item.id === id) ?? null;
}

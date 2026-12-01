/**
 * A short lesson for every puzzle theme (PLAN-4 phase 35): what it is, how to
 * spot it, one or two examples to play on the board, then the puzzles.
 *
 * The named mates have their own lessons in the basics track; these are the
 * tactics and the kinds of endgame. Examples marked "from a game" come from
 * the Lichess puzzle collection (CC0); the rest were set up for the lesson.
 * src/data/tactics.test.ts replays every line, and the engine check
 * (npm run validate:lessons) confirms each first move wins what the note says.
 *
 * The lessons for ideas that are not a puzzle theme (overloading, the windmill and so on) are in
 * tactic-ideas.ts; TACTIC_LESSONS holds both.
 */
import { themeLabel } from "@/lib/training/takeaway";
import { TACTIC_IDEAS } from "./tactic-ideas";

export interface TacticExample {
  /** The position, with the side that has the tactic to move. */
  fen: string;
  /** The line in UCI: your move, the reply, your move, and so on. */
  line: string[];
  /** Other first moves that work just as well. */
  also?: string[];
  /** What happened and why, shown once the line has been played. */
  note: string;
  /** What the engine check expects for the side to move after the line: a mate, a clear material gain, or a draw saved from a lost position. */
  claim: "mate" | "wins" | "draws";
}

export interface TacticLesson {
  /** The puzzle theme this lesson belongs to (src/lib/training/themes.json); for a lesson that is not a puzzle theme, its own id. */
  theme: string;
  /** The lesson's name, set only on a lesson that is not a puzzle theme. */
  title?: string;
  level?: "Beginner" | "Intermediate" | "Advanced" | "Master";
  /** For a lesson that is not a puzzle theme: the theme whose puzzles come nearest. */
  puzzles?: string;
  /** What it is, in a sentence or two. */
  what: string;
  /** How to spot it in your own games. */
  spot: string[];
  examples: TacticExample[];
  /** Where to go for more than puzzles. */
  more?: { label: string; href: string };
}

const THEME_LESSONS: TacticLesson[] = [
  {
    theme: "hangingPiece",
    what: "A piece that is attacked and not defended is free. Most games under 1000 are decided by one, and nothing else in this list matters until you stop missing them.",
    spot: [
      "Before every move, look at each enemy piece and ask: what guards it? An unguarded piece is a target even if nothing attacks it yet.",
      "After the opponent's move, ask what that piece used to guard. Pieces become free when their defender leaves.",
      "A check that also attacks a loose piece wins it.",
    ],
    examples: [
      {
        fen: "6k1/p4ppp/8/8/1r6/8/3B1PPP/R5K1 w - - 0 1",
        line: ["d2b4"],
        note: "The rook on b4 has no defender and the bishop attacks it. The pawn on a7 could be taken too, but a pawn can wait: a rook is five of them.",
        claim: "wins",
      },
      {
        fen: "rnbqkb1r/pp1ppppp/2p2n2/6B1/3P4/4P3/PPP2PPP/RN1QKBNR b KQkq - 0 3",
        line: ["d8a5", "b1c3", "a5g5"],
        note: "The bishop on g5 has no defender. The queen checks on a5 and attacks it along the fifth rank in the same move; White must deal with the check, and the bishop goes. This trap is in a real opening (1.d4 Nf6 2.Bg5 c6 3.e3).",
        claim: "wins",
      },
    ],
  },
  {
    theme: "fork",
    what: "One piece attacks two things at once, and only one of them can be saved. Knights are the best at it, because nothing can block a knight's attack, but every piece can fork, pawns included.",
    spot: [
      "Look for two enemy pieces a knight's jump from the same square, above all the king and something else.",
      "Any check that also attacks a second piece is a fork: the check has to be answered first.",
      "Loose pieces and an exposed king are what forks feed on.",
    ],
    examples: [
      {
        fen: "8/8/6nk/3K3p/8/8/6Q1/8 b - - 3 56",
        line: ["g6f4", "d5e4", "f4g2"],
        note: "From a game. The knight checks the king on d5 and attacks the queen on g2 from the same square. The king has to move, and the queen is lost.",
        claim: "wins",
      },
      {
        fen: "r5k1/6pp/8/8/8/8/6PP/3Q2K1 w - - 0 1",
        line: ["d1d5", "g8h8", "d5a8"],
        note: "A queen forks along lines. From d5 she checks the king on one diagonal and attacks the rook in the corner on the other.",
        claim: "wins",
      },
    ],
  },
  {
    theme: "pin",
    what: "A piece is pinned when moving it would expose something more valuable behind it on the same line. Pinned to the king, it can't move at all; pinned to a queen or rook, moving it costs material. A pinned piece is a bad defender and an easy target.",
    spot: [
      "Look for two enemy pieces on the same file, rank or diagonal with the more valuable one behind.",
      "Attack a pinned piece again, especially with a pawn: it can't run.",
      "A pinned piece doesn't really guard what it seems to guard.",
    ],
    examples: [
      {
        fen: "8/8/8/pRp1n2k/8/4K3/8/8 w - - 10 51",
        line: ["b5c5", "h5g6", "c5e5"],
        note: "From a game. The rook takes a pawn and, on the same rank, pins the knight against the king on h5. The knight can't move, nothing can defend it in time, and the rook takes it.",
        claim: "wins",
      },
      {
        fen: "6k1/4p1b1/7p/8/5R2/6K1/8/8 b - - 2 43",
        line: ["g7e5", "g3f3", "e5f4"],
        note: "From a game. The bishop attacks the rook, and the rook can't step away because its king stands behind it on the same diagonal. Black wins a rook for a bishop.",
        claim: "wins",
      },
    ],
  },
  {
    theme: "skewer",
    what: "A pin turned round: the more valuable piece is in front. It is attacked, has to move, and the piece behind it is taken.",
    spot: [
      "Look for the king and another piece on the same line with nothing between them.",
      "A check along a file, rank or diagonal with a piece further down it is a skewer.",
      "It happens most in endgames, when the board is empty and lines are long.",
    ],
    examples: [
      {
        fen: "8/8/8/b2k4/7R/2p5/2Kp4/8 w - - 10 57",
        line: ["h4h5", "d5d4", "h5a5"],
        note: "From a game. The rook checks along the fifth rank. When the king steps off it, the bishop at the other end of the rank is taken.",
        claim: "wins",
      },
      {
        fen: "2Q5/1K6/8/3k4/8/8/q4n2/8 w - - 28 76",
        line: ["c8g8", "d5e4", "g8a2"],
        note: "From a game. The queen checks along the long diagonal from g8. The king must leave it, and Black's queen on a2, at the far end of the same diagonal, is lost.",
        claim: "wins",
      },
    ],
  },
  {
    theme: "discoveredAttack",
    what: "One piece moves out of the way and uncovers an attack from the piece behind it. The piece that moved makes a threat of its own, so two things are attacked at once.",
    spot: [
      "Look for your own piece standing between one of your rooks, bishops or queen and an enemy piece.",
      "The piece in front should move with a threat: a check, a capture, or an attack on something big.",
      "In your opponent's position, be wary of any piece of theirs lined up behind another.",
    ],
    examples: [
      {
        fen: "1r6/1b3p2/1R6/4P1k1/8/5P2/6K1/4B3 b - - 3 65",
        line: ["b7f3", "g2f3", "b8b6"],
        note: "From a game. The bishop on b7 stands between Black's rook and White's. It leaves with a check that has to be answered, and the rook behind it takes on b6.",
        claim: "wins",
      },
      {
        fen: "2k5/2n5/4q3/4Pr1P/6Q1/8/6P1/4R2K b - - 8 62",
        line: ["f5f1", "e1f1", "e6g4"],
        note: "From a game. The rook on f5 is between the two queens. It moves away with check, and when White takes it, Black's queen takes White's.",
        claim: "wins",
      },
    ],
  },
  {
    theme: "discoveredCheck",
    what: "A discovered attack where the uncovered piece gives check. The piece that moved can go anywhere and take anything, even something that is defended, because the check has to be answered first.",
    spot: [
      "Look for your piece standing between your rook, bishop or queen and the enemy king.",
      "Then ask what that piece could take or attack if the opponent had no time to respond.",
    ],
    examples: [
      {
        fen: "8/5pkp/p7/1r6/3N4/8/1B3PPP/6K1 w - - 0 1",
        line: ["d4b5"],
        note: "The knight stands between the bishop and the king. When it takes the rook, the bishop gives check, so the pawn on a6 has no time to take the knight back.",
        claim: "wins",
      },
      {
        fen: "4k3/8/q7/8/4B3/8/8/4R1K1 w - - 0 1",
        line: ["e4d3", "e8d8", "d3a6"],
        also: ["e4b7"],
        note: "The bishop steps off the e-file onto a square that attacks the queen, and the rook behind it gives check. Black can't take the bishop and can't save the queen: the check comes first.",
        claim: "wins",
      },
    ],
  },
  {
    theme: "doubleCheck",
    what: "A discovered check where the piece that moves gives check as well. Two pieces check at once, so the king must move: nothing can block or capture both.",
    spot: [
      "It is a discovered check in which the moving piece lands on a checking square.",
      "Because only king moves are legal in reply, count the king's squares. If there are none, it is mate, however many pieces could have taken.",
    ],
    examples: [
      {
        fen: "6q1/6bk/3Q4/p4P1b/4N3/P4NKP/8/8 b - - 2 40",
        line: ["g7e5", "g3f2", "e5d6"],
        note: "From a game. The bishop checks from e5 and uncovers the queen's check down the g-file. The king has to move, and the bishop then takes the queen on d6.",
        claim: "wins",
      },
      {
        fen: "3qkb2/3p1pp1/8/8/4N3/8/8/4R1K1 w - - 0 1",
        line: ["e4f6"],
        also: ["e4d6"],
        note: "Knight and rook both give check. The pawn on g7 could take the knight, but that wouldn't stop the rook, so only a king move counts, and the king has none. Double check is how a couple of pieces mate a king surrounded by defenders.",
        claim: "mate",
      },
    ],
  },
  {
    theme: "trappedPiece",
    what: "A piece with no safe square is lost as soon as it is attacked, however well placed it looked.",
    spot: [
      "Knights on the edge, bishops that have gone after a rook's pawn, and queens that have taken a pawn deep in your position are the usual victims.",
      "Count the piece's safe squares. If there are none, attack it with something cheaper.",
      "Before your own piece goes somewhere adventurous, check its way back.",
    ],
    examples: [
      {
        fen: "8/7k/6pp/8/3b2N1/6PP/7K/8 b - - 3 52",
        line: ["h6h5", "g4f6", "d4f6"],
        note: "From a game. The pawn attacks the knight, and every square it can jump to is covered: the bishop guards e5, e3, f2 and f6, and the king guards h6.",
        claim: "wins",
      },
      {
        fen: "r5k1/pb3ppp/4p3/8/7N/5P2/P5PP/R5K1 b - - 0 1",
        line: ["g7g5", "g1f2", "g5h4"],
        note: "A knight on the rim. Its only squares are f5 and g6, and Black's pawns cover both, so one pawn move wins it.",
        claim: "wins",
      },
    ],
  },
  {
    theme: "deflection",
    what: "A defender is forced away from the thing it guards, by a check, a capture or a threat it has to answer.",
    spot: [
      "Find the piece that holds the opponent's position together: the one guarding the back rank, a loose piece, or a mating square.",
      "Ask what happens if it has to move, then look for a check or capture that makes it.",
      "A piece doing two jobs can't do both.",
    ],
    examples: [
      {
        fen: "2r3k1/2q2ppp/8/8/8/2Q4P/5PP1/4R1K1 w - - 0 1",
        line: ["c3c7"],
        also: ["e1e8"],
        note: "The rook on c8 has two jobs: guarding the queen and guarding the back rank. It can't do both. White simply takes the queen, and if the rook takes back, Re8 is mate. (Checking on e8 first also wins the queen, for a rook.)",
        claim: "wins",
      },
      {
        fen: "8/8/3kp3/2Rb4/3K4/P7/8/8 b - - 6 55",
        line: ["e6e5", "d4c3", "d6c5"],
        note: "From a game. White's king is the rook's only defender. The pawn check drives it away, and the rook falls.",
        claim: "wins",
      },
    ],
  },
  {
    theme: "attraction",
    what: "The opposite of deflection: a piece, usually the king, is lured onto a bad square, often by a sacrifice it has to accept.",
    spot: [
      "Ask where you would like the enemy king or queen to stand, for a fork, a pin or a mate.",
      "Then look for a check or capture on that square that has to be taken.",
    ],
    examples: [
      {
        fen: "5rk1/ppq3pp/8/8/3N4/8/PP4PP/5Q1K w - - 0 1",
        line: ["f1f8", "g8f8", "d4e6", "f8e7", "e6c7"],
        note: "The queen takes the rook, and the king has to take back. That puts it on f8, a knight's fork away from its own queen. White ends up a knight ahead.",
        claim: "wins",
      },
      {
        fen: "8/4k3/3r1b2/8/8/3K2B1/8/5R2 w - - 47 69",
        line: ["g3d6", "e7d6", "f1f6"],
        note: "From a game. The king guards both the rook and the bishop. The bishop takes the rook with check; when the king takes back it is on d6, no longer next to f6, and the rook takes the bishop.",
        claim: "wins",
      },
    ],
  },
  {
    theme: "capturingDefender",
    what: "If a piece is guarded by one defender, take the defender. What it guarded is then free.",
    spot: [
      "For each thing you attack, find what defends it.",
      "If you can capture that defender, even at a small cost, do the sum: what you give against what then falls.",
      "The knight on f6 (or f3) guarding h7 (or h2) is the classic case.",
    ],
    examples: [
      {
        fen: "r4rk1/4qppp/5n2/6B1/8/3Q4/2B2PPP/R5K1 w - - 0 1",
        line: ["g5f6", "e7f6", "d3h7"],
        note: "The knight is the only thing guarding h7 against the queen and bishop lined up on the diagonal. Take it, and whichever way Black recaptures, the queen mates on h7.",
        claim: "mate",
      },
      {
        fen: "6k1/pp2bppp/2n5/1B6/8/8/5PPP/4R1K1 w - - 0 1",
        line: ["b5c6", "b7c6", "e1e7"],
        note: "The bishop on e7 is attacked by the rook and guarded only by the knight. The bishop takes the knight, and after the recapture the rook takes on e7.",
        claim: "wins",
      },
    ],
  },
  {
    theme: "interference",
    what: "A piece is put between an enemy piece and the square or piece it guards, cutting the line.",
    spot: [
      "Rooks, bishops and queens defend along lines, and a line can be blocked.",
      "The blocking piece needs to be safe, or to cost the opponent more to take than it is worth.",
    ],
    examples: [
      {
        fen: "7r/P5k1/2N5/8/8/8/6K1/8 w - - 0 1",
        line: ["c6b8", "h8b8", "a7b8q"],
        note: "The rook guards a8 along the back rank, so the pawn can't queen yet. The knight steps in between, protected by the pawn. If the rook takes it, the pawn takes back and queens on b8; if it doesn't, the pawn queens on a8.",
        claim: "wins",
      },
    ],
  },
  {
    theme: "clearance",
    what: "One of your own pieces is in the way of another. It gets out of the way with a threat, often by giving itself up, and the piece behind does the damage.",
    spot: [
      "Ask what your rook, bishop or queen could do if one of your own pieces weren't on the line or square it needs.",
      "Then move that piece with a check or a capture, so the opponent has no time to react.",
    ],
    examples: [
      {
        fen: "4r1k1/5ppp/8/8/4B3/7P/5PP1/4R1K1 w - - 0 1",
        line: ["e4h7", "g8h7", "e1e8"],
        note: "The bishop is in the rook's way. It leaves the file with a check, and the rook takes the unprotected rook on e8. White gave a bishop for a pawn and a rook.",
        claim: "wins",
      },
    ],
  },
  {
    theme: "xRayAttack",
    what: "A piece attacks or defends a square through another piece on the same line. When the piece in between moves or is taken, the one behind is already there.",
    spot: [
      "Two of your rooks on a file with an enemy rook between them still support each other.",
      "Count attackers and defenders through pieces, not just up to them.",
    ],
    examples: [
      {
        fen: "5k2/R7/bp6/3P4/4n3/1P6/r7/R4K2 w - - 0 45",
        line: ["a7a6", "a2a6", "a1a6"],
        note: "From a game. The rook on a1 looks blocked by Black's rook on a2, but it guards a6 through it. When that rook takes back on a6 it leaves the file open, and the rook on a1 takes it. White has won the bishop.",
        claim: "wins",
      },
    ],
  },
  {
    theme: "intermezzo",
    what: "An in-between move. Instead of the recapture everyone expects, you first play something the opponent must answer, usually a check, and recapture afterwards on better terms.",
    spot: [
      "Before recapturing, ask: do I have a check, or a threat bigger than the one I face?",
      "It matters most when two of your pieces are attacked: move one with check, then deal with the other.",
      "Expect it from your opponent too. A capture doesn't oblige anyone to take back at once.",
    ],
    examples: [
      {
        fen: "4r3/1k6/2R3p1/2B5/3r4/6P1/5P2/6K1 w - - 0 37",
        line: ["c6b6", "b7c8", "c5d4"],
        note: "From a game. Black has just taken on d4. If the bishop takes back at once, the king takes the rook on c6. So the rook moves away with check first, and then the bishop recaptures.",
        claim: "wins",
      },
      {
        fen: "8/5p2/5Bp1/5k1p/8/5PP1/r2RK3/8 b - - 0 41",
        line: ["a2d2", "e2d2", "f5f6"],
        note: "From a game. White has just taken on f6. If the king recaptures at once, White's rook takes the rook on a2. So Black trades rooks with check first, and then takes the bishop.",
        claim: "wins",
      },
    ],
  },
  {
    theme: "sacrifice",
    what: "Giving up material on purpose because what you get back is worth more: a mate, a bigger piece, or an attack that can't be stopped. A sacrifice is only good if you have seen what follows.",
    spot: [
      "Look at every check and every capture, including the ones that lose material at first sight.",
      "Follow the forced line to the end and count again there. If you can't see the end, it's a gamble.",
    ],
    examples: [
      {
        fen: "r1q3k1/pp3ppp/2n5/3N4/8/7P/5PP1/2RQ2K1 w - - 0 1",
        line: ["c1c6", "b7c6", "d5e7", "g8h8", "e7c8"],
        note: "The rook is given for the knight because that knight was the only guard of e7. Once it is gone the knight checks on e7, forking king and queen.",
        claim: "wins",
      },
    ],
  },
  {
    theme: "exposedKing",
    what: "A king with no pawns in front of it and few defenders nearby. Every check against it is a chance to win something, and the attacker rarely needs to sacrifice.",
    spot: [
      "Missing or advanced pawns in front of the king, and open lines towards it.",
      "Count attackers against defenders near the king. With more attackers, look at every check.",
      "Checks that also attack a second piece win it.",
    ],
    examples: [
      {
        fen: "r7/7k/8/8/8/8/5PPP/4Q1K1 w - - 0 1",
        line: ["e1e4", "h7g7", "e4a8"],
        note: "With no pawns around the king, the queen can check from almost anywhere. From e4 the check also hits the rook in the corner.",
        claim: "wins",
      },
    ],
  },
  {
    theme: "kingsideAttack",
    what: "An attack on a castled king. It needs more attackers than defenders near the king and a way in: an open file, a weakened pawn, or a sacrifice that makes one.",
    spot: [
      "A pawn in front of the king that has moved (h6, g6, f6) is a hook: something to attack, and a hole behind it.",
      "A defender that has left, usually the knight from f6 or f3.",
      "Your queen, a rook and a minor piece all pointing at the same two squares.",
    ],
    examples: [],
    more: { label: "The named checkmates show how these attacks end", href: "/train/basics" },
  },
  {
    theme: "attackingF2F7",
    what: "At the start of the game, f7 (f2 for White) is guarded only by the king. Until castling, a bishop on c4 and a knight or queen aimed at that square can win material or mate.",
    spot: [
      "An enemy king still on e8 with your bishop on the diagonal to f7.",
      "A knight that can reach g5 or e5, or a queen that can reach h5 or f3 or b3.",
      "As the defender: castle early, and don't let a second attacker reach f7 for free.",
    ],
    examples: [
      {
        fen: "4r1k1/pp3pbp/b5p1/3B4/6P1/4qN1P/PP1Q1RP1/6K1 w - - 1 27",
        line: ["d5f7", "g8h8", "f7e8"],
        note: "From a game. Even after castling, f7 is often guarded only by the king. The bishop takes it with check and attacks the rook on e8. If the king takes the bishop, the knight moves away with check from the rook on f2, and White's queen then takes Black's.",
        claim: "wins",
      },
    ],
  },
  {
    theme: "defensiveMove",
    what: "Sometimes the best move is the one that stops the opponent's threat. Finding it starts with seeing the threat at all.",
    spot: [
      "After every opponent's move ask what it threatens: which check, which capture, which mate.",
      "Then list the ways to meet it: take the attacker, block the line, move the target, defend it, or make a bigger threat of your own.",
      "A king with no escape square needs one (a move like h3) before the back rank is tested.",
    ],
    examples: [],
    more: { label: "Blunder check trains exactly this look", href: "/train/blunder-check" },
  },
  {
    theme: "quietMove",
    what: "A move that isn't a check or a capture but makes a threat that can't be met. They are the hardest tactics to see, because we look at checks and captures first.",
    spot: [
      "When no check or capture works, ask what you would play if you had two moves in a row. The first of them may be the quiet move.",
      "They work when the opponent's pieces are tied up and the king has no moves.",
    ],
    examples: [
      {
        fen: "5rk1/5p1p/5Pp1/6Q1/8/8/8/6K1 w - - 0 1",
        line: ["g5h6", "f8e8", "h6g7"],
        note: "No check, no capture: the queen simply steps to h6, and mate on g7 can't be stopped. Black had a free move and nothing to do with it.",
        claim: "mate",
      },
    ],
  },
  {
    theme: "zugzwang",
    what: "A position where every move makes things worse and passing isn't allowed. It decides many endgames: the side to move has to give way.",
    spot: [
      "Few pieces, and a defender whose every piece is doing a job it can't leave.",
      "If you could win only with the opponent to move, look for a waiting move that hands them the turn.",
      "King and pawn endings are full of it: the opposition is zugzwang by another name.",
    ],
    examples: [
      {
        fen: "8/5N2/3b4/3k1p2/3p1Pp1/3K2P1/8/8 w - - 2 58",
        line: ["f7d6", "d5d6", "d3d4"],
        note: "From a game. After the trade White's king takes on d4 and stands facing Black's with Black to move. Black's king has to step aside, and White's walks past it to the pawns.",
        claim: "wins",
      },
    ],
    more: { label: "The endgame course teaches the opposition", href: "/learn/endgames" },
  },
  {
    theme: "promotion",
    what: "A pawn that reaches the last rank becomes a queen. Getting it there is worth giving up almost anything else on the board.",
    spot: [
      "A pawn on the seventh rank: what stops it? Take, deflect or block that piece.",
      "The piece sitting in front of a passed pawn is tied to that square.",
      "Usually a queen, but check whether a knight would give a fork or avoid a stalemate.",
    ],
    examples: [
      {
        fen: "1r4k1/1P6/8/8/8/8/5PPP/2R3K1 w - - 0 1",
        line: ["c1c8", "b8c8", "b7c8q"],
        note: "The rook on b8 is the only thing in the pawn's way. The check on c8 forces it to take, and the pawn recaptures and queens.",
        claim: "wins",
      },
    ],
  },
  {
    theme: "advancedPawn",
    what: "A pawn on the sixth or seventh rank is a threat in itself. Tactics that would otherwise fail work because the pawn queens at the end of them.",
    spot: [
      "With a pawn two squares from queening, count the moves: can anything of theirs reach the queening square in time?",
      "Trades help the side with the far-advanced pawn: fewer pieces are left to stop it.",
    ],
    examples: [
      {
        fen: "8/r2R4/2P5/4p3/1P6/2k5/8/3K2b1 w - - 0 61",
        line: ["d7a7", "g1a7", "c6c7"],
        note: "From a game. White trades the rooks, and the pawn then steps to c7 with nothing able to stop it: the bishop can't cover c8.",
        claim: "wins",
      },
    ],
  },
  {
    theme: "mateIn1",
    what: "One move ends the game. These are missed in real games far more often than people think, usually because nobody looked.",
    spot: ["Look at every check you have, every move.", "For each check ask three things: can the king move, can the check be blocked, can the checking piece be taken?"],
    examples: [],
    more: { label: "The checkmate patterns give you the pictures to look for", href: "/train/basics" },
  },
  {
    theme: "mateIn2",
    what: "A first move that leaves the opponent no good answer, then mate. The first move is usually a check or a sacrifice, sometimes a quiet move that takes away the last escape square.",
    spot: ["Start from the king: which squares can it go to? Take them away or fill them.", "Try every check first, then every capture, then moves that threaten mate."],
    examples: [],
    more: { label: "Every named mate lesson ends with a mate in two", href: "/train/basics" },
  },
  {
    theme: "mateIn3",
    what: "Three moves, almost always all checks. The skill is holding the line in your head: your check, their only reply, your check, their only reply, mate.",
    spot: ["Only look at forcing moves, and write the opponent's replies down in your head as you go.", "If a reply isn't forced, the line probably isn't the one."],
    examples: [],
    more: { label: "Calculation trains following a line without moving the pieces", href: "/train/calculation" },
  },
  {
    theme: "pawnEndgame",
    what: "Only kings and pawns. One tempo decides everything, the king is a fighting piece, and an extra pawn usually wins.",
    spot: ["Count: can the pawn be caught? Use the square of the pawn.", "Get your king in front of your pawn, and take the opposition.", "An outside passed pawn draws the enemy king away from the others."],
    examples: [],
    more: { label: "The endgame course: the square, the opposition, key squares", href: "/learn/endgames" },
  },
  {
    theme: "rookEndgame",
    what: "Rooks and pawns: the most common ending of all, and the one with the most drawn positions. An active rook is worth more than a pawn.",
    spot: ["Rooks belong behind passed pawns, yours or theirs.", "Cut the enemy king off along a file or rank.", "Check from a distance: a rook far from the enemy king can't be chased."],
    examples: [],
    more: { label: "The endgame course: Lucena and Philidor", href: "/learn/endgames" },
  },
  {
    theme: "bishopEndgame",
    what: "Bishops and pawns. With bishops on the same colour an extra pawn often wins; with bishops on opposite colours even two extra pawns may not.",
    spot: ["Put your pawns on the colour your bishop doesn't use, so they don't block it.", "A bishop and a rook's pawn can't win if the queening corner is the wrong colour."],
    examples: [],
    more: { label: "The endgame course", href: "/learn/endgames" },
  },
  {
    theme: "knightEndgame",
    what: "Knights and pawns play much like pawn endings: an extra pawn usually wins, and the king's position matters most. Knights are slow, so far-apart passed pawns are hard for them.",
    spot: ["A knight can't lose a tempo: watch for zugzwang.", "Rook's pawns are the knight's worst enemy."],
    examples: [],
    more: { label: "The endgame course", href: "/learn/endgames" },
  },
  {
    theme: "queenEndgame",
    what: "Queens and pawns. The side with the further-advanced passed pawn is usually better, and the defender lives on checks.",
    spot: ["Before every move check for a queen trade into a won or lost pawn ending.", "Put your king where the checks run out: near the enemy queen or behind your own pawns."],
    examples: [],
    more: { label: "The endgame course", href: "/learn/endgames" },
  },
  {
    theme: "endgame",
    what: "Few pieces left. Kings come out and fight, passed pawns decide, and technique matters more than tricks.",
    spot: ["Activate the king first.", "Make a passed pawn and push it.", "When ahead, trade pieces, not pawns; when behind, trade pawns, not pieces."],
    examples: [],
    more: { label: "The endgame course", href: "/learn/endgames" },
  },
  {
    theme: "mateIn4",
    what: "Four moves to mate. The line is long but narrow: at each step the opponent has one reply, or two that lose in the same way. If you can see a mate in two, you can see this; it is the same thing done twice.",
    spot: ["Look for a king with no safe square and few defenders: that is where long mates live.", "Find the last picture first: where is the king mated, and by which piece? Then work backwards.", "Checks first. A quiet move in the middle of a mating line is rare, and it must threaten mate at once."],
    examples: [],
    more: { label: "Calculation trains following a line without moving the pieces", href: "/train/calculation" },
  },
  {
    theme: "mateIn5",
    what: "Five moves or more to mate. Nobody sees these at a glance: you see that the king cannot escape, and then you check each forced reply in turn. They often end in one of the named mates.",
    spot: ["The king is being driven: each check takes away the squares it came from.", "Count the defenders near the king against your attackers. Long mates need more attackers.", "When a line seems to run out, look for a sacrifice that brings the king forward one more square."],
    examples: [],
    more: { label: "The named mates: the pictures these lines end in", href: "/train/basics" },
  },
  {
    theme: "queensideAttack",
    what: "The king castled long, or stayed on the queenside, and you attack it there. A king on c1 or c8 has more to guard than one on g1: the a-pawn is undefended and the diagonal from the corner is often open.",
    spot: ["Open the b-file or the c-file: a pawn storm, or a sacrifice on b2, b7, c3 or c6.", "A bishop on the long diagonal aimed at b2 or b7 is worth a rook in an attack.", "The pawn on a2 or a7 has no defender but the king: a queen or knight landing next to it is often decisive."],
    examples: [],
    more: { label: "The kingside attack: the same ideas on the other wing", href: "/train/tactics/kingsideAttack" },
  },
  {
    theme: "collinearMove",
    what: "Two pieces that move the same way face each other on a line: rook against rook on a file, bishop against bishop on a diagonal, a queen against either. The natural move is to take. The collinear move does not take: the piece slides along the same line, nearer or farther, and stays in contact. It keeps its own guard, or steps out of one attack while keeping up its own.",
    spot: [
      "When your rook, bishop or queen faces one of theirs, you have three choices, not two: take, leave the line, or move along it.",
      "Moving along the line keeps the pressure on their piece. If it is pinned or overworked, it still cannot move away.",
      "A piece attacked from the side can often step along its own line to a square that is guarded, and lose nothing.",
    ],
    examples: [],
    more: { label: "The x-ray, the idea next door", href: "/train/tactics/xRayAttack" },
  },
  {
    theme: "castling",
    what: "Castling as a tactic. It is the only move that moves two pieces: it can bring a rook to an open file with check, attack a piece on the d-file, or take the king out of a pin, all in one move.",
    spot: ["Castling long puts a rook on the d-file at once. If something of theirs stands on that file undefended, look twice.", "You may castle when the rook is attacked, or passes over an attacked square. Only the king's squares matter.", "A king in a pin or a check line can sometimes walk out by castling, and the rook comes alive at the same time."],
    examples: [],
    more: { label: "The basics, where the rules of castling are", href: "/train/basics" },
  },
  {
    theme: "enPassant",
    what: "When a pawn moves two squares and lands beside your pawn, you may take it as if it had moved one, but only on the very next move. People forget it exists, and so it wins games: it opens a line, removes a guard, or gives a check nobody counted.",
    spot: ["After any two-square pawn move next to one of your pawns, ask what taking it would open.", "Taking en passant removes two pawns from one rank at once: a rook or queen on that rank may suddenly see through.", "It can be the only legal way out of a check, or the only move that gives mate."],
    examples: [],
    more: { label: "The basics, where the rule itself is", href: "/train/basics" },
  },
  {
    theme: "underPromotion",
    what: "Promoting to something that is not a queen. A knight is chosen because it gives a check or a fork that a queen cannot; a rook or a bishop is chosen because a queen would leave the other king with no move, and the game would be a draw by stalemate.",
    spot: ["Before promoting, look at where the new piece would give check: a knight checks from squares a queen does not.", "If their king has no moves left, a queen may stalemate it. Take a rook.", "A knight promotion that forks king and queen wins more than a queen that is simply taken."],
    examples: [],
    more: { label: "Promotion, in the endgame course", href: "/learn/endgames" },
  },
  {
    theme: "queenRookEndgame",
    what: "Only queens, rooks and pawns are left. Heavy pieces and open kings: king safety matters more here than pawns, and whoever checks first is usually the one attacking.",
    spot: ["Keep your king sheltered from checks before you go pawn hunting.", "Queen and rook on the same file or rank are a battery: against an open king it often mates.", "A rook on the seventh rank with the queen near is the strongest team on the board.", "Trading queens when you are a pawn up turns it into a rook ending: know whether that one is won."],
    examples: [],
    more: { label: "The endgame course", href: "/learn/endgames" },
  },
];

export const TACTIC_LESSONS: TacticLesson[] = [...THEME_LESSONS, ...TACTIC_IDEAS];

export const tacticLesson = (theme: string) => TACTIC_LESSONS.find((l) => l.theme === theme);

/** What a lesson is called: its own name, or the name of its puzzle theme. */
export const tacticTitle = (theme: string) => tacticLesson(theme)?.title ?? themeLabel(theme);

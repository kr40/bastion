/**
 * The middlegame and strategy course (PLAN-3 phase 25): short lessons for a
 * player under 1000, each a few minutes, built from three kinds of exercise:
 * find the move, choose the plan (with a reason for every option), and play
 * it out against the engine. Written for this app; every answer is checked by
 * src/data/strategy.test.ts (legality always, the engine when the validator is
 * run by hand with npm run validate:lessons).
 */

import { MORE_LESSONS } from "./strategy-more";
import { PLAN7_LESSONS } from "./strategy-plan7";
import { PLAN7_LESSONS_B } from "./strategy-plan7b";
import { PLAN7_LESSONS_C } from "./strategy-plan7c";
import { PLAN10_LESSONS } from "./strategy-plan10";
import { PLAN10_STRUCTURES } from "./strategy-plan10b";

export type StrategyStep =
  | { kind: "read"; text: string; fen?: string }
  | {
      kind: "find";
      fen: string;
      prompt: string;
      /** Moves that count, UCI. The engine's best is among them, and each is within half a pawn of it. */
      answers: string[];
      explain: string;
      /** The master game the position comes from, when it comes from one: which database game, and the move it was reached at. */
      game?: { db: number; id: number; ply: number; label: string };
    }
  | {
      kind: "choose";
      fen: string;
      prompt: string;
      /** Exactly one is right. Each option names the move it stands for, so the engine can check the claim. */
      options: { text: string; move: string; right: boolean; why: string }[];
    }
  | {
      kind: "play";
      fen: string;
      prompt: string;
      /** Your moves against the engine; at the end it must still rate the position as won for you. */
      moves: number;
    };

/** The parts of the course, in order. */
export const STRATEGY_GROUPS = [
  { id: "habits", title: "Habits", blurb: "What to check on every move, and how to finish a won game." },
  { id: "pieces", title: "Where pieces belong", blurb: "Files for rooks, squares for knights, diagonals for bishops." },
  { id: "pawns", title: "Pawn structure", blurb: "The pawns decide where the pieces go, and which side has a target." },
  { id: "attack", title: "Attack and defence", blurb: "The standard ways in to a castled king, and how to hold when it's your king." },
  { id: "planning", title: "Planning", blurb: "What to do when there's nothing to take." },
] as const;

export interface StrategyLesson {
  id: string;
  /** Which part of the course it belongs to (STRATEGY_GROUPS). */
  group: (typeof STRATEGY_GROUPS)[number]["id"];
  title: string;
  minutes: number;
  summary: string;
  /** A lesson to read, with the position shown and nothing to solve: for a subject no single move can teach. */
  reading?: true;
  steps: StrategyStep[];
}

export const STRATEGY_LESSONS: StrategyLesson[] = [
  {
    id: "checks-captures-threats",
    group: "habits",
    title: "Before every move: checks, captures, threats",
    minutes: 5,
    summary: "The three questions that stop most blunders, for your move and your opponent's.",
    steps: [
      {
        kind: "read",
        text: "Most games under 1000 are decided by a piece left where it can be taken. Before every move, ask three questions about both sides: Is there a check? Is there a capture? Is anything attacked? It takes ten seconds and saves games.",
      },
      {
        kind: "find",
        fen: "rnbqkbnr/pp2pppp/8/2pp4/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 0 3",
        prompt: "Black has just pushed a pawn to d5. Start with captures: what's the best move?",
        answers: ["e4d5"],
        explain: "Take it: exd5 removes Black's centre pawn, and if Black takes back with the queen, Nc3 attacks it and gains time. Captures first, always.",
      },
      {
        kind: "find",
        fen: "rnbqkbnr/pppp1ppp/8/8/4p3/5N2/PPPPPPPP/RNBQKB1R w KQkq - 0 3",
        prompt: "Now the threats: Black's pawn on e4 attacks something. Deal with it.",
        answers: ["f3d4", "f3g1"],
        explain: "The knight on f3 is attacked by a pawn, so it has to move. Nd4 puts it in the centre where nothing can chase it at once.",
      },
      {
        kind: "find",
        fen: "6k1/p4ppp/8/8/1r6/8/3B1PPP/R5K1 w - - 0 1",
        prompt: "Captures again: is anything of Black's unprotected?",
        answers: ["d2b4"],
        explain: "Bxb4: the rook had no defender. The pawn on a7 could be taken too, but a rook is worth five pawns. Look at every capture before choosing one.",
      },
      {
        kind: "find",
        fen: "rnbqkb1r/pp1ppppp/2p2n2/6B1/3P4/4P3/PPP2PPP/RN1QKBNR b KQkq - 0 3",
        prompt: "Checks: Black has one that wins a piece. Find it.",
        answers: ["d8a5"],
        explain: "Qa5+: the check also attacks the bishop on g5, which has no defender. White has to answer the check, and then the bishop is taken. A check that attacks something else is always worth a look.",
      },
    ],
  },
  {
    id: "count-before-capturing",
    group: "habits",
    title: "Count before you capture",
    minutes: 5,
    summary: "Attackers against defenders: when a capture wins, and when it just loses a piece.",
    steps: [
      {
        kind: "read",
        text: "Before taking something, count: how many of your pieces attack it, and how many of theirs defend it? If they have as many defenders as you have attackers, the first piece to capture usually loses. Count the values too: a knight for a pawn is a bad trade.",
      },
      {
        kind: "choose",
        fen: "r1bqkb1r/pppp1ppp/2n2n2/4p3/4P3/2N2N2/PPPP1PPP/R1BQKB1R w KQkq - 4 4",
        prompt: "The pawn on e5 looks loose. Should White take it?",
        options: [
          { text: "Nxe5: it's a free pawn", move: "f3e5", right: false, why: "It isn't free: the knight on c6 defends it. After Nxe5 Nxe5 you've given a knight for a pawn." },
          { text: "d4: challenge the centre instead", move: "d2d4", right: true, why: "One attacker, one defender: taking loses. d4 attacks e5 a second time and opens lines for your pieces." },
        ],
      },
      {
        kind: "find",
        fen: "3r2k1/5ppp/8/3p4/8/8/3R1PPP/3R2K1 w - - 0 1",
        prompt: "Two rooks attack the pawn on d5 and one defends it. Take it?",
        answers: ["d2d5"],
        explain: "Yes: Rxd5 Rxd5 Rxd5. Two attackers against one defender, so after all the trades you are a pawn ahead. Count both sides before the first capture, not after.",
      },
      {
        kind: "find",
        fen: "r4rk1/ppp2ppp/5n2/3p4/8/2N3P1/PPP2PBP/R4RK1 w - - 0 1",
        prompt: "Knight and bishop both attack d5. How many defenders does it have?",
        answers: ["c3d5", "g2d5"],
        explain: "One: the knight on f6. Two attackers beat one defender, so the pawn falls: take, Black takes back, and you take again.",
      },
    ],
  },
  {
    id: "develop-with-a-purpose",
    group: "habits",
    title: "Develop with a purpose",
    minutes: 5,
    summary: "Knights and bishops first, ideally with a threat; the queen comes later.",
    steps: [
      {
        kind: "read",
        text: "In the opening, every move should bring a new piece into play: knights and bishops first, then castle. The best developing moves come with a threat, because your opponent has to answer them instead of developing.",
      },
      {
        kind: "find",
        fen: "rnb1kbnr/pppp1ppp/8/4p3/4P2q/2N5/PPPP1PPP/R1BQKBNR w KQkq - 2 3",
        prompt: "Black's queen came out early. Develop a piece and make it move again.",
        answers: ["g1f3"],
        explain: "Nf3 develops a knight and attacks the queen. Black loses a move putting it somewhere safe, and you're ahead in development.",
      },
      {
        kind: "choose",
        fen: "r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3",
        prompt: "Which move fits the opening best?",
        options: [
          { text: "Bc4: a new piece, aiming at f7", move: "f1c4", right: true, why: "It develops the bishop to an active square and gets you a step closer to castling." },
          { text: "Qe2: protect e4 with the queen", move: "d1e2", right: false, why: "The queen blocks your own bishop and can be chased by Black's pieces. e4 isn't even attacked." },
          { text: "h4: gain space on the wing", move: "h2h4", right: false, why: "It develops nothing and loosens your own kingside. In the opening a move that brings no piece out is a move lost." },
        ],
      },
      {
        kind: "find",
        fen: "rnb1kbnr/ppp1pppp/8/3q4/8/8/PPPP1PPP/RNBQKBNR w KQkq - 0 3",
        prompt: "Black's queen stands in the middle of the board. Develop with a threat.",
        answers: ["b1c3"],
        explain: "Nc3 brings a knight out and attacks the queen, which has to move again. You've developed a piece and Black hasn't.",
      },
      {
        kind: "find",
        fen: "r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 3 3",
        prompt: "Black to move. Which piece comes out next?",
        answers: ["g8f6", "f8c5"],
        explain: "A knight to f6 or a bishop to c5: either brings a new piece out and gets Black a move closer to castling. Nothing else on the board matters yet.",
      },
    ],
  },
  {
    id: "king-shelter",
    group: "habits",
    title: "Leave your king's pawns alone",
    minutes: 4,
    summary: "The pawns in front of your castled king are its walls. Pushing them opens doors.",
    steps: [
      {
        kind: "read",
        text: "After you castle, the three pawns in front of your king are its shelter. Every push leaves squares behind it that no pawn can guard again. Push them only with a clear reason, never just to chase a piece.",
      },
      {
        kind: "choose",
        fen: "r1bq1rk1/ppp2ppp/2np1n2/2b1p3/2B1P3/2NP1N2/PPP2PPP/R1BQ1RK1 w - - 0 7",
        prompt: "Both sides have castled. What now?",
        options: [
          { text: "g4: gain space on the kingside", move: "g2g4", right: false, why: "It pulls a pawn away from your own king and leaves squares beside it that no pawn can guard again. The engine rates it about five pawns worse: it loses." },
          { text: "Bg5: develop the last piece and pin the knight", move: "c1g5", right: true, why: "It finishes your development and puts pressure on f6, without touching your king's shelter." },
        ],
      },
    ],
  },
  {
    id: "trade-when-ahead",
    group: "habits",
    title: "Trade when you're ahead",
    minutes: 4,
    summary: "With extra material, swap pieces: every trade makes your advantage count for more.",
    steps: [
      {
        kind: "read",
        text: "When you're ahead in material, trade pieces, especially queens. With fewer pieces your opponent has fewer chances to attack and trick you, and the extra piece decides the ending. When you're behind, do the opposite: keep pieces on.",
      },
      {
        kind: "choose",
        fen: "6k1/pp3pp1/7p/3q4/8/5N1P/PP2QPP1/6K1 w - - 0 1",
        prompt: "You're a knight up. Where should your queen go?",
        options: [
          { text: "Qe5: offer to trade queens", move: "e2e5", right: true, why: "If Black trades, you have a knight-up ending that wins easily. If not, your queen is active in the centre." },
          { text: "Qd2: keep the queens on", move: "e2d2", right: false, why: "Safe, but it keeps Black's most dangerous piece on the board. You're still better, but you've given up the simplest way to win." },
          { text: "Qd1: guard the back rank", move: "e2d1", right: false, why: "Qxd1+ wins your queen: it isn't protected there. Always check what the move leaves undefended." },
        ],
      },
    ],
  },
  {
    id: "passed-pawns",
    group: "habits",
    title: "Passed pawns must be pushed",
    minutes: 3,
    summary: "A pawn no enemy pawn can stop is worth pushing, especially when the king is far away.",
    steps: [
      {
        kind: "read",
        text: "A passed pawn has no enemy pawns in front of it or on the files next to it. The further it gets, the more it ties your opponent down. Count the square: if the enemy king can't reach the pawn's path in time, it queens on its own.",
      },
      {
        kind: "find",
        fen: "8/5k2/8/1P6/8/8/5K2/8 w - - 0 1",
        prompt: "Can Black's king catch your pawn? Play the winning move.",
        answers: ["b5b6"],
        explain: "b6! The black king is outside the pawn's square, so the pawn runs to b8 on its own. Any king move would let Black's king catch up.",
      },
      {
        kind: "find",
        fen: "8/5p2/4k1p1/P7/8/6P1/5PK1/8 w - - 0 1",
        prompt: "Your a-pawn is passed. Black's king is coming. What now?",
        answers: ["a5a6"],
        explain: "Push it at once. The pawn needs three moves to queen and Black's king is exactly one step too far away to catch it. Spend a move on anything else and the king gets there.",
      },
    ],
  },
  {
    id: "converting",
    group: "habits",
    title: "Converting an advantage",
    minutes: 6,
    summary: "Winning a won position: activate, simplify, and don't give counterplay.",
    steps: [
      {
        kind: "read",
        text: "Being ahead isn't the same as winning. Convert step by step: keep your pieces safe, bring your king into play in the ending, make a passed pawn, and trade when you can. No risks are needed.",
      },
      {
        kind: "play",
        fen: "6k1/5pp1/7p/8/8/8/5PPP/3R2K1 w - - 0 1",
        prompt: "You're a rook up. Play eight moves against the engine and keep it a clear win.",
        moves: 8,
      },
      {
        kind: "play",
        fen: "6k1/5ppp/8/8/8/8/5PPP/3Q2K1 w - - 0 1",
        prompt: "A queen up. Play ten moves: take pawns when it's safe, and don't stalemate.",
        moves: 10,
      },
      {
        kind: "play",
        fen: "6k1/6pp/8/8/8/5N2/5PPP/6K1 w - - 0 1",
        prompt: "A knight and a pawn up. Play ten moves: bring the king forward and keep everything protected.",
        moves: 10,
      },
      {
        kind: "play",
        fen: "8/5k2/8/8/8/8/PP3K2/8 w - - 0 1",
        prompt: "Two pawns up with only kings left. Play ten moves: king first, then the pawns.",
        moves: 10,
      },
    ],
  },
];

STRATEGY_LESSONS.push(...MORE_LESSONS, ...PLAN7_LESSONS, ...PLAN7_LESSONS_B, ...PLAN7_LESSONS_C, ...PLAN10_LESSONS, ...PLAN10_STRUCTURES);

export function strategyLesson(id: string): StrategyLesson | null {
  return STRATEGY_LESSONS.find((l) => l.id === id) ?? null;
}

/** The lesson that teaches the fix for each kind of mistake in Insights. Mistakes with no single cause have none. */
export const LESSON_FOR_KIND: Record<string, string> = {
  hangs: "checks-captures-threats",
  missedMaterial: "checks-captures-threats",
  fork: "checks-captures-threats",
  material: "count-before-capturing",
  lineTactic: "count-before-capturing",
  allowsMate: "checks-captures-threats",
  backRank: "king-shelter",
  kingSafety: "king-shelter",
  habit: "develop-with-a-purpose",
  trade: "trade-when-ahead",
  promotion: "passed-pawns",
};

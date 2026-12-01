import type { StrategyLesson, StrategyStep } from "./strategy";

/**
 * The rest of PLAN-7's middlegame list, part two: attack, defence and planning (27 November 2026).
 * Built as part one is: a move from a famous game where the engine agrees with it, and a lesson to
 * read where there is no such move.
 */
const g = (id: number, ply: number, label: string) => ({ db: 5, id, ply, label });
const read = (text: string, fen?: string): StrategyStep => (fen ? { kind: "read", text, fen } : { kind: "read", text });

export const PLAN7_LESSONS_C: StrategyLesson[] = [
  {
    id: "attack-on-the-fianchetto",
    group: "attack",
    title: "The attack on the fianchetto",
    minutes: 4,
    summary: "Against a king behind g6 and a bishop on g7: trade the bishop, open the h-file, mate on h7.",
    reading: true,
    steps: [
      read("A king castled behind pawns on f7, g6 and h7 with a bishop on g7 is attacked in three steps, always the same. First, queen on d2 and bishop on e3, then bishop to h6, to trade off the bishop on g7. Second, the h-pawn to h4 and h5, to trade on g6 and open the h-file. Third, the queen to h6 and a rook to the h-file. The mate is on h7 or h8."),
      read("It needs your own king out of the way, usually castled long, and a centre that Black cannot blow open. The defender has four answers: push his own h-pawn to h5 to stop yours; keep the bishop by stepping back to h8; attack faster on the queenside; and give a rook for the knight on c3. The lesson on the fianchettoed bishop has the first step from a game."),
    ],
  },
  {
    id: "counting-attackers",
    group: "attack",
    title: "Counting attackers and defenders",
    minutes: 6,
    summary: "A sacrifice near the king works when you have more pieces there than the defender. Count first.",
    steps: [
      read("Before any sacrifice near the king, count. How many of my pieces can reach the king's corner of the board within two moves? How many of theirs can defend it? Three against one is usually enough. Level numbers are usually not."),
      read("The same count works on one square: a square attacked more often than it is guarded will fall. Most combinations do nothing cleverer than change that count, by trading off a defender or pulling it away."),
      {
        kind: "find",
        fen: "r4rk1/1b2bppp/ppq1pn2/2ppB3/5P2/1P1BP1N1/P1PPQ1PP/R4RK1 w - - 0 14",
        prompt: "Lasker against Bauer, 1889. Your two bishops and your queen aim at the king. One black piece defends it: the knight on f6. Change the count.",
        answers: ["g3h5"],
        explain: "Nh5: the knight offers to trade itself for the defender. When Black took it, nothing guarded h7, and both bishops were sacrificed, on h7 and then on g7.",
        game: g(13336989, 26, "Lasker against Bauer, 1889"),
      },
      {
        kind: "find",
        fen: "2r1r1k1/1p1q1ppp/3p1b2/p2P4/3Q4/5N2/PP2RPPP/4R1K1 w - - 0 18",
        prompt: "Adams against Torre, 1920. Black's rook on e8 is attacked twice and guarded twice, by the queen and by the rook on c8. Attack one of the guards with something it cannot take.",
        answers: ["d4g4"],
        explain: "Qg4: the queen attacks the queen. Black's queen cannot take, because the rook would then take on e8 with mate, and she must stay on the line to e8. White offered his queen again and again, and it could never be taken.",
        game: g(13305706, 34, "Adams against Torre, 1920"),
      },
    ],
  },
  {
    id: "ways-to-defend",
    group: "attack",
    title: "Defence: counter-attack, simplify, give material back",
    minutes: 5,
    summary: "Guarding is one way to defend. There are three better ones.",
    steps: [
      read("Passive guarding is only one way to meet an attack, and the weakest. The others: counter-attack, with a threat bigger than theirs. Simplify, by trading off the attacking pieces, the queen above all. And give material back: if you have won a piece and are under fire, returning it to end the attack leaves you level with the better position."),
      read("When you are ahead in material and under attack, the question is never how to keep everything. It is how much to give back, and when."),
      {
        kind: "find",
        fen: "r3B2k/pp2N2p/8/2B3Pp/4npb1/2b5/P1P5/1R3K1R w - - 4 25",
        prompt: "Lasker against Napier, 1904. You are a rook ahead. Black attacks your bishop on e8 and threatens a knight fork on g3. You cannot keep everything.",
        answers: ["e8h5"],
        explain: "Bxh5: Lasker gives the rook back. After the trade on h5 and the fork, the pieces are level, the attack is over, and it is White's rook and king that are active.",
        game: g(13325075, 48, "Lasker against Napier, 1904"),
      },
    ],
  },
  {
    id: "the-imbalances",
    group: "planning",
    title: "The imbalances",
    minutes: 4,
    summary: "A plan comes from what is different between the two sides.",
    reading: true,
    steps: [
      read("If both sides had the same of everything, there would be nothing to plan. A plan comes from the differences, and there are seven kinds worth looking for: material; bishop against knight; pawn structure (weak pawns, passed pawns, majorities); space; development and the initiative; the safety of the kings; and control of a file, a diagonal or a square."),
      read("List them for both sides. Each difference in your favour is something to use, and each in theirs is something to stop or to trade away. A good plan uses your differences before the opponent can use his: if yours do not last (a lead in development, the initiative), hurry; if they last (a better structure, the bishop pair), there is no need to."),
    ],
  },
  {
    id: "five-questions",
    group: "planning",
    title: "Judging a position in five questions",
    minutes: 4,
    summary: "Material, kings, pieces, pawns, threats: who is better, and why.",
    reading: true,
    steps: [
      read("To judge a position, ask five questions, in this order, and answer each for both sides. One: material. Count it. Two: the kings. Which one is safer? Three: the pieces. Whose are more active, and is any piece shut out? Four: the pawns. Any weak pawns, passed pawns, holes? Five: threats. What does each side threaten right now?"),
      read("The first question you cannot answer evenly is usually where the game is. If the kings differ, it is about attack. If the pieces differ, it is about activity, and trades. If only the pawns differ, it is a slow game about targets. And if nothing differs, improve your worst piece and wait."),
    ],
  },
  {
    id: "plan-from-the-pawns",
    group: "planning",
    title: "The plan from the pawn structure",
    minutes: 4,
    summary: "The pawns say where to play: where the chain points, where the open file is, where you have more.",
    reading: true,
    steps: [
      read("The pawns move least, so they tell you most about what to do. A locked pawn chain points at the side of the board where you have more room: attack there. Here White's chain points at the queenside and Black's at the kingside, and each attacks where his points.", "r1bq1rk1/ppp1npbp/3p1np1/3Pp3/2P1P3/2N2N2/PP2BPPP/R1BQ1RK1 w - - 1 9"),
      read("Four more signs. An open or half-open file: put rooks on it. A pawn majority on one wing: advance it to make a passed pawn. A weak enemy pawn: aim your pieces at it. A pawn break you can prepare: prepare it. The lessons on each structure give the plans that go with it."),
    ],
  },
  {
    id: "prophylaxis",
    group: "planning",
    title: "Prophylaxis",
    minutes: 5,
    summary: "Before your own plan, ask what your opponent wants, and whether one move stops it.",
    steps: [
      read("Prophylaxis is a long word for a short question: what does my opponent want to do? If one cheap move stops it, play that move first. Your own plan will still be there, and his will not."),
      read("It is not the same as playing passively. The best preventive moves also improve your own position: a king step that ends every back-rank trick, a pawn move that takes a square from a knight, a rook that moves opposite an enemy queen before the file opens."),
      {
        kind: "find",
        fen: "1r3k2/3n1p2/b5p1/3P4/2p3N1/N2n1QRP/1q3PP1/1B4K1 w - - 0 31",
        prompt: "Kasparov against Karpov, 1986. You are attacking, your knight on a3 is hanging, and everything is on a knife's edge. Black's queen and rook could give check on your back rank at the wrong moment. What does the world champion play?",
        answers: ["g1h2"],
        explain: "Kh2: a quiet king move with a piece hanging. It takes away every check on the back rank before the attack goes on, so that nothing Black finds comes with gain of time.",
        game: g(12500696, 60, "Kasparov against Karpov, 1986"),
      },
    ],
  },
  {
    id: "overprotection",
    group: "planning",
    title: "Overprotection",
    minutes: 3,
    summary: "Guard your most important point more often than it is attacked, and the guards stand well.",
    reading: true,
    steps: [
      read("Nimzowitsch's idea: find the point your position rests on, and guard it more times than it is attacked. Here that point is the pawn on e5. It gives White his space and cramps Black's kingside.", "r1b1kbnr/pp3ppp/1qn1p3/2ppP3/3P4/2P2N2/PP3PPP/RNBQKB1R w KQkq - 3 6"),
      read("It sounds wasteful and is not. A point that matters is usually in the centre, so the pieces that guard it stand on good squares. And because there is one guard too many, any of them is free to leave for an attack without the point falling. Overprotect a strong point; never a weak one that should simply be given up."),
    ],
  },
  {
    id: "two-weaknesses",
    group: "planning",
    title: "The principle of two weaknesses",
    minutes: 4,
    summary: "One weakness can be defended. Make a second one far away, and the defender cannot be in both places.",
    reading: true,
    steps: [
      read("A single weakness can nearly always be held: the defender puts his pieces round it and waits. So winning a better position takes a second weakness, as far from the first as possible. The defender's pieces cannot guard both, and the attacker, with more room, moves between them faster.", "8/p1r2kp1/R6p/5K1P/4P1P1/8/P7/8 w - - 2 35"),
      read("In practice: tie his pieces to the first target, a weak pawn or an open file. Do not try to win it. Then open a second front on the other wing with a pawn advance. The position on the board is Rubinstein against Lasker: Black's rook is tied to the a-pawn, and White wins on the other side with his king and e-pawn."),
    ],
  },
  {
    id: "do-not-hurry",
    group: "planning",
    title: "Do not hurry",
    minutes: 5,
    summary: "When your opponent can do nothing, improve everything before you strike.",
    steps: [
      read("When your opponent has no counterplay, there is no clock on your advantage. Put every piece on its best square first, the king included. Fix the pawns. Only then make the move that changes the position. Players lose won games by striking one move before they were ready far more often than by waiting one move too long."),
      read("Repeating a position once costs nothing and often shows that the opponent has no good waiting move. A defender who can only wait will usually go wrong on his own."),
      {
        kind: "find",
        fen: "8/pr2k1pp/8/R7/8/4PK2/P5PP/8 w - - 2 28",
        prompt: "Rubinstein against Lasker, 1909. You are a pawn up in a rook ending. Before you push anything: where does your rook stand best?",
        answers: ["a5a6", "h2h4"],
        explain: "Ra6: the rook ties Black's rook to the a-pawn and cuts the king off along the sixth rank. Then White spent twelve quiet moves bringing up his king and pawns, and Black could only wait. The engine would start with the h-pawn and put the rook on a6 next; that is accepted too.",
        game: g(13316578, 54, "Rubinstein against Lasker, 1909"),
      },
    ],
  },
  {
    id: "transforming-an-advantage",
    group: "planning",
    title: "Transforming an advantage",
    minutes: 5,
    summary: "One kind of advantage can be traded for another. Do not hold on to the first kind for its own sake.",
    steps: [
      read("Advantages come in kinds: a better piece, more space, a safer king, an extra pawn, the initiative. They can be exchanged for one another. A strong knight can be given for a bishop if that wrecks the pawns the bishop held together. The initiative can be cashed in for a pawn and a quiet endgame."),
      read("The mistake is to fall in love with the advantage you have. Ask what it can be turned into, and whether the new one is easier to win with. An extra pawn in a simple ending is worth more than an attack you cannot calculate."),
      {
        kind: "find",
        fen: "2r2qk1/r2n1pp1/p3b2p/2pp4/3N4/Q3P3/PP2BPPP/2R2RK1 w - - 6 19",
        prompt: "Fischer against Spassky, sixth game, 1972. Your knight on d4 is beautifully placed and cannot be taken. Would you trade it?",
        answers: ["d4e6"],
        explain: "Nxe6: Fischer gives up the fine knight for the bishop, because that bishop held Black's pawns together. One advantage, the better piece, became another: weak pawns, and open lines for his own bishop.",
      },
    ],
  },
  {
    id: "which-pieces-to-trade",
    group: "planning",
    title: "Which pieces to trade",
    minutes: 4,
    summary: "A trade is never neutral. Five questions say whether it helps you.",
    reading: true,
    steps: [
      read("No trade is neutral: after it, one side is a little better off. Trade when it removes your opponent's best piece, or your own worst one. Trade the attacking pieces when you are defending, the queen first. Trade pieces, not pawns, when you are ahead in material: the extra pawn or piece counts for more with every pair that comes off."),
      read("Keep the pieces on when you have more space or an attack, and keep the one piece that guards your weak squares, whatever is offered for it. Before every capture that starts a trade, picture the board without the two pieces and ask who is happier."),
    ],
  },
  {
    id: "positional-exchange-sacrifice",
    group: "planning",
    title: "The exchange sacrifice for position",
    minutes: 5,
    summary: "A rook for a knight or bishop, with no tactic behind it: for squares, for a king, for a piece that does more.",
    steps: [
      read("A rook is worth more than a knight or a bishop because it uses open files. Where there are no open files for it, the difference shrinks, and a minor piece on a perfect square can be the stronger piece. Then a rook can be given for a minor piece with no tactic at all behind it: to kill the opponent's best piece, to take over the squares of one colour, or to wreck his pawns."),
      read("Check three things first. The opponent's extra rook must have no file to work on. Your minor pieces must have squares no pawn can take from them. And your king must be safe, because a rook ahead is still a rook ahead if the game opens."),
      {
        kind: "find",
        fen: "r2q1rk1/7p/p2p4/nppPn3/2P2P2/1P5b/PQ1NB2P/R2N1RK1 w - - 1 21",
        prompt: "Petrosian against Spassky, 1966. Black's bishop attacks your rook on f1. You could move the rook. Petrosian did not.",
        answers: ["d1e3"],
        explain: "Ne3: the rook is left to be taken. For it White gets the light squares, a knight in the attack, and the bishop that guarded Black's king. There is no open file for Black's extra rook to use.",
        game: g(13064076, 40, "Petrosian against Spassky, 1966"),
      },
    ],
  },
  {
    id: "positional-pawn-sacrifice",
    group: "planning",
    title: "The positional pawn sacrifice",
    minutes: 5,
    summary: "A pawn given for something that lasts: a file, a square, time, an active king.",
    steps: [
      read("Most pawn sacrifices are tactics: the pawn comes back in three moves with interest. A positional one is different. The pawn is given for something that lasts and cannot be counted: an open file, a square for a knight, the opponent's pieces pulled out of play, an active king in the endgame."),
      read("Judge it by what the opponent's extra pawn can do. If it is doubled, blocked or far from the action, it is worth little, and what you got for it may be worth a great deal."),
      {
        kind: "find",
        fen: "5k2/p1p4R/1pr5/3p1pP1/P2P1P2/2P2K2/8/8 w - - 0 35",
        prompt: "Capablanca against Tartakower, 1924. Black attacks your pawn on c3. Defending it would tie your king down. What is worth more than the pawn?",
        answers: ["f3g3"],
        explain: "Kg3: the pawn goes, with check, and then another. In return the king walks to f6, and with the rook on the seventh rank and the g-pawn it makes mating threats that win everything back.",
        game: g(13298759, 68, "Capablanca against Tartakower, 1924"),
      },
    ],
  },
  {
    id: "bishop-pair-play",
    group: "planning",
    title: "Playing with and against the bishop pair",
    minutes: 4,
    summary: "With the two bishops: open the game. Against them: keep it closed, and trade one.",
    reading: true,
    steps: [
      read("The lesson on the bishop pair shows how to win it. This is what to do afterwards. With the two bishops, open the position: trade pawns, above all in the centre, so that the diagonals clear. Push your pawns forward to take squares from the enemy knights. And play on both wings, where the bishops' long reach tells."),
      read("Against the two bishops, do the reverse. Keep the pawns locked. Find an outpost for a knight that no pawn can challenge. And trade one of the bishops when you can: a single bishop is an ordinary piece, and your knight may then be the better one."),
    ],
  },
];

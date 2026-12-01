import POSITIONS from "./strategy-positions.json";
import type { StrategyLesson, StrategyStep } from "./strategy";

/**
 * The rest of the middlegame course (PLAN-4 phase 37): one lesson per idea,
 * each a short explanation and then positions from master games in which that
 * idea was the best move on the board.
 *
 * The positions are in strategy-positions.json. They were found by
 * scripts/mine-strategy.mts, which walks master games from the reference
 * database, recognises the moment an idea is played (a rook taking an open
 * file, a knight landing on an outpost) and keeps it only when the engine
 * agrees that the master's move is the best one by a clear margin. Each
 * position records the game it came from, and the lesson links to it. The
 * explanations are written here, filled in with each position's own squares.
 */

interface Mined {
  theme: string;
  /** For the planning lesson: which idea the position is an example of. */
  idea?: string;
  fen: string;
  answers: string[];
  san: string;
  facts: Record<string, string>;
  /** The master game it comes from. Positions from the puzzle collection have none. */
  game?: { db: number; id: number; white: string; black: string; year: number | null; event: string; ply: number };
}

interface Words {
  side: string;
  opp: string;
  san: string;
  f: Record<string, string>;
}

/** What to ask and what to say afterwards, for each idea. */
const TEXT: Record<string, { prompt: (w: Words) => string; explain: (w: Words) => string }> = {
  "open-files": {
    prompt: (w) => `${w.side} to move. One file has no pawns on it. Who gets it?`,
    explain: (w) => `${w.san}: the rook takes the open ${w.f.file}-file before ${w.opp} can. From there it can go all the way into ${w.opp}'s position, and ${w.opp}'s rooks can't use the file without offering a trade.`,
  },
  "seventh-rank": {
    prompt: (w) => `${w.side} to move. A rook can reach the rank where ${w.opp}'s pawns started.`,
    explain: (w) => `${w.san}: on ${w.f.square} the rook attacks ${w.opp}'s pawns from the side, where they can't protect each other, and ties the king and pieces to their defence.`,
  },
  outposts: {
    prompt: (w) => `${w.side} to move. Find the best square on the board for a knight.`,
    explain: (w) => `${w.san}: the knight is guarded by the pawn on ${w.f.support}, and no ${w.opp} pawn can ever attack ${w.f.square}. It can only be traded, never chased away.`,
  },
  "good-bad-bishops": {
    prompt: (w) => `${w.side} to move. One of your bishops is hemmed in by your own pawns. Improve the position.`,
    explain: (w) => `${w.san}: ${w.f.count} of ${w.side}'s pawns stand on ${w.f.colour} squares, the colour of this bishop. A bishop on the same colour as its own pawns has the least future of any of ${w.side}'s pieces, so it is the one to trade.`,
  },
  "bishop-pair": {
    prompt: (w) => `${w.side} to move. Win the bishop pair.`,
    explain: (w) => `${w.san}: the knight takes one of ${w.opp}'s two bishops, and ${w.side} keeps both. Two bishops cover every square between them, and they get stronger as pawns come off.`,
  },
  "weak-squares": {
    prompt: (w) => `${w.side} to move. A square near ${w.opp}'s king can never be guarded by a pawn again. Use it.`,
    explain: (w) => `${w.san}: the piece settles on ${w.f.square}, a hole in front of ${w.opp}'s king. No pawn can ever attack it there, and ${w.opp} has no bishop on that colour to cover it.`,
  },
  "isolated-pawn": {
    prompt: (w) => `${w.side} to move. ${w.opp}'s pawn on ${w.f.pawn} has no neighbours. Where does a knight belong?`,
    explain: (w) => `${w.san}: the knight sits right in front of the isolated pawn on ${w.f.pawn}. The pawn can't advance, no pawn can defend it, and no pawn can chase the knight away.`,
  },
  "doubled-pawns": {
    prompt: (w) => `${w.side} to move. Find the trade that damages ${w.opp}'s pawns.`,
    explain: (w) => `${w.san}: in the game ${w.opp} took back with the ${w.f.from}-pawn, which left two pawns on the ${w.f.file}-file. Doubled pawns can't protect each other, and the front one blocks the one behind.`,
  },
  "backward-pawn": {
    prompt: (w) => `${w.side} to move. ${w.opp}'s pawn on ${w.f.pawn} can't advance safely and has no pawn to defend it. Attack it.`,
    explain: (w) => `${w.san}: the rook lines up against the backward pawn on ${w.f.pawn} down the half-open file. ${w.opp}'s pieces now have to defend it instead of doing anything else.`,
  },
  "pawn-chains": {
    prompt: (w) => `${w.side} to move. ${w.opp}'s pawns form a chain. Where do you hit it?`,
    explain: (w) => `${w.san}: the pawn attacks ${w.f.base}, the base of the chain: the pawn that holds up the one in front of it and has no pawn to hold it up.`,
  },
  "pawn-majorities": {
    prompt: (w) => `${w.side} to move. You have more pawns than ${w.opp} on one side of the board. Use them.`,
    explain: (w) => `${w.san}: ${w.side} has more pawns on that wing, and this move turns the extra one into a passed pawn: a pawn with no enemy pawn in front of it or beside its path.`,
  },
  "pawn-breaks": {
    prompt: (w) => `${w.side} to move. Your pieces are ready. Which pawn move opens the position?`,
    explain: (w) => `${w.san}: the pawn attacks the pawn on ${w.f.target}. Whether ${w.opp} takes, lets it be taken or pushes past, lines open, and ${w.side} is the one ready to use them.`,
  },
  "greek-gift": {
    prompt: (w) => `${w.side} to move. The oldest sacrifice against a castled king is on.`,
    explain: (w) => `${w.san}: the bishop gives itself up for the pawn in front of the king. If the king takes, ${w.side}'s other pieces arrive with check before the defenders can get back.`,
  },
  "king-attack-sacrifices": {
    prompt: (w) => `${w.side} to move. ${w.opp}'s king has too few defenders. Break in.`,
    explain: (w) => `${w.san}: a ${w.f.piece} for a pawn, but it tears open the pawns in front of the king, and ${w.side} has more pieces near it than ${w.opp} has defenders.`,
  },
  "pawn-storm": {
    prompt: (w) => `${w.side} to move. The kings are on opposite wings. How do you open lines against ${w.opp}'s king?`,
    explain: (w) => `${w.san}: the pawn makes contact with the pawns in front of ${w.opp}'s king. Whatever is traded, a line opens for ${w.side}'s rooks and queen, and ${w.side}'s own king is far away on the other wing.`,
  },
  defending: {
    prompt: (w) => `${w.side} to move, and in trouble. One move holds. Find it.`,
    explain: (w) =>
      w.f.attacked === "yes"
        ? `${w.san}: the ${w.f.piece} was attacked, and this is the only square from which the position still holds. The engine rates every other move at least two pawns worse. Before choosing where an attacked piece goes, look at what each square leaves behind.`
        : `${w.san} is the only move. The engine rates every other move at least two pawns worse. Nothing of ${w.side}'s was attacked yet: the threat was one move away, and that is the kind you have to look for.`,
  },
};

const PLAN_LEAD: Record<string, string> = {
  "open-files": "The plan is the open file.",
  "seventh-rank": "The plan is to get a rook to the seventh rank.",
  outposts: "The plan is to give the knight a permanent home.",
  "pawn-breaks": "The plan is to open the position.",
  "pawn-majorities": "The plan is to make a passed pawn.",
  "backward-pawn": "The plan is to attack the weak pawn.",
  "isolated-pawn": "The plan is to blockade the isolated pawn.",
  "pawn-chains": "The plan is to undermine the chain.",
  "good-bad-bishops": "The plan is to get rid of the bad bishop.",
  "bishop-pair": "The plan is to win the bishop pair.",
};

function exercise(m: Mined): StrategyStep {
  const white = m.fen.split(" ")[1] === "w";
  const w: Words = { side: white ? "White" : "Black", opp: white ? "Black" : "White", san: m.san, f: m.facts };
  const idea = m.idea ?? m.theme;
  const text = TEXT[idea];
  const planning = m.theme === "making-a-plan";
  return {
    kind: "find",
    fen: m.fen,
    prompt: planning ? `${w.side} to move. Nothing is hanging and there's no attack. What does the position ask for?` : text.prompt(w),
    answers: m.answers,
    explain: planning ? `${PLAN_LEAD[idea] ?? ""} ${text.explain(w)}`.trim() : text.explain(w),
    ...(m.game ? { game: { db: m.game.db, id: m.game.id, ply: m.game.ply, label: `${surname(m.game.white)} against ${surname(m.game.black)}${m.game.year ? `, ${m.game.year}` : ""}` } } : {}),
  };
}

/** "Carlsen, Magnus" as "Carlsen". */
const surname = (name: string) => name.split(",")[0].trim();

const from = (theme: string): StrategyStep[] => (POSITIONS as unknown as Mined[]).filter((m) => m.theme === theme).map(exercise);

function lesson(id: string, group: StrategyLesson["group"], title: string, summary: string, read: string[], minutes = 6): StrategyLesson {
  return { id, group, title, minutes, summary, steps: [...read.map((text): StrategyStep => ({ kind: "read", text })), ...from(id)] };
}

export const MORE_LESSONS: StrategyLesson[] = [
  lesson("open-files", "pieces", "Open files", "Rooks need files with no pawns on them. Take the file first.", [
    "A rook is only as good as the file it stands on. A file with no pawns on it is an open file, and a rook there can travel the whole length of the board. When a file opens, the side that puts a rook on it first usually keeps it. If both sides get a rook there, the rooks tend to be traded, so doubling your rooks, one behind the other, is how you win the argument.",
  ]),
  lesson("seventh-rank", "pieces", "The seventh rank", "A rook on the rank where the opponent's pawns started attacks them all from the side.", [
    "Your opponent's pawns start on the seventh rank (the second, if you're Black), and that's where a rook does the most damage. Pawns can't defend each other against an attack from the side, and the king is often shut in on the rank behind. A rook on the seventh is worth about a pawn by itself. Two of them usually win.",
  ]),
  lesson("outposts", "pieces", "Outposts", "A square no enemy pawn can attack is a home for a knight.", [
    "An outpost is a square in your opponent's half that none of their pawns can ever attack, ideally guarded by one of your own pawns. A knight there can't be chased away, only traded, and it attacks squares deep in the enemy position. To find one, look at the pawns: where your opponent's pawns have advanced or been traded, they leave such squares behind.",
  ]),
  lesson("good-bad-bishops", "pieces", "Good and bad bishops", "A bishop blocked by its own pawns is a bad bishop. Trade it, or free it.", [
    "A bishop only ever sees squares of one colour. If your own pawns are fixed on that colour, they block it and it has nothing to attack: a bad bishop. If your pawns stand on the other colour, the bishop and pawns cover different squares and work together: a good bishop. Two rules follow. Put your pawns on the colour your bishop doesn't use. And if you have a bad bishop, trade it for one of your opponent's pieces when you can.",
  ]),
  lesson("bishop-pair", "pieces", "The bishop pair", "Two bishops together cover every square. Getting them, and keeping them, is worth a little.", [
    "One bishop covers half the board; two cover all of it. Having both bishops against a bishop and knight, or against two knights, is a small advantage that grows as pawns are traded and lines open. So don't give a bishop for a knight without a reason, and when you can take one of your opponent's bishops with a knight for nothing, do.",
  ]),
  lesson("weak-squares", "pieces", "Weak squares near the king", "When the pawns in front of the king move, they leave holes that a piece can live in.", [
    "A pawn that moves forward stops guarding the squares beside it for good. In front of a castled king that matters most. After a pawn goes to g6, the squares f6 and h6 are guarded only by pieces, usually a bishop on g7. When that bishop is traded, they become holes. A queen, bishop or knight that settles on one stands next to the king and can't be driven off by a pawn.",
  ]),
  lesson("isolated-pawn", "pawns", "The isolated pawn", "A pawn with no neighbours can't be defended by pawns, and the square in front of it belongs to you.", [
    "An isolated pawn has no pawns of its own colour on the files next to it. It gives its owner open lines and active pieces, so it is a strength in the middlegame while there's an attack, and a weakness in the endgame when it only needs defending. The way to play against it: put a piece, best of all a knight, on the square right in front of it, where no pawn can attack it. Then trade pieces, and attack the pawn.",
  ]),
  lesson("doubled-pawns", "pawns", "Doubled pawns", "Two pawns on one file can't protect each other. Sometimes it's worth a trade to make them.", [
    "Doubled pawns are two pawns of one colour on the same file. They can't defend each other, the front one blocks the back one, and a group of pawns with a doubled pair in it can't make a passed pawn by itself. They aren't always bad: the capture that doubles them also opens a file. But when you can trade a piece so that your opponent has to recapture with a pawn onto a file that already has one, their pawns are damaged for the rest of the game.",
  ]),
  lesson("backward-pawn", "pawns", "The backward pawn", "A pawn left behind on a half-open file is a target for the whole game.", [
    "A backward pawn is one whose neighbours have advanced past it, so no pawn can defend it, and which can't safely advance because the square in front of it is controlled by an enemy pawn. If it stands on a file where you have no pawn of your own, a half-open file, your rooks can attack it directly. The plan is simple: put a rook on that file, then another, and make the defenders watch it.",
  ]),
  lesson("pawn-chains", "pawns", "Pawn chains", "Pawns that protect each other on a diagonal are strong at the front and weak at the back.", [
    "When pawns stand on a diagonal, each one protects the one in front. The front of a chain is well defended; the pawn at the back, the base, has no pawn behind it. So you don't attack a chain at its head. You attack the base, with a pawn of your own. If the base is traded off or has to move, the pawn in front of it loses its protector.",
  ]),
  lesson("pawn-majorities", "pawns", "Pawn majorities", "More pawns on one side means a passed pawn, if you advance them the right way.", [
    "If you have three pawns against two on one side of the board, you have a majority there, and a healthy majority can always make a passed pawn. The method: advance first the pawn that has no enemy pawn in front of it, the candidate, and bring the others up beside it. A majority on the side away from the kings is the most useful, because the passed pawn it makes pulls the enemy king or pieces far from the rest of the game.",
  ]),
  lesson("pawn-breaks", "pawns", "Pawn breaks", "A pawn move that attacks an enemy pawn changes the position. Prepare it, then play it.", [
    "Pieces can't do much against a closed front of pawns. What opens a position is a pawn break: a pawn move that attacks an enemy pawn and forces a decision, to take, to be taken, or to push past. Before you play one, ask who benefits when lines open: it is the side with better development and more active pieces. If that's you, break. If it isn't, get your pieces ready first.",
  ]),
  lesson("greek-gift", "attack", "The bishop sacrifice on h7", "The oldest attacking pattern against a castled king: the bishop takes the rook's pawn with check.", [
    "With the knight gone from f6, a castled king is the only thing guarding h7. Then a bishop can take on h7 with check (on h2, when Black is the attacker). If the king takes, a knight comes to g5 with check and the queen follows to the h-file; if the king steps into the corner instead, the bishop has won a pawn and stripped the king's cover. It needs three things: a bishop aimed at h7, a knight that can reach g5, and a queen that can reach the h-file quickly. Count them before you sacrifice.",
  ]),
  lesson("king-attack-sacrifices", "attack", "Breaking open the king", "A piece for a pawn in front of the king is worth it when your other pieces are already there.", [
    "The pawns in front of a castled king are its only wall. A piece given up for one of them is a good trade when two things are true: you have more pieces near the king than the defender has, and after the sacrifice you have checks or threats that leave no time to bring help. Count attackers against defenders in that corner of the board first. Three attackers against one or two defenders is usually enough.",
  ]),
  lesson("pawn-storm", "attack", "Pawn storms", "With kings on opposite wings, the pawns in front of the enemy king are targets, and yours are battering rams.", [
    "When the kings have castled on opposite sides, you can throw the pawns in front of your opponent's king forward without weakening your own. The aim isn't to win a pawn. It is to make contact with the enemy pawns, so that a trade opens a file for your rooks. It becomes a race, so every move must count: no pawn-grabbing on the other wing, and no slow moves.",
  ]),
  lesson("defending", "attack", "Defending", "Find the threat, then find the one move that meets it.", [
    "Half of every game is spent defending something. The method is the same each time. First find the threat: what would your opponent play if it were their move again? Then list the ways to meet it: capture the attacker, block the line, move the target, defend it, or make a bigger threat of your own. Often only one of them works. The positions below are of that kind: there is exactly one move that holds.",
  ]),
  lesson("making-a-plan", "planning", "Making a plan", "When there's nothing to take and nothing to defend: improve your worst piece, and play where you're stronger.", [
    "When there are no tactics, you need a plan, and a plan can be small. Ask three questions. Which of my pieces is doing the least? Improve that one. Where am I stronger: where do I have more space, more pieces, or a target? Play there. And what does my opponent want? If it's dangerous, stop it first.",
    "The positions below are from master games. In each of them one idea from this course is the plan: an open file to take, an outpost to occupy, a pawn break, a majority to advance. Nothing in the question tells you which.",
  ], 8),
];

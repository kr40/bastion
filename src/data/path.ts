import { courseItems } from "./endgames";

/**
 * The road to 2000 (PLAN-4 phase 33, the owner's idea; it replaces the four
 * levels of PLAN-3 phase 31). Five milestones tied to your Chess.com rating.
 * Under each: what to know at that level, a checklist across the app's
 * lessons and drills, skill tests, and the best free outside courses. Data
 * only; the server measures each item from what you've done
 * (src/server/path.ts).
 */

export type PathItem =
  | { kind: "lessons"; slug: "basics" | "endgames" | "strategy" | "tactics"; ids: string[]; label: string; href: string }
  | { kind: "openingChapters"; count: number; label: string; href: string }
  | { kind: "repertoire"; perSide: number; label: string; href: string }
  | { kind: "cardsKnown"; count: number; label: string; href: string }
  | { kind: "puzzlesSolved"; count: number; label: string; href: string }
  | { kind: "puzzleRating"; rating: number; label: string; href: string }
  | { kind: "debriefs"; count: number; label: string; href: string }
  | { kind: "masterGames"; count: number; label: string; href: string }
  | { kind: "sparring"; count: number; label: string; href: string }
  | { kind: "endgameCount"; count: number; label: string; href: string }
  | { kind: "drill"; drill: "blunderCheck" | "calculation"; count: number; label: string; href: string };

export type SkillTest =
  /** Mate the engine's king from a position inside a time limit. */
  | { id: string; kind: "mate"; title: string; fen: string; seconds: number; maxMoves: number; detail: string }
  /** Twenty checks-and-captures positions; pass with `need` of them complete. */
  | { id: string; kind: "safety"; title: string; need: number; detail: string }
  /** Your longest prepared line for each colour, played from memory without a slip. */
  | { id: string; kind: "repertoire"; title: string; detail: string }
  /** Passed from your record: practice games in a row with nothing hung. */
  | { id: string; kind: "clean"; title: string; games: number; detail: string }
  /** Passed from your record: a calculation round of ten with `right` answers and a line of `longest` moves. */
  | { id: string; kind: "calculation"; title: string; right: number; longest: number; detail: string }
  /** Passed from your record: board vision best from both sides. */
  | { id: string; kind: "vision"; title: string; score: number; detail: string };

/** Material from outside the app for a milestone: a free video series, a free written course, or a book. */
export interface Course {
  id: string;
  title: string;
  by: string;
  kind: "video" | "written" | "interactive" | "book";
  /** Free to use legally. Books under copyright are never linked as files: `url` is null and `price` says what they cost. */
  free: boolean;
  url: string | null;
  price?: string;
  /** Matching imported course id in `data/courses/` (when present on disk, shown as owned and opened in the app). */
  courseId?: string;
  /** A course you already own, and where it is on this computer (enriched dynamically from `data/courses/`). */
  owned?: boolean;
  local?: string;
  /** Where it is inside the app, when it has been brought in (My courses). */
  app?: string;
  /** What it covers, in a line. */
  covers: string;
  /** Why it fits this milestone. */
  why: string;
}

export interface Level {
  id: string;
  /** The Chess.com rating this milestone starts from and the one that reaches it. */
  from: number;
  to: number;
  /** The stretch after the road's end: it has no finish, and is shown as "beyond", not as a numbered milestone. */
  beyond?: boolean;
  title: string;
  why: string;
  /** What a player should know by the end of this milestone, in plain statements. */
  know: string[];
  items: PathItem[];
  tests: SkillTest[];
  courses: Course[];
}

const SAFETY_BASICS = ["queen-chased", "knight-kicked", "bishop-a6", "knight-e5", "free-pawn", "free-knight"];
const MATE_BASICS = ["back-rank", "back-rank-queen", "kiss", "scholars", "ladder"];
/** The named mates that turn up most in club games, and the rest. */
const NAMED_MATES_COMMON = ["smothered", "arabian", "anastasia", "greco", "damiano", "lolli", "opera", "blind-swine", "corner", "epaulette"];
const NAMED_MATES_REST = ["pillsbury", "morphy", "boden", "double-bishop", "balestra", "dovetail", "swallows-tail", "triangle", "kill-box", "hook", "vukovic", "legal"];
/** The attacking pictures against a castled king: the queen beside the king with a helper, and the rook in the corner. */
const NAMED_MATES_ATTACK = ["damiano-bishop", "queen-knight", "queen-bishop-g7", "mayet", "anderssen", "blackburne", "max-lange", "suffocation"];
const NAMED_MATES_LAST = ["reti", "double-knight", "david-and-goliath", "stamma", "railroad", "fools-mate"];
const yt = (q: string) => `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`;

export const LEVELS: Level[] = [
  {
    id: "l1",
    from: 700,
    to: 1000,
    title: "Stop giving pieces away, and take theirs",
    why: "Under 1000, most games are decided by a piece left hanging. This milestone is the look before every move, the basic mates, simple tactics, and finishing a won ending.",
    know: [
      "Before every move: what can they take, and which checks do they have?",
      "Take a free piece when it's offered, after checking it really is free.",
      "The mates that end most games: back rank, the queen and king together, the ladder, scholar's mate (and how to stop it).",
      "One-move and two-move tactics: forks, pins, skewers, and mate in one and two.",
      "Opening principles: a pawn in the centre, knights and bishops out, castle, don't move a piece twice without a reason.",
      "An answer to the early queen attacks and cheap traps you meet every week.",
      "Mate with king and queen, and with king and rook.",
    ],
    items: [
      { kind: "lessons", slug: "basics", ids: SAFETY_BASICS, label: "Piece safety: every exercise", href: "/train/basics#basics-safety" },
      { kind: "lessons", slug: "basics", ids: MATE_BASICS, label: "Checkmate patterns: back rank, kiss, scholar's, ladder", href: "/train/basics" },
      { kind: "lessons", slug: "tactics", ids: ["hangingPiece", "fork", "pin", "skewer", "mateIn1", "mateIn2"], label: "Tactic lessons: free pieces, forks, pins, skewers, mate in one and two", href: "/train/basics#tactics" },
      { kind: "lessons", slug: "basics", ids: ["queen-mate", "rook-mate"], label: "Mate with king and queen, and with king and rook", href: "/train/basics" },
      { kind: "lessons", slug: "strategy", ids: ["checks-captures-threats", "count-before-capturing"], label: "Middlegame: checks, captures, threats; count before capturing", href: "/learn/strategy" },
      { kind: "drill", drill: "blunderCheck", count: 3, label: "Three blunder check sessions", href: "/train/blunder-check" },
      { kind: "puzzlesSolved", count: 150, label: "Solve 150 puzzles", href: "/train/puzzles" },
      { kind: "puzzleRating", rating: 1100, label: "A puzzle rating of 1100", href: "/train/puzzles" },
      { kind: "openingChapters", count: 6, label: "Six opening lesson chapters, traps included", href: "/learn" },
      { kind: "debriefs", count: 5, label: "Debrief five lost games", href: "/games" },
    ],
    tests: [
      { id: "mate-kq", kind: "mate", title: "Mate with king and queen inside a minute", fen: "8/8/8/4k3/8/8/8/3QK3 w - - 0 1", seconds: 60, maxMoves: 20, detail: "The engine defends. Checkmate within 20 moves and 60 seconds, without stalemate." },
      { id: "safety-16", kind: "safety", title: "Safety test: 16 of 20", need: 16, detail: "Twenty positions: every capture and every check the side to move has. Sixteen must be complete." },
      { id: "clean-5", kind: "clean", title: "Five practice games in a row with nothing hung", games: 5, detail: "Games of 10 moves or more, with the safety gate on or off. Counted from your practice games." },
    ],
    courses: [
      {
        id: "building-habits",
        title: "Building Habits",
        by: "GM Aman Hambleton (chessbrah)",
        kind: "video",
        free: true,
        url: yt("chessbrah building habits full series"),
        covers: "A grandmaster climbs from 400 playing by a few simple rules: develop, castle, take free pieces, trade when ahead.",
        why: "It is this milestone as a video series: it shows how far not giving pieces away takes you.",
      },
      {
        id: "bartholomew-fundamentals",
        title: "Chess Fundamentals (5 parts)",
        by: "IM John Bartholomew",
        kind: "video",
        free: true,
        url: "https://www.youtube.com/@JohnBartholomewChess",
        covers: "Undefended pieces, coordination, typical mistakes, pawn play and trades, about 30 minutes each.",
        why: "Part 1, undefended pieces, is the habit this milestone drills.",
      },
      {
        id: "lichess-practice",
        title: "Lichess Practice",
        by: "Lichess",
        kind: "interactive",
        free: true,
        url: "https://lichess.org/practice",
        covers: "Piece checkmates, checkmate patterns, tactical themes and pawn endings, played against the engine.",
        why: "Extra practice positions for the mates and tactics on this milestone.",
      },
      {
        id: "1001-exercises",
        title: "1001 Chess Exercises for Beginners",
        by: "Franco Masetti and Roberto Messa",
        kind: "book",
        free: false,
        url: null,
        price: "about $20",
        courseId: "1001-chess-exercises",
        covers: "Graded tactics by theme: mates in one and two, forks, pins, skewers, discovered attacks.",
        why: "The tactics workbook most often named for this level. Import your own copy under My courses to solve its exercises on the board.",
      },
      {
        id: "first-chess-workbook",
        title: "Everyone's First Chess Workbook",
        by: "Peter Giannatos",
        kind: "book",
        free: false,
        url: null,
        price: "about $20",
        courseId: "first-chess-workbook",
        covers: "Free pieces, counting attackers and defenders, defense, then every tactic by theme and the named checkmates; 692 exercises with hints and explanations.",
        why: "Starts one step earlier than the other workbook (which piece is free? is it safe to take?), which is exactly where games at 700 are lost. Do its first four chapters before anything else.",
      },
      {
        id: "polgar-5334",
        title: "Chess: 5334 Problems, Combinations and Games",
        by: "László Polgár",
        kind: "book",
        free: false,
        url: null,
        price: "about $25",
        courseId: "polgar-5334",
        covers: "306 mates in one, 3,412 mates in two, 744 mates in three, then game positions, endgames and combinations.",
        why: "Volume. Ten mates in one a day now; the mates in two carry you through the next two milestones.",
      },
      {
        id: "fischer-teaches",
        title: "Bobby Fischer Teaches Chess",
        by: "Bobby Fischer, Stuart Margulies and Donn Mosenfelder",
        kind: "book",
        free: false,
        url: null,
        price: "about $9",
        covers: "Back-rank mates and how defenses fail, taught one question a page.",
        why: "The usual first book. Worth it as quick, affordable practice at seeing mates.",
      },
      {
        id: "winning-chess-tactics",
        title: "Winning Chess Tactics",
        by: "Yasser Seirawan",
        kind: "book",
        free: false,
        url: null,
        price: "about $20",
        covers: "Each tactic explained in words, then tested.",
        why: "The clearest explanations of why each tactic works.",
      },
    ],
  },
  {
    id: "l2",
    from: 1000,
    to: 1200,
    title: "Openings you know, tactics you see",
    why: "Get to a playable middlegame every game, and see the two-move tactics that win material.",
    know: [
      "A repertoire: one opening as White and an answer to 1.e4 and 1.d4 as Black, to move 8 or so, with the ideas behind the moves.",
      "The common mistakes in your openings at your level, and how to punish them.",
      "Two-move tactics: discovered attacks, double checks, removing the defender, deflection.",
      "The mating pictures by name, so you see them coming: smothered, Arabian, Anastasia, Greco, opera and the rest.",
      "Counting attackers and defenders before a capture.",
      "Development with a purpose, and keeping your king's pawns at home.",
      "King and pawn endings: the square of the pawn, the opposition, key squares.",
      "Following a three-move line in your head.",
    ],
    items: [
      { kind: "openingChapters", count: 12, label: "Twelve opening lesson chapters", href: "/learn" },
      { kind: "repertoire", perSide: 10, label: "A repertoire of at least 10 positions for each color", href: "/learn/repertoire" },
      { kind: "cardsKnown", count: 50, label: "Know 50 repertoire moves (remembered for three weeks)", href: "/train/openings" },
      { kind: "puzzlesSolved", count: 400, label: "Solve 400 puzzles", href: "/train/puzzles" },
      { kind: "puzzleRating", rating: 1350, label: "A puzzle rating of 1350", href: "/train/puzzles" },
      { kind: "lessons", slug: "tactics", ids: ["discoveredAttack", "discoveredCheck", "doubleCheck", "capturingDefender", "deflection", "attraction", "trappedPiece", "intermezzo"], label: "Tactic lessons: discovered attacks and checks, removing the defender, deflection, attraction, trapped pieces, in-between moves", href: "/train/basics#tactics" },
      { kind: "lessons", slug: "tactics", ids: ["overloading", "perpetual-check", "pins-in-full", "double-attack"], label: "Tactic lessons: overloading, the perpetual check, pins in full, the double attack", href: "/train/basics#tactics-idea" },
      { kind: "lessons", slug: "basics", ids: NAMED_MATES_COMMON, label: "Ten named checkmates: smothered, Arabian, Anastasia, Greco, Damiano, Lolli, opera, blind swine, corner, epaulette", href: "/train/basics" },
      { kind: "lessons", slug: "basics", ids: NAMED_MATES_ATTACK, label: "Eight attacking checkmates: the queen on h7 and g7 with a helper, Mayet, Anderssen, Blackburne, Max Lange, suffocation", href: "/train/basics" },
      { kind: "lessons", slug: "strategy", ids: ["develop-with-a-purpose", "king-shelter"], label: "Middlegame: develop with a purpose; king shelter", href: "/learn/strategy" },
      { kind: "lessons", slug: "strategy", ids: ["luft", "two-pieces-for-a-rook", "castling-by-hand"], label: "Middlegame: an escape square for the king; two pieces for a rook; castling by hand", href: "/learn/strategy" },
      { kind: "lessons", slug: "endgames", ids: ["square-of-the-pawn", "opposition", "key-squares"], label: "Endgames: the square, the opposition, key squares", href: "/learn/endgames" },
      { kind: "drill", drill: "calculation", count: 3, label: "Three calculation rounds", href: "/train/calculation" },
      { kind: "masterGames", count: 2, label: "Play through two master games (guess the move)", href: "/games/masters" },
      { kind: "sparring", count: 2, label: "Win or hold two sparring positions", href: "/train/sparring" },
    ],
    tests: [
      { id: "mate-kr", kind: "mate", title: "Mate with king and rook inside 90 seconds", fen: "8/8/8/4k3/8/8/8/R3K3 w - - 0 1", seconds: 90, maxMoves: 40, detail: "The engine defends. Checkmate within 40 moves and 90 seconds." },
      { id: "safety-18", kind: "safety", title: "Safety test: 18 of 20", need: 18, detail: "Twenty positions; eighteen must be complete." },
      { id: "clean-10", kind: "clean", title: "Ten practice games in a row with nothing hung", games: 10, detail: "Games of 10 moves or more." },
      { id: "repertoire", kind: "repertoire", title: "Your repertoire's main lines from memory", detail: "Your longest prepared line as White and as Black, every move of yours, no slips." },
    ],
    courses: [
      {
        id: "kasparov-masterclass",
        title: "Garry Kasparov Teaches Chess (MasterClass)",
        by: "Garry Kasparov",
        kind: "video",
        free: false,
        url: null,
        price: "about $120/year",
        courseId: "kasparov-masterclass",
        covers: "29 video lessons with a guidebook: double attacks, skewers, discovered attacks, pins, deflection and attraction, interference, overload and winning trades, then endgames, openings and how to analyze.",
        why: "Watch lessons 2 to 11 (fundamentals, then the tactics one motif at a time) at this milestone; the app's tactic lessons follow the same order. His endgame and opening lessons (12 to 17) fit the next milestone.",
      },
      {
        id: "bartholomew-ladder",
        title: "Climbing the Rating Ladder",
        by: "IM John Bartholomew",
        kind: "video",
        free: true,
        url: "https://www.youtube.com/@JohnBartholomewChess",
        covers: "He plays opponents one rating band at a time and explains what decides games at each level.",
        why: "Watch the under-1200 episodes: the mistakes he punishes are the ones your opponents make.",
      },
      {
        id: "predator",
        title: "Predator at the Chessboard",
        by: "Ward Farnsworth",
        kind: "written",
        free: true,
        url: "https://www.chesstactics.org/",
        covers: "A full tactics book free online: about 1,000 positions explained in plain English, by pattern.",
        why: "The best free written course on two-move tactics.",
      },
      {
        id: "capablanca-fundamentals",
        title: "Chess Fundamentals",
        by: "José Raúl Capablanca (1921, public domain)",
        kind: "book",
        free: true,
        url: "https://www.gutenberg.org/ebooks/33870",
        covers: "Simple mates, pawn endings, and general principles from a world champion.",
        why: "Short, free, and still the model of clear teaching; read the first two parts now.",
      },
      {
        id: "logical-chess",
        title: "Logical Chess: Move by Move",
        by: "Irving Chernev",
        kind: "book",
        free: false,
        url: null,
        price: "about $15",
        covers: "33 master games with every single move explained.",
        why: "Shows how development and simple plans turn into wins; its games can be played through in Master games.",
      },
      {
        id: "silman-endgame",
        title: "Silman's Complete Endgame Course",
        by: "Jeremy Silman",
        kind: "book",
        free: false,
        url: null,
        price: "about $25",
        covers: "Endgames arranged by rating band, from beginner to master.",
        why: "The endgame book named most often, because it tells you what to learn at your rating and no more. Read Parts One and Two now; it follows you up every later milestone.",
      },
    ],
  },
  {
    id: "l3",
    from: 1200,
    to: 1500,
    title: "Plans and endgames",
    why: "Know what to do when there's no tactic, and turn an extra pawn into a win.",
    know: [
      "What to do with no tactic on the board: improve your worst piece, ask what the opponent wants.",
      "Open files, the seventh rank, outposts, good and bad bishops.",
      "Pawn structure: isolated, doubled, backward and passed pawns.",
      "Trading when ahead, and converting an extra pawn or piece.",
      "Rook endings: the Lucena and Philidor positions, rooks behind passed pawns.",
      "Three-move combinations and quiet moves; a five-move line in your head.",
      "Your openings to move 10 to 12 in the main lines.",
    ],
    items: [
      { kind: "lessons", slug: "strategy", ids: ["checks-captures-threats", "count-before-capturing", "develop-with-a-purpose", "king-shelter", "trade-when-ahead", "passed-pawns", "converting"], label: "Middlegame: all seven habit lessons", href: "/learn/strategy" },
      { kind: "lessons", slug: "strategy", ids: ["open-files", "seventh-rank", "outposts", "good-bad-bishops", "bishop-pair"], label: "Middlegame: open files, the seventh rank, outposts, good and bad bishops, the bishop pair", href: "/learn/strategy" },
      { kind: "lessons", slug: "strategy", ids: ["isolated-pawn", "doubled-pawns", "backward-pawn"], label: "Middlegame: isolated, doubled and backward pawns", href: "/learn/strategy" },
      { kind: "lessons", slug: "strategy", ids: ["lead-in-development", "king-in-the-centre", "knight-on-the-rim", "passed-pawn-push"], label: "Middlegame: the lead in development, the king in the center, the knight on the rim, pushing passed pawns", href: "/learn/strategy" },
      { kind: "endgameCount", count: 12, label: "Twelve endgame course exercises", href: "/learn/endgames" },
      { kind: "puzzlesSolved", count: 800, label: "Solve 800 puzzles", href: "/train/puzzles" },
      { kind: "puzzleRating", rating: 1600, label: "A puzzle rating of 1600", href: "/train/puzzles" },
      { kind: "lessons", slug: "tactics", ids: ["sacrifice", "clearance", "interference", "xRayAttack", "quietMove", "zugzwang", "promotion", "advancedPawn", "mateIn3"], label: "Tactic lessons: sacrifices, clearance, interference, x-ray, quiet moves, zugzwang, promotion, mate in three", href: "/train/basics#tactics" },
      { kind: "lessons", slug: "tactics", ids: ["desperado", "windmill", "stalemate-tricks", "battery", "rook-lift", "queen-sacrifice", "pawn-breakthrough", "swindles", "calculation"], label: "Tactic lessons: the desperado, the windmill, stalemate tricks, the battery, the rook lift, the queen sacrifice, the pawn breakthrough, swindles, calculation", href: "/train/basics#tactics-idea" },
      { kind: "lessons", slug: "basics", ids: NAMED_MATES_REST, label: "The other twelve named checkmates", href: "/train/basics" },
      { kind: "lessons", slug: "basics", ids: NAMED_MATES_LAST, label: "Six more named checkmates: Réti, double knight, the pawn mate, Stamma, the railroad, Fool's mate", href: "/train/basics" },
      { kind: "cardsKnown", count: 100, label: "Know 100 repertoire moves", href: "/train/openings" },
      { kind: "masterGames", count: 6, label: "Play through six master games", href: "/games/masters" },
      { kind: "sparring", count: 5, label: "Win or hold five sparring positions", href: "/train/sparring" },
      { kind: "debriefs", count: 15, label: "Debrief fifteen lost games", href: "/games" },
    ],
    tests: [
      { id: "calc-5", kind: "calculation", title: "Calculation: 8 of 10, with a 5-move line", right: 8, longest: 5, detail: "One round of ten with eight right, including a line of five moves or more." },
      { id: "safety-19", kind: "safety", title: "Safety test: 19 of 20", need: 19, detail: "Twenty positions; nineteen must be complete." },
      { id: "vision-20", kind: "vision", title: "Board vision: 20 squares in 30 seconds from both sides", score: 20, detail: "Find the square, from White's side and from Black's." },
    ],
    courses: [
      {
        id: "naroditsky-speedrun",
        title: "Speedrun series",
        by: "GM Daniel Naroditsky",
        kind: "video",
        free: true,
        url: "https://www.youtube.com/@DanielNaroditskyGM",
        covers: "He plays up through every rating band, thinking aloud about plans, not only tactics.",
        why: "The best free teaching of how to choose a plan; watch the 1200 to 1500 games.",
      },
      {
        id: "naroditsky-endgames",
        title: "Principles of Chess Endgames",
        by: "GM Daniel Naroditsky",
        kind: "video",
        free: true,
        url: yt("Naroditsky Principles of Chess Endgames"),
        covers: "Hour-long lectures on pawn endings, rook endings and the rest.",
        why: "Goes with the endgame course at this milestone.",
      },
      {
        id: "lasker-strategy",
        title: "Chess Strategy",
        by: "Edward Lasker (1915, public domain)",
        kind: "book",
        free: true,
        url: "https://www.gutenberg.org/ebooks/5614",
        covers: "Opening principles, the middlegame and the endgame, with annotated games.",
        why: "A free, readable strategy book.",
      },
      {
        id: "winning-chess-strategies",
        title: "Winning Chess Strategies",
        by: "Yasser Seirawan",
        kind: "book",
        free: false,
        url: null,
        price: "about $20",
        covers: "Material, piece play, pawn structure, space and king safety, one chapter each.",
        why: "The standard first strategy book; the middlegame course follows the same order of ideas.",
      },
      {
        id: "amateurs-mind",
        title: "The Amateur's Mind",
        by: "Jeremy Silman",
        kind: "book",
        free: false,
        url: null,
        price: "about $20",
        covers: "Club players think aloud in set positions, and a master corrects the thinking.",
        why: "Fixes the wrong plans players pick at exactly this level.",
      },
      {
        id: "simple-chess",
        title: "Simple Chess",
        by: "Michael Stean",
        kind: "book",
        free: false,
        url: null,
        price: "about $13",
        covers: "Outposts, weak pawns, open files and space in under 200 pages.",
        why: "Short and concrete; pairs with the structure lessons.",
      },
    ],
  },
  {
    id: "l4",
    from: 1500,
    to: 1800,
    title: "Deeper",
    why: "Every endgame in the course, deeper openings, and calculation you can trust.",
    know: [
      "Every exercise in the endgame course, and the practical rook endings.",
      "Typical plans for the pawn structures your openings give you.",
      "Attacking the castled king: the standard sacrifices, and when they work.",
      "Defending a worse position without collapsing.",
      "Calculating forcing lines six or seven moves deep.",
      "Your repertoire to the end of theory you actually meet, with a reason for each move.",
    ],
    items: [
      { kind: "lessons", slug: "strategy", ids: ["pawn-chains", "pawn-majorities", "pawn-breaks", "weak-squares"], label: "Middlegame: pawn chains, majorities, pawn breaks, weak squares", href: "/learn/strategy" },
      { kind: "lessons", slug: "strategy", ids: ["botvinnik-setup", "closed-sicilian-formation", "benko-structure", "nimzo-doubled-pawns", "scheveningen-centre", "dragon-formation", "boleslavsky-hole", "boleslavsky-wall", "rauzer-formation", "hypermodern-play"], label: "Middlegame: nine more pawn structures, and hypermodern play", href: "/learn/strategy" },
      { kind: "lessons", slug: "strategy", ids: ["greek-gift", "king-attack-sacrifices", "pawn-storm", "defending", "making-a-plan"], label: "Middlegame: the sacrifices against a castled king, pawn storms, defending, making a plan", href: "/learn/strategy" },
      { kind: "lessons", slug: "strategy", ids: ["opposite-side-castling", "h-pawn-attack", "king-walk", "octopus-knight", "hanging-pawns", "rolling-centre", "restraint"], label: "Middlegame: castling on opposite sides, the h-pawn attack, the king walk, the octopus knight, hanging pawns, the rolling center, restraint", href: "/learn/strategy" },
      { kind: "lessons", slug: "tactics", ids: ["cross-check", "exchange-sacrifice", "double-bishop-sacrifice", "sacrifices-on-the-king", "domination", "combinations"], label: "Tactic lessons: the cross-check, the exchange sacrifice, Lasker's double bishop sacrifice, sacrifices on the king, domination, combinations", href: "/train/basics#tactics-idea" },
      { kind: "endgameCount", count: 45, label: "Forty-five endgame course exercises", href: "/learn/endgames" },
      { kind: "openingChapters", count: 24, label: "Twenty-four opening lesson chapters", href: "/learn" },
      { kind: "cardsKnown", count: 200, label: "Know 200 repertoire moves", href: "/train/openings" },
      { kind: "puzzlesSolved", count: 1500, label: "Solve 1,500 puzzles", href: "/train/puzzles" },
      { kind: "puzzleRating", rating: 1850, label: "A puzzle rating of 1850", href: "/train/puzzles" },
      { kind: "masterGames", count: 12, label: "Play through twelve master games", href: "/games/masters" },
      { kind: "sparring", count: 10, label: "Win or hold ten sparring positions", href: "/train/sparring" },
    ],
    tests: [
      { id: "calc-7", kind: "calculation", title: "Calculation: 9 of 10, with a 7-move line", right: 9, longest: 7, detail: "One round of ten with nine right, including a line of seven moves or more." },
      { id: "mate-kr-60", kind: "mate", title: "Mate with king and rook inside a minute", fen: "8/8/8/4k3/8/8/8/R3K3 w - - 0 1", seconds: 60, maxMoves: 30, detail: "Checkmate within 30 moves and 60 seconds." },
      { id: "clean-20", kind: "clean", title: "Twenty practice games in a row with nothing hung", games: 20, detail: "Games of 10 moves or more." },
    ],
    courses: [
      {
        id: "lichess-video",
        title: "Lichess video library",
        by: "Lichess",
        kind: "video",
        free: true,
        url: "https://lichess.org/video",
        covers: "A free index of instructive videos by opening, theme and level.",
        why: "The quickest way to find a good lecture on a structure or opening you play.",
      },
      {
        id: "100-endgames",
        title: "100 Endgames You Must Know",
        by: "Jesús de la Villa",
        kind: "book",
        free: false,
        url: null,
        price: "about $25",
        covers: "The theoretical positions that come up most, each explained until it sticks.",
        why: "The endgame book most often recommended from this level on. Its workbook, below, tests the same endings.",
      },
      {
        id: "100-endgames-workbook",
        title: "The 100 Endgames You Must Know Workbook",
        by: "Jesús de la Villa",
        kind: "book",
        free: false,
        url: null,
        price: "about $25",
        covers: "Exercises on the same endings: knight, queen and rook against pawns, bishop endings, rook and pawn against rook, pawn endings.",
        why: "Tests whether the theory has stuck. Set a position up on the analysis board to play it out against the engine.",
      },
      {
        id: "woodpecker",
        title: "The Woodpecker Method",
        by: "Axel Smith and Hans Tikkanen",
        kind: "book",
        free: false,
        url: null,
        price: "about $30",
        covers: "1,128 tactics from world champions' games, solved in repeated cycles.",
        why: "The repetition method the app's returning puzzles are built on, with harder material than the workbooks. For when 1500 tactics feel easy.",
      },
      {
        id: "reassess",
        title: "How to Reassess Your Chess (4th edition)",
        by: "Jeremy Silman",
        kind: "book",
        free: false,
        url: null,
        price: "about $30",
        covers: "Planning from imbalances: minor pieces, structure, space, files, development.",
        why: "The usual next step after The Amateur's Mind.",
      },
      {
        id: "yusupov-1",
        title: "Build Up Your Chess 1: The Fundamentals",
        by: "Artur Yusupov",
        kind: "book",
        free: false,
        url: null,
        price: "about $30",
        covers: "24 lessons across tactics, strategy and endgames, each with a graded test.",
        why: "Hard, structured homework; the series many strong players credit.",
      },
    ],
  },
  {
    id: "l5",
    from: 1800,
    to: 2000,
    title: "The last two hundred",
    why: "Fewer new ideas, more accuracy: structure knowledge, exact endgames and long calculation.",
    know: [
      "The plans, good trades and typical endgames of each pawn structure in your repertoire.",
      "Prophylaxis: stopping the opponent's plan before starting yours.",
      "Converting small advantages in the endgame; the technique of two weaknesses.",
      "Calculating eight moves deep, with candidate moves and a final check.",
      "Your repertoire as a whole: move orders, transpositions, and what to do when the opponent leaves it early.",
    ],
    items: [
      { kind: "openingChapters", count: 40, label: "Forty opening lesson chapters", href: "/learn" },
      { kind: "endgameCount", count: courseItems().length, label: "Every endgame course exercise, the famous endings too", href: "/learn/endgames" },
      { kind: "lessons", slug: "tactics", ids: ["novotny"], label: "Tactic lesson: the Novotny and the Plachutta", href: "/train/basics#tactics-idea" },
      { kind: "cardsKnown", count: 300, label: "Know 300 repertoire moves", href: "/train/openings" },
      { kind: "puzzlesSolved", count: 2500, label: "Solve 2,500 puzzles", href: "/train/puzzles" },
      { kind: "puzzleRating", rating: 2100, label: "A puzzle rating of 2100", href: "/train/puzzles" },
      { kind: "masterGames", count: 25, label: "Play through twenty-five master games", href: "/games/masters" },
      { kind: "sparring", count: 20, label: "Win or hold twenty sparring positions", href: "/train/sparring" },
      { kind: "debriefs", count: 40, label: "Debrief forty lost games", href: "/games" },
    ],
    tests: [
      { id: "calc-8", kind: "calculation", title: "Calculation: 9 of 10, with an 8-move line", right: 9, longest: 8, detail: "One round of ten with nine right, including a line of eight moves." },
      { id: "safety-20", kind: "safety", title: "Safety test: 20 of 20", need: 20, detail: "Twenty positions, every capture and check in all of them." },
      { id: "vision-25", kind: "vision", title: "Board vision: 25 squares in 30 seconds from both sides", score: 25, detail: "Find the square, from White's side and from Black's." },
    ],
    courses: [
      {
        id: "stl-lectures",
        title: "Saint Louis Chess Club lectures",
        by: "Saint Louis Chess Club",
        kind: "video",
        free: true,
        url: yt("Saint Louis Chess Club lecture"),
        covers: "Hundreds of free grandmaster lectures on structures, classic games and endgames.",
        why: "Deep, free material on specific structures once the basics are in place.",
      },
      {
        id: "chess-structures",
        title: "Chess Structures: A Grandmaster Guide",
        by: "Mauricio Flores Rios",
        kind: "book",
        free: false,
        url: null,
        price: "about $30",
        covers: "28 pawn structures, each with its plans for both sides and model games.",
        why: "Structure knowledge is the main gap between 1800 and 2000.",
      },
      {
        id: "mastering-strategy",
        title: "Mastering Chess Strategy",
        by: "Johan Hellsten",
        kind: "book",
        free: false,
        url: null,
        price: "about $30",
        covers: "Strategy as a training course: short lessons and 380 exercises.",
        why: "Exercises, not only reading, on the themes of this milestone.",
      },
      {
        id: "endgame-strategy",
        title: "Endgame Strategy",
        by: "Mikhail Shereshevsky",
        kind: "book",
        free: false,
        url: null,
        price: "about $25",
        covers: "How to play endgames that aren't theoretical: the king, two weaknesses, not hurrying.",
        why: "Teaches converting small advantages, which decides games at this level.",
      },
      {
        id: "art-of-attack",
        title: "Art of Attack in Chess",
        by: "Vladimir Vuković",
        kind: "book",
        free: false,
        url: null,
        price: "about $25",
        covers: "Attacking the castled and the uncastled king: the classic bishop sacrifice, focal points, defense.",
        why: "The attacking book lists for 1800 and above keep returning to. Read it once your tactics are reliable.",
      },
    ],
  },
  {
    id: "l6",
    from: 2000,
    to: 2200,
    beyond: true,
    title: "Beyond 2000: toward master",
    why: "Past 2000 there is little left that is new. What separates a 2000 player from a 2200 player is depth: analyzing your own games honestly, knowing your structures through model games, exact endgames, and calculation trained on hard positions. The app's lessons end here, so this part is mostly a way of working and a reading list.",
    know: [
      "Analyzing your own games without the engine first: the turning points, what you were thinking, the real cause of each mistake. Then check with the engine.",
      "A repertoire built on understanding: for every structure you reach, a handful of model games you know well, not only the move orders.",
      "Exact endgame theory: the rook endings and key positions of Dvoretsky's manual, not just the hundred you must know.",
      "Calculation as a trained skill: candidate moves, comparing lines, seeing ten moves ahead, and solving studies.",
      "Prophylactic thinking as a habit: what does my opponent want, on every move.",
      "Dynamic play: the initiative, exchange sacrifices, and judging positions where material isn't level.",
      "Practical skills: managing the clock, preparing for a known opponent, and defending a bad position for a long time.",
    ],
    items: [
      { kind: "puzzlesSolved", count: 4000, label: "Solve 4,000 puzzles", href: "/train/puzzles" },
      { kind: "puzzleRating", rating: 2300, label: "A puzzle rating of 2300", href: "/train/puzzles" },
      { kind: "cardsKnown", count: 500, label: "Know 500 repertoire moves", href: "/train/openings" },
      { kind: "masterGames", count: 50, label: "Play through fifty master games (guess the move)", href: "/games/masters" },
      { kind: "sparring", count: 40, label: "Win or hold forty sparring positions", href: "/train/sparring" },
      { kind: "drill", drill: "calculation", count: 30, label: "Thirty calculation rounds", href: "/train/calculation" },
      { kind: "debriefs", count: 80, label: "Debrief eighty lost games", href: "/games" },
    ],
    tests: [
      { id: "calc-10of10", kind: "calculation", title: "Calculation: 10 of 10, with an 8-move line", right: 10, longest: 8, detail: "One round of ten with every answer right, including a line of eight moves." },
      { id: "mate-kr-45", kind: "mate", title: "Mate with king and rook inside 45 seconds", fen: "8/8/8/4k3/8/8/8/R3K3 w - - 0 1", seconds: 45, maxMoves: 25, detail: "Checkmate within 25 moves and 45 seconds: technique that needs no thought." },
      { id: "vision-30", kind: "vision", title: "Board vision: 30 squares in 30 seconds from both sides", score: 30, detail: "Find the square, from White's side and from Black's." },
    ],
    courses: [
      {
        id: "chessdojo",
        title: "ChessDojo: videos and the free training plan",
        by: "Jesse Kraai, David Pruess and Kostya Kavutskiy",
        kind: "video",
        free: true,
        url: "https://www.youtube.com/@ChessDojo",
        covers: "How to train at each rating up to 2500: analyzing your own games, sparring, what to read and in what order.",
        why: "Its central idea is the one this milestone rests on: the work that counts is the analysis of your own games.",
      },
      {
        id: "hanging-pawns",
        title: "Hanging Pawns: middlegame and structure series",
        by: "Stjepan Tomić",
        kind: "video",
        free: true,
        url: "https://www.youtube.com/@HangingPawns",
        covers: "Pawn structures, strategic themes and openings, each explained from model games.",
        why: "Free, organized by structure, and the usual free recommendation for players above 1800.",
      },
      {
        id: "killer-chess-training",
        title: "Killer Chess Training: free classes",
        by: "Jacob Aagaard, Sam Shankland and others",
        kind: "video",
        free: true,
        url: yt("Killer Chess Training Aagaard class"),
        covers: "Sample classes from an academy for ambitious players: calculation, endgames and analyzed games.",
        why: "The authors of the books below working through positions aloud: the nearest free thing to a lesson at this level.",
      },
      {
        id: "lichess-broadcasts",
        title: "Lichess broadcasts",
        by: "Lichess",
        kind: "interactive",
        free: true,
        url: "https://lichess.org/broadcast",
        covers: "Live and finished elite tournaments, move by move, with the engine switched off until you want it.",
        why: "Following strong games in your own openings, guessing the moves, is training at any level. The app's Master games does the same from your database.",
      },
      {
        id: "dvoretsky-endgame-manual",
        title: "Dvoretsky's Endgame Manual",
        by: "Mark Dvoretsky",
        kind: "book",
        free: false,
        url: null,
        price: "about $35",
        covers: "Every theoretical ending a strong player needs, with the essential positions marked out from the rest.",
        why: "The book every list for this level starts with. Work through the marked positions first; the rest is reference.",
      },
      {
        id: "gm-prep-calculation",
        title: "Grandmaster Preparation: Calculation",
        by: "Jacob Aagaard",
        kind: "book",
        free: false,
        url: null,
        price: "about $30",
        covers: "Hard calculation exercises grouped by method: candidate moves, elimination, intermediate moves, prophylaxis.",
        why: "Calculation is trained by solving positions that are too hard to solve quickly. This is the standard collection.",
      },
      {
        id: "gm-prep-positional",
        title: "Grandmaster Preparation: Positional Play",
        by: "Jacob Aagaard",
        kind: "book",
        free: false,
        url: null,
        price: "about $30",
        covers: "Three questions for any quiet position (weaknesses, worst piece, the opponent's idea), then 220 exercises.",
        why: "It turns positional judgment into something you can practice. The Making a plan lesson here is the first step of it.",
      },
      {
        id: "yusupov-evolution",
        title: "Boost Your Chess and Chess Evolution (six volumes)",
        by: "Artur Yusupov",
        kind: "book",
        free: false,
        url: null,
        price: "about $30 each",
        covers: "A complete course in lessons of a few pages, each followed by twelve test positions with a pass mark.",
        why: "The most thorough course in print. The Boost Your Chess volumes fit 1800 to 2100, Chess Evolution 2000 and above.",
      },
      {
        id: "gelfand-positional",
        title: "Positional Decision Making in Chess",
        by: "Boris Gelfand",
        kind: "book",
        free: false,
        url: null,
        price: "about $30",
        covers: "A world championship challenger explains his own decisions, built around the games of Rubinstein.",
        why: "How a top player actually thinks in quiet positions, which no exercise book shows.",
      },
      {
        id: "pump-up-your-rating",
        title: "Pump Up Your Rating",
        by: "Axel Smith",
        kind: "book",
        free: false,
        url: null,
        price: "about $30",
        covers: "A training method: how to analyze your games, keep a list of your mistakes, and build an opening file.",
        why: "It teaches the way of working this milestone asks for, not more chess knowledge.",
      },
      {
        id: "zurich-1953",
        title: "Zurich International Chess Tournament 1953",
        by: "David Bronstein",
        kind: "book",
        free: false,
        url: null,
        price: "about $17",
        covers: "All 210 games of one of the strongest tournaments ever held, annotated in words more than variations.",
        why: "The classic game collection for the middlegame. Play the games through in the app and guess the moves.",
      },
      {
        id: "chessable-repertoires",
        title: "A Chessable repertoire course for your main openings",
        by: "Various grandmasters",
        kind: "interactive",
        free: false,
        url: null,
        price: "about $100 to $200 each",
        covers: "A complete repertoire in one opening with video and drilling. Short free versions exist for most of them.",
        why: "At this level your openings need a professional's file. Buy one for an opening you will really play, and bring its lines into your repertoire here.",
      },
    ],
  },
];

export const testById = (id: string): SkillTest | undefined => LEVELS.flatMap((l) => l.tests).find((t) => t.id === id);
export const courseById = (id: string): Course | undefined => LEVELS.flatMap((l) => l.courses).find((c) => c.id === id);

/** The numbered milestones of the road. The stretch beyond its end is not one of them: every page counts with this. */
export const MILESTONES = LEVELS.filter((l) => !l.beyond).length;

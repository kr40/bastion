import { type SyllabusSubject, syllabus } from "./syllabus";

/** Short guides, one per area of the app, shown on /help. Plain text; `links` point at the screens they describe. */

/**
 * How many lessons a subject has, counted from the app's own list. The guide used to say "seven lessons" and
 * "63 exercises" long after there were 91 and 86 (found while PLAN-9 was reading every screen for figures).
 */
const LESSONS = (subject: SyllabusSubject) => syllabus().filter((i) => i.subject === subject).length;

export interface Guide {
  id: string;
  title: string;
  /** One line on what the area is for. */
  summary: string;
  steps: string[];
  links: { href: string; label: string }[];
}

export const GUIDES: Guide[] = [
  {
    id: "start",
    title: "Getting started",
    summary: "Bring in your games, and the app works out what to train.",
    steps: [
      "On first launch, enter your Lichess or Chess.com username. Your recent games are imported and checked by the engine in the background.",
      "Today shows the plan: cards from your new games, opening cards due, puzzles, and a lesson from your milestone on the road to 2000. Fifteen minutes a day is enough to start.",
      "Press ? on any screen for the keyboard shortcuts, or Ctrl+K to jump anywhere.",
    ],
    links: [
      { href: "/", label: "Home" },
      { href: "/games", label: "My games" },
    ],
  },
  {
    id: "path",
    title: "The road to 2000 and Today",
    summary: "Milestones from your rating today to 2000, and a daily plan built from them.",
    steps: [
      "Road to 2000 (Learn) has five milestones tied to your Chess.com rating: 700 to 1000, 1000 to 1200, 1200 to 1500, 1500 to 1800 and 1800 to 2000. Each says what to know at that level and has a checklist across the app (lessons, puzzles, repertoire, master games, sparring, debriefs) measured from what you've done. After the fifth comes Beyond 2000: what to work on towards master, with its own checklist and reading list.",
      "A milestone is reached when its study is done and your rating has got there. The page tells the two apart, so you can see when your rating runs ahead of what you know, or behind it.",
      "Recommended courses (Learn, under All tools) lists the best outside material for each milestone: free video series, free written courses and public-domain books, courses you own, and books worth buying. Tick one off when you've been through it.",
      "Skill tests finish a level: a timed mate against the engine, a safety test of twenty positions, your repertoire's main lines from memory, and records you earn in practice games and drills. Take them as often as you like; a pass stays a pass.",
      "Today builds the plan in a fixed order: cards from your new games, due opening reviews, puzzles, one lesson step from your level, then a sparring position or a master game when there's time. The budget (15, 30 or 45 minutes) sizes it.",
      "Progress (My games) shows your level, the skills you've passed, ratings, repertoire moves you know and lessons done.",
    ],
    links: [
      { href: "/path", label: "Road to 2000" },
      { href: "/learn/courses", label: "Recommended courses" },
      { href: "/progress", label: "Insights: Progress" },
    ],
  },
  {
    id: "games",
    title: "Your games",
    summary: "Every game you've played, reviewed move by move.",
    steps: [
      "Open a game to review it: each mistake is marked on the board, with the better move and a short explanation.",
      "Insights groups your games: the openings you do well and badly in, when in the game you go wrong, and how you're improving.",
      "Mistakes you make become training cards automatically (My games, then My mistakes).",
    ],
    links: [
      { href: "/games", label: "My games" },
      { href: "/games/insights", label: "Insights" },
    ],
  },
  {
    id: "own-games",
    title: "Learning from your games",
    summary: "New games feed your training, mistakes are explained, and their mistakes become chances to punish.",
    steps: [
      "With automatic fetching switched on (Settings, Your games), new Chess.com and Lichess games are fetched in the background on your chosen schedule (default every 2 hours), analyzed, and wait on Today. Each one's mistakes become cards.",
      "A review names every move, from brilliant to blunder, with the same sign on the board, in the move list and in the summary, which counts each kind for both sides. A miss is a chance your opponent gave you that you let go.",
      "It says why a move was a mistake where it can prove it: a piece left hanging, a fork, pin or skewer it allowed, a mate it missed. What it allowed, and Better line, show it on the board.",
      "Punish their mistakes drills the moments your opponents went wrong and you didn't take advantage.",
      "Your own look first (under each new game on Today): before the engine's verdict, write your plan, name the move where the game turned and your worst move, then compare your reading with the engine's.",
      "After a loss, the review asks once why your worst mistake happened. Your habits counts the answers.",
      "Five puzzles like this, on a mistake, opens puzzles with the same pattern; puzzles you fail come back the next day.",
    ],
    links: [
      { href: "/train/mistakes", label: "My mistakes" },
      { href: "/train/punish", label: "My mistakes: Theirs" },
      { href: "/games/habits", label: "Insights: Habits" },
    ],
  },
  {
    id: "courses",
    title: "Middlegame and endgame courses",
    summary: "Short lessons that end on the board, chosen for the mistakes in your games.",
    steps: [
      `Middlegame and strategy: ${LESSONS("Middlegame")} lessons, from checks, captures and threats and counting before a capture to pawn structures, attack and defense. The one for your most common kind of mistake is marked For your games.`,
      `Endgames: ${LESSONS("Endgames")} endings, from the basic mates to the Lucena and Philidor positions and famous studies, played against the engine. Endings that arise from your openings come first.`,
      "Key positions turns what each lesson says to remember into cards on the same schedule as your openings.",
      "Play it out lists positions to play to a goal: Win it (games you were winning and didn't win), Save it (where a game turned lost), the course's positions, and positions you save.",
    ],
    links: [
      { href: "/learn/strategy", label: "Middlegame and strategy" },
      { href: "/learn/endgames", label: "Endgames" },
      { href: "/train/sparring", label: "Play it out" },
    ],
  },
  {
    id: "habits",
    title: "Habits",
    summary: "The look before every move, calculation, and what your games say about when to stop.",
    steps: [
      "In practice games, the safety gate holds a move that leaves a piece to be taken for nothing and asks what they can take. It stops every such move at first, then less often as you hang fewer pieces. Switch it off in the game setup.",
      "Blunder check: positions from your own games just before a piece was lost. Play every capture, then every check, the side to move has.",
      "Calculation: read a few moves, picture the board, and say where a piece is, whether a piece is attacked, or whether it's check or mate. Lines grow as you get them right.",
      "Spot the mistake: five moves from one of your games, one of them a real mistake. Step through them and say which.",
      "Which move is better: a position from your games with two moves, the one that was played and the engine's. Compare what each allows, then choose.",
      "Board vision: name squares, or find them, from either side in 30 seconds.",
      "Your habits shows your score after losses in a row and by game number in a session, how fast your mistakes were played, and your clock, with how many games each number rests on.",
    ],
    links: [
      { href: "/train/blunder-check", label: "Blunder check" },
      { href: "/train/calculation", label: "Calculation" },
      { href: "/train/spot-the-mistake", label: "Spot the mistake" },
      { href: "/train/two-moves", label: "Which move is better" },
      { href: "/train/drills", label: "Drills" },
      { href: "/games/habits", label: "Insights: Habits" },
    ],
  },
  {
    id: "masters",
    title: "Master games and deeper openings",
    summary: "Learn from strong players beating club players in your openings, and grow your repertoire.",
    steps: [
      "Master games finds games from your reference databases where a strong player beat a much weaker one in an opening you play. Guess the move plays through one: full credit for the master's move or one as good, half for one nearly as good.",
      "Go deeper (on a lesson page or a repertoire line) proposes the next moves of a line from lessons, your book, the database and players at your level, each checked by the engine and shown with its reason before anything is added.",
    ],
    links: [
      { href: "/games/masters", label: "Guess the move" },
      { href: "/learn/repertoire", label: "Repertoire" },
    ],
  },
  {
    id: "maia",
    title: "Human-like opponents (Maia)",
    summary: "A practice opponent that plays like a person of the rating you pick.",
    steps: [
      "Maia-3 predicts the moves people of a given rating play. Once configured in Settings (under Advanced → Human-like opponents), practice games can use it for the whole game, and each reply says how common it is at that rating.",
      "The analysis board's Explorer has a Human (Maia) tab: what players at your rating play in any position, even ones no database reaches.",
      "Settings, Human-like opponents: switch it on or off, choose the model, and test it.",
    ],
    links: [
      { href: "/train/practice", label: "Practice game" },
      { href: "/settings", label: "Settings" },
    ],
  },
  {
    id: "databases",
    title: "Reference databases",
    summary: "Millions of master and online games to search, on your own computer.",
    steps: [
      "Databases, then Add a database: give the path of a PGN file (for example Lumbra's Gigabase). A large file takes a few minutes to import and runs in the background.",
      "Search by player, event, year, rating, ECO code or result. Statistics shows results, ratings and lengths for everything a search finds.",
      "Find a position with Position search: exact positions, pieces on squares, or material.",
      "Opening codes lists every ECO code with its games. Name tools merges different spellings of the same player: one button for spellings that differ only in case, spacing or punctuation, one for initials that fit a single full name. Both are in the menu under Reference.",
      "Find duplicates (the menu on a database) marks games stored twice, even when the players' names are written differently: the surnames, year, result and every move must match.",
      "Collect games on the clipboard, then export them as PGN or copy them into one of your own databases.",
    ],
    links: [
      { href: "/games/databases", label: "Databases" },
      { href: "/games/databases/eco", label: "Databases: Opening codes" },
      { href: "/games/databases/names", label: "Databases: Names" },
    ],
  },
  {
    id: "players",
    title: "Players and events",
    summary: "Any player's record, openings and best games, and any tournament's table.",
    steps: [
      "Players: search a name to see their results, rating history, openings with each color, opponents and best wins.",
      "Look up online adds a photo and FIDE details from Wikidata, only when you ask.",
      "Compare two players head to head, or Prepare against a player to plan for a game with them.",
      "Events: find a tournament by name and year for its standings, cross-table and games.",
    ],
    links: [
      { href: "/games/players", label: "Players" },
      { href: "/games/events", label: "Events" },
    ],
  },
  {
    id: "analysis",
    title: "Analysis board",
    summary: "Look at any position or game with the engine, the explorer and your notes.",
    steps: [
      "Play moves on the board or load a PGN or FEN. Side lines, comments, ?/! marks, arrows and circled squares are all kept.",
      "The engine shows its best lines. Choose how long it thinks, lock it on a position while you look around, or compare a second engine.",
      "The crosshair button (or T) shows the threat: what the other side would play if it could move again, as a red arrow.",
      "With a game on the board, the evaluation graph under the engine shows White's winning chances move by move. Select a point to jump there. Games opened from a link draw it by themselves.",
      "The wand button annotates a whole game: mistakes get marks and the engine's better line is added.",
      "With seven pieces or fewer, Ask the endgame tablebase gives the exact result of every move. Tables on the Bastion host answer first (Settings says which you have); the rest are asked online.",
      "The Explorer shows what masters, players at your level, your own games and your opening book play here.",
      "Open a game from your games or a database and your analysis is saved with it as you work.",
    ],
    links: [{ href: "/analysis", label: "Analysis board" }],
  },
  {
    id: "openings",
    title: "Openings and your repertoire",
    summary: "Learn openings, then keep the moves you play and drill them.",
    steps: [
      "The Library has lessons for each opening. Finish one and its moves can join your repertoire.",
      "Repertoire shows your moves for White and Black as a tree, with how well you know each one. Coverage tells you how much of real play you have an answer for, and the biggest gaps.",
      "Add moves from the prep board, a PGN, your own games or an opening book. Experimental sets let you try an opening without changing your main repertoire.",
      "Prepare for an opponent from their username or a name in your databases: their usual openings, how they meet your lines, and a short plan.",
      "The second screen (the monitor button on the analysis board) shows your prepared move for the position in large type, in another window or on a phone.",
    ],
    links: [
      { href: "/learn", label: "Library" },
      { href: "/learn/repertoire", label: "Repertoire" },
      { href: "/learn/prep/opponent", label: "Prepare for an opponent" },
    ],
  },
  {
    id: "train",
    title: "Training",
    summary: "Short daily sessions that space out what you need to remember.",
    steps: [
      "Opening review asks your repertoire moves on a spaced schedule: what you know well comes back less often.",
      "Drill one line from the Repertoire page, or try a timed round with 10 seconds a move.",
      "Mistakes turns positions you got wrong in your games into cards. Puzzles and Checkmates and tactics build the basics.",
      "Practice game plays a bot at your level that opens the way your real opponents do, with takebacks and hints if you want them.",
    ],
    links: [
      { href: "/train/openings", label: "Opening review" },
      { href: "/train/practice", label: "Practice game" },
    ],
  },
  {
    id: "coach",
    title: "Coach",
    summary: "Ask questions about a position, a game or your play, in plain words.",
    steps: [
      "The coach needs your own Claude or Gemini key, added in Settings. Every move it names is checked by the engine first.",
      "Ask coach (bottom left) knows which screen and position you're on.",
    ],
    links: [{ href: "/coach", label: "Coach" }],
  },
  {
    id: "settings",
    title: "Engines, books and settings",
    summary: "Make the app stronger and yours.",
    steps: [
      "Engines: the built-in Stockfish works everywhere. Add a native engine on the Bastion host (any UCI program, or the full Stockfish that ships with the app) or a remote engine server for deeper analysis.",
      "Opening books: add a Polyglot .bin file. Its moves show on the analysis board, the practice bot can play from it, and it can build repertoire lines.",
      "Board: pieces, colors, coordinates, move animation, sounds, premoves and more.",
      "Backups save your games, repertoire, training and notes to one file. Keys and machine-local file paths are left out.",
    ],
    links: [{ href: "/settings", label: "Settings" }],
  },
];

/** Plain-language definitions. Hand-written and reviewed; the coach never invents these. */
export const GLOSSARY = {
  fork: {
    term: "Fork",
    definition: "One piece attacks two or more enemy pieces at the same time, so your opponent can only save one.",
  },
  pin: {
    term: "Pin",
    definition:
      "A piece can't move without exposing a more valuable piece behind it. If that piece is the king, moving is illegal.",
  },
  skewer: {
    term: "Skewer",
    definition:
      "A valuable piece is attacked along a line and has to move, leaving the piece behind it to be taken. Like a pin, but the more valuable piece is in front.",
  },
  discovered: {
    term: "Discovered attack",
    definition:
      "Moving one piece out of the way uncovers an attack by the piece behind it, so two threats arrive at once.",
  },
  promotion: {
    term: "Promotion",
    definition: "A pawn that reaches the far side of the board becomes a queen (or another piece), usually deciding the game.",
  },
  development: {
    term: "Development",
    definition: "Moving your knights and bishops off their starting squares so they can join the game.",
  },
  tempo: {
    term: "Tempo",
    definition: "A single move, thought of as time. Gaining a tempo means making progress while your opponent wastes a move.",
  },
  gambit: {
    term: "Gambit",
    definition: "An opening where you give up material, usually a pawn, to get faster development or an attack.",
  },
  friedLiver: {
    term: "Fried Liver Attack",
    definition:
      "A sacrifice in the Two Knights Defense: White gives up a knight on f7 to drag Black's king into the open.",
  },
  checkmate: {
    term: "Checkmate",
    definition: "The king is attacked and there is no legal way to escape. The game is over.",
  },
  backRank: {
    term: "back rank",
    definition:
      "The row your pieces start on. A king there, boxed in by its own pawns, can be checkmated by a single rook or queen. Moving one of those pawns gives the king an escape square.",
  },
  book: {
    term: "Book move",
    definition: "A move that is part of known opening theory: the moves strong players have tested and agree on.",
  },
  doubleCheck: {
    term: "Double check",
    definition: "Two pieces give check at the same time. Only a king move answers it, because nothing can block or capture both.",
    see: { href: "/train/tactics/doubleCheck", label: "Lesson" },
  },
  discoveredCheck: {
    term: "Discovered check",
    definition: "A piece moves out of the way and the piece behind it gives check. The piece that moved can take or attack anything, because the check must be answered first.",
    see: { href: "/train/tactics/discoveredCheck", label: "Lesson" },
  },
  deflection: {
    term: "Deflection",
    definition: "Forcing a defending piece away from the square or piece it guards.",
    see: { href: "/train/tactics/deflection", label: "Lesson" },
  },
  attraction: {
    term: "Attraction (decoy)",
    definition: "Luring a piece, usually the king, onto a square where something bad happens to it: a fork, a pin or a mate.",
    see: { href: "/train/tactics/attraction", label: "Lesson" },
  },
  removingDefender: {
    term: "Removing the defender",
    definition: "Capturing or driving off the piece that guards something, so that what it guarded can be taken.",
    see: { href: "/train/tactics/capturingDefender", label: "Lesson" },
  },
  interference: {
    term: "Interference",
    definition: "Putting a piece between an enemy piece and the square or piece it guards, cutting the line.",
    see: { href: "/train/tactics/interference", label: "Lesson" },
  },
  clearance: {
    term: "Clearance",
    definition: "Moving one of your own pieces out of the way, often with a threat, so another can use the square or line.",
    see: { href: "/train/tactics/clearance", label: "Lesson" },
  },
  xray: {
    term: "X-ray",
    definition: "A piece attacking or defending through another piece on the same line.",
    see: { href: "/train/tactics/xRayAttack", label: "Lesson" },
  },
  zwischenzug: {
    term: "In-between move (zwischenzug)",
    definition: "Instead of the expected recapture, a move the opponent must answer first, usually a check. Also called an intermezzo.",
    see: { href: "/train/tactics/intermezzo", label: "Lesson" },
  },
  sacrifice: {
    term: "Sacrifice",
    definition: "Giving up material on purpose for something worth more: a mate, a bigger piece, or an attack.",
    see: { href: "/train/tactics/sacrifice", label: "Lesson" },
  },
  exchangeSac: {
    term: "The exchange",
    definition: "A rook for a bishop or knight. Winning the exchange means getting the rook; an exchange sacrifice means giving it.",
  },
  overloaded: {
    term: "Overloaded piece",
    definition: "A piece with two defensive jobs. Make it do one, and the other is left undone.",
  },
  desperado: {
    term: "Desperado",
    definition: "A piece that is lost anyway, so it takes whatever it can first.",
  },
  battery: {
    term: "Battery",
    definition: "Two pieces lined up on the same file, rank or diagonal, such as a queen in front of a bishop, so they attack the same square together.",
  },
  hanging: {
    term: "Hanging piece",
    definition: "A piece that is attacked and not defended, or not defended enough. Also called loose, or en prise.",
    see: { href: "/train/tactics/hangingPiece", label: "Lesson" },
  },
  trapped: {
    term: "Trapped piece",
    definition: "A piece with no safe square to move to. It is lost as soon as something cheaper attacks it.",
    see: { href: "/train/tactics/trappedPiece", label: "Lesson" },
  },
  zugzwang: {
    term: "Zugzwang",
    definition: "A position where every move makes things worse, and passing isn't allowed.",
    see: { href: "/train/tactics/zugzwang", label: "Lesson" },
  },
  perpetual: {
    term: "Perpetual check",
    definition: "A series of checks the other side can't escape. The position repeats and the game is drawn.",
  },
  stalemate: {
    term: "Stalemate",
    definition: "The side to move has no legal move and is not in check. The game is a draw, however much material the other side has.",
  },
  underpromotion: {
    term: "Underpromotion",
    definition: "Promoting a pawn to a knight, rook or bishop instead of a queen, usually for a knight fork or to avoid stalemate.",
  },
  smothered: {
    term: "Smothered mate",
    definition: "A knight checkmates a king that is completely surrounded by its own pieces.",
    see: { href: "/train/basics/smothered", label: "Lesson" },
  },
  luft: {
    term: "Escape square (luft)",
    definition: "A square for the castled king to step to, made by moving one of the pawns in front of it, so the back rank can't be used for mate.",
  },
  windmill: {
    term: "Windmill",
    definition: "A repeated discovered check: one piece checks, the king steps back, and the other piece takes something with check, over and over.",
  },
  material: {
    term: "Material",
    definition: "The pieces and pawns each side has, counted roughly as pawn 1, knight 3, bishop 3, rook 5, queen 9.",
  },
  minorPiece: {
    term: "Minor and major pieces",
    definition: "Knights and bishops are minor pieces. Rooks and queens are major pieces.",
  },
  centre: {
    term: "The centre",
    definition: "The four squares in the middle of the board (d4, e4, d5, e5). Pieces there reach both sides quickly, which is why openings fight for them.",
  },
  space: {
    term: "Space",
    definition: "The squares behind your pawns. More space means more room for your pieces and less for your opponent's.",
  },
  initiative: {
    term: "Initiative",
    definition: "Being the one who makes threats the other side has to answer. It is worth giving something small to keep it.",
  },
  compensation: {
    term: "Compensation",
    definition: "What you get in return for material you gave up: development, an attack, a strong pawn, the bishop pair.",
  },
  openFile: {
    term: "Open file",
    definition: "A file with no pawns on it. Rooks belong there. A half-open file has only the opponent's pawn on it.",
  },
  seventhRank: {
    term: "Seventh rank",
    definition: "The rank where the opponent's pawns start. A rook that reaches it attacks pawns from the side and shuts the king in.",
  },
  outpost: {
    term: "Outpost",
    definition: "A square in the opponent's half that no enemy pawn can attack, protected by one of your pawns. A knight on an outpost is often worth a rook.",
  },
  weakSquare: {
    term: "Weak square (hole)",
    definition: "A square that can no longer be guarded by a pawn. Enemy pieces can settle there.",
  },
  passedPawn: {
    term: "Passed pawn",
    definition: "A pawn with no enemy pawn in front of it or on the files next to it. Nothing but pieces can stop it queening.",
  },
  isolatedPawn: {
    term: "Isolated pawn",
    definition: "A pawn with no pawn of its own colour on the files next to it. It can only be defended by pieces.",
  },
  doubledPawns: {
    term: "Doubled pawns",
    definition: "Two pawns of the same colour on one file. They can't protect each other and the front one blocks the back one.",
  },
  backwardPawn: {
    term: "Backward pawn",
    definition: "A pawn left behind its neighbours, unable to advance safely and with no pawn to defend it.",
  },
  pawnChain: {
    term: "Pawn chain",
    definition: "Pawns on a diagonal, each defending the next. Attack it at the base, the pawn at the back.",
  },
  pawnMajority: {
    term: "Pawn majority",
    definition: "More pawns than the opponent on one side of the board. Advanced correctly, a majority makes a passed pawn.",
  },
  bishopPair: {
    term: "Bishop pair",
    definition: "Having both bishops when the opponent doesn't. Together they cover every square, and they grow stronger as the position opens.",
  },
  badBishop: {
    term: "Good and bad bishop",
    definition: "A bishop is bad when its own pawns stand on its colour and block it, and good when they stand on the other colour.",
  },
  fianchetto: {
    term: "Fianchetto",
    definition: "Developing a bishop to g2, b2, g7 or b7, behind a knight's pawn moved one square, so it looks down the long diagonal.",
  },
  prophylaxis: {
    term: "Prophylaxis",
    definition: "A move that stops the opponent's plan before it starts.",
  },
  castling: {
    term: "Castling",
    definition: "The king moves two squares towards a rook, and the rook jumps over it. It is allowed only if neither has moved, nothing stands between them, and the king isn't in check or passing through it.",
  },
  enPassant: {
    term: "En passant",
    definition: "A pawn that advances two squares and lands beside an enemy pawn can be captured by it as if it had moved one square, on the very next move only.",
  },
  opposition: {
    term: "Opposition",
    definition: "Two kings facing each other with one square between them. The side that doesn't have to move has the opposition, and the other king must give way.",
    see: { href: "/learn/endgames", label: "Endgames" },
  },
  keySquares: {
    term: "Key squares",
    definition: "Squares which, once your king reaches one of them, guarantee that your pawn will queen.",
    see: { href: "/learn/endgames", label: "Endgames" },
  },
  squareOfPawn: {
    term: "Square of the pawn",
    definition: "A way to see at a glance whether a king can catch a passed pawn: if it can step into the square drawn from the pawn to the queening rank, it can.",
    see: { href: "/learn/endgames", label: "Endgames" },
  },
  lucena: {
    term: "Lucena position",
    definition: "The winning method in rook and pawn against rook: your rook builds a bridge to shield the king from checks.",
    see: { href: "/learn/endgames", label: "Endgames" },
  },
  philidor: {
    term: "Philidor position",
    definition: "The drawing method in rook and pawn against rook: keep your rook on the third rank until the pawn advances, then check from behind.",
    see: { href: "/learn/endgames", label: "Endgames" },
  },
  triangulation: {
    term: "Triangulation",
    definition: "Taking three king moves to reach a square you could reach in two, to hand the move to the opponent.",
  },
  fortress: {
    term: "Fortress",
    definition: "A set-up the stronger side can't break down, however much extra material it has.",
  },
  tablebase: {
    term: "Tablebase",
    definition: "A database with the exact result of every position with seven pieces or fewer. It doesn't calculate: it knows.",
  },
  openingPrinciples: {
    term: "Opening principles",
    definition: "Put a pawn in the centre, develop knights and bishops, castle, and don't move the same piece twice without a reason.",
  },
  repertoire: {
    term: "Repertoire",
    definition: "The openings you have chosen to play, with your prepared moves against each reply.",
    see: { href: "/learn/repertoire", label: "My repertoire" },
  },
  transposition: {
    term: "Transposition",
    definition: "Reaching a known position by a different order of moves.",
  },
  trap: {
    term: "Trap",
    definition: "A move that invites a natural-looking mistake and punishes it. A sound trap costs nothing if the opponent sees it; an unsound one leaves you worse.",
    see: { href: "/learn", label: "Traps to know" },
  },
  blunder: {
    term: "Blunder, mistake, inaccuracy",
    definition: "How the app grades a move by how much it reduces your winning chances: an inaccuracy a little, a mistake a lot, a blunder enough to change the result.",
  },
  moveKinds: {
    term: "Brilliant, great, best, miss",
    definition:
      "The kinds of move a review names. Brilliant: the engine's move, and a real sacrifice. Great: the move that punishes a mistake. Book: opening theory. Best: the engine's move. Excellent and good: close to it. Miss: your opponent went wrong and you let them off. Then inaccuracy, mistake and blunder.",
  },
  engine: {
    term: "Engine",
    definition: "A chess program that calculates the best move. Its score is given in pawns (+1.0 means White is a pawn better) or as winning chances.",
  },
  timeControl: {
    term: "Time control",
    definition: "How much time each player has. Bullet is under three minutes, blitz three to ten, rapid ten to an hour. An increment adds seconds after every move.",
  },
  check: {
    term: "Check",
    definition: "A move that attacks the king. It must be answered at once: move the king, block the check, or capture the checking piece.",
  },
  // PLAN-10: the words of the lessons added in November 2026, and the common terms that had no entry.
  castlingByHand: {
    term: "Castling by hand",
    definition: "Walking a king that may no longer castle to the square where castling would have put it, in three or four moves.",
    see: { href: "/learn/strategy/castling-by-hand", label: "Lesson" },
  },
  twoPiecesForRook: {
    term: "Two pieces for a rook",
    definition: "Giving a bishop and a knight for a rook and a pawn, most often on f7. The points are equal, and in the opening and middlegame the two pieces are worth more.",
    see: { href: "/learn/strategy/two-pieces-for-a-rook", label: "Lesson" },
  },
  hypermodern: {
    term: "Hypermodern play",
    definition: "Controlling the centre with pieces from a distance and letting the opponent's centre pawns become targets, in place of putting your own pawns there.",
    see: { href: "/learn/strategy/hypermodern-play", label: "Lesson" },
  },
  minorityAttack: {
    term: "Minority attack",
    definition: "Pushing two pawns against three on one wing, so that a trade leaves the opponent with a weak pawn.",
    see: { href: "/learn/strategy/carlsbad-structure", label: "Lesson" },
  },
  blockade: {
    term: "Blockade",
    definition: "A piece, best of all a knight, standing on the square in front of an enemy pawn so that it cannot advance.",
    see: { href: "/learn/strategy/the-blockade", label: "Lesson" },
  },
  overprotection: {
    term: "Overprotection",
    definition: "Guarding an important square or pawn more often than it is attacked, so that every guard is free to leave.",
    see: { href: "/learn/strategy/overprotection", label: "Lesson" },
  },
  hangingPawns: {
    term: "Hanging pawns",
    definition: "Two pawns side by side on the c-file and d-file with no pawn of their own on either side: strong when they can advance, weak when they are fixed.",
    see: { href: "/learn/strategy/hanging-pawns", label: "Lesson" },
  },
  pawnStorm: {
    term: "Pawn storm",
    definition: "Advancing the pawns in front of the enemy king to open lines against it, usually when the kings have castled on opposite sides.",
    see: { href: "/learn/strategy/pawn-storm", label: "Lesson" },
  },
  pawnBreak: {
    term: "Pawn break",
    definition: "A pawn move that offers a trade to open a file or a diagonal. In a closed position the plan is nearly always to prepare one.",
    see: { href: "/learn/strategy/pawn-breaks", label: "Lesson" },
  },
  tension: {
    term: "Tension",
    definition: "Pawns that can take each other and have not yet. The side that takes first usually gives the other something.",
    see: { href: "/learn/strategy/pawn-tension", label: "Lesson" },
  },
  counterplay: {
    term: "Counterplay",
    definition: "Threats of your own, made while you are under pressure, so that the opponent cannot attack in peace.",
    see: { href: "/learn/strategy/ways-to-defend", label: "Lesson" },
  },
  simplification: {
    term: "Simplification",
    definition: "Trading pieces to reduce the fight: right when you are ahead in material, or under attack.",
    see: { href: "/learn/strategy/trade-when-ahead", label: "Lesson" },
  },
  liquidation: {
    term: "Liquidation",
    definition: "Trading down into an ending that is known to be won or drawn.",
    see: { href: "/learn/endgames/trade-into-pawn-ending", label: "Lesson" },
  },
  halfOpenFile: {
    term: "Half-open file",
    definition: "A file with a pawn of only one colour on it. The side without the pawn can use the file for a rook.",
    see: { href: "/learn/strategy/open-files", label: "Lesson" },
  },
  octopus: {
    term: "Octopus",
    definition: "A knight on the sixth rank, deep in the opponent's position, guarded by a pawn and reaching in all directions.",
    see: { href: "/learn/strategy/octopus-knight", label: "Lesson" },
  },
  greekGift: {
    term: "Greek gift",
    definition: "The bishop sacrifice on h7 against a castled king, followed by a knight check on g5 and the queen to h5.",
    see: { href: "/learn/strategy/greek-gift", label: "Lesson" },
  },
  botvinnikSetup: {
    term: "Botvinnik set-up",
    definition: "Pawns on c4 and e4 with a bishop on g2 behind them: a firm grip on d5, at the price of the square d4.",
    see: { href: "/learn/strategy/botvinnik-setup", label: "Lesson" },
  },
  boleslavskyHole: {
    term: "Boleslavsky hole",
    definition: "The square d5 in Sicilians where Black has played …e5: no black pawn can guard it, and the game turns on who controls it.",
    see: { href: "/learn/strategy/boleslavsky-hole", label: "Lesson" },
  },
  boleslavskyWall: {
    term: "Boleslavsky Wall",
    definition: "Black pawns on c6 and d6 against white pawns on c4 and e4. The pawn on d6 looks weak and is easy to guard.",
    see: { href: "/learn/strategy/boleslavsky-wall", label: "Lesson" },
  },
  rauzerFormation: {
    term: "Rauzer formation",
    definition: "White pawns on c4 and e4 against black pawns on c6 and e5, with the d-file open. White has a hole on d4 that no pawn can cover.",
    see: { href: "/learn/strategy/rauzer-formation", label: "Lesson" },
  },
  swindle: {
    term: "Swindle",
    definition: "A trick that saves or wins a lost game because the opponent stops looking for danger.",
    see: { href: "/train/tactics/swindles", label: "Lesson" },
  },
  domination: {
    term: "Domination",
    definition: "A piece that is not attacked yet has no safe square to go to, so that one more move wins it.",
    see: { href: "/train/tactics/domination", label: "Lesson" },
  },
  rookLift: {
    term: "Rook lift",
    definition: "Bringing a rook up the board in front of its own pawns and across to the attack, by way of the third or fourth rank.",
    see: { href: "/train/tactics/rook-lift", label: "Lesson" },
  },
  quietMove: {
    term: "Quiet move",
    definition: "A move in the middle of an attack that is neither a check nor a capture, and sets up a threat that cannot be met.",
    see: { href: "/train/tactics/quietMove", label: "Lesson" },
  },
  matingNet: {
    term: "Mating net",
    definition: "A position in which every escape square of the king is covered, so that mate will follow even without a check now.",
    see: { href: "/train/tactics/quietMove", label: "Lesson" },
  },
  novotny: {
    term: "Novotny, Plachutta and Grimshaw",
    definition: "Three ideas from chess problems about two defenders whose lines cross. In the Novotny and the Plachutta a piece is sacrificed on the crossing square; in the Grimshaw one defender blocks the other by itself.",
    see: { href: "/train/tactics/novotny", label: "Lesson" },
  },
  kingHunt: {
    term: "King hunt",
    definition: "Driving a king out of its shelter and across the board with checks and threats until it is mated.",
    see: { href: "/learn/games/lasker-thomas", label: "A famous one" },
  },
  rainbowMate: {
    term: "Rainbow mate",
    definition: "A mate given by the two knights and two bishops alone. A curiosity.",
    see: { href: "/train/basics/rainbow", label: "Lesson" },
  },
  umbrella: {
    term: "Umbrella",
    definition: "An enemy pawn that shelters your king from a rook's checks, because the rook stands behind its own pawn.",
    see: { href: "/learn/endgames/umbrella", label: "Lesson" },
  },
  cochraneDefence: {
    term: "Cochrane's defence",
    definition: "The way to hold rook against rook and bishop: the rook pins the bishop to the attacking king from far away.",
    see: { href: "/learn/endgames/rook-bishop-vs-rook-cochrane", label: "Lesson" },
  },
  trebuchet: {
    term: "Trébuchet",
    definition: "Two kings guarding and attacking a pair of blocked pawns, where whoever has to move loses his pawn and the game.",
    see: { href: "/learn/endgames/trebuchet", label: "Lesson" },
  },
  minedSquares: {
    term: "Mined square",
    definition: "A square a king must not step on first, because the other king then takes the matching square and wins.",
    see: { href: "/learn/endgames/mined-squares", label: "Lesson" },
  },
  shouldering: {
    term: "Shouldering",
    definition: "Using your king to keep the other king away from where it wants to go.",
    see: { href: "/learn/endgames/shouldering", label: "Lesson" },
  },
  breakthrough: {
    term: "Breakthrough",
    definition: "Giving up one or two pawns so that another gets past the enemy pawns and queens.",
    see: { href: "/learn/endgames/breakthrough", label: "Lesson" },
  },
  wrongBishop: {
    term: "Wrong bishop",
    definition: "A bishop that cannot control the corner where its rook pawn queens. King, bishop and that pawn cannot win against a king in the corner.",
    see: { href: "/learn/endgames/wrong-rook-pawn", label: "Lesson" },
  },
  vancura: {
    term: "Vancura position",
    definition: "The drawing set-up against a rook pawn in a rook ending: the defending rook attacks the pawn from the side and checks along the rank.",
    see: { href: "/learn/endgames/vancura", label: "Lesson" },
  },
  retiStudy: {
    term: "Réti's study",
    definition: "A king that catches a pawn it seems too far from, by walking along a diagonal that serves two purposes at once.",
    see: { href: "/learn/endgames/reti-study", label: "Lesson" },
  },
  saavedra: {
    term: "Saavedra position",
    definition: "A study in which a pawn promotes to a rook, not a queen, to avoid stalemate and win.",
    see: { href: "/learn/endgames/saavedra", label: "Lesson" },
  },
  poisonedPawn: {
    term: "Poisoned pawn",
    definition: "A pawn, most often on b2 or b7, that can be taken and should not be: the piece that takes it is trapped or loses too much time.",
    see: { href: "/learn/poisoned-b2-pawn", label: "A trap" },
  },
  tabiya: {
    term: "Tabiya",
    definition: "The standard position of an opening line, reached by moves both players know, where the real game begins.",
  },
  novelty: {
    term: "Novelty",
    definition: "A new move in an opening position that has been played before.",
  },
  miniature: {
    term: "Miniature",
    definition: "A game won in about twenty-five moves or fewer.",
    see: { href: "/learn/games", label: "Famous games" },
  },
  kingside: {
    term: "Kingside and queenside",
    definition: "The half of the board where the kings start, files e to h, and the half where the queens start, files a to d.",
  },
  timeTrouble: {
    term: "Time trouble",
    definition: "Having very little time left for the moves that remain. The German word, Zeitnot, is also used.",
  },
} as const;

export type GlossaryKey = keyof typeof GLOSSARY;

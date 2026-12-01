/**
 * The sections of the Puzzles page, in the order and grouping Lichess uses for the same themes
 * (lichess.org/training/themes), so somebody who knows that page finds everything where they expect it.
 * Every theme of src/lib/training/themes.json is in exactly one section (sections.test.ts).
 */
export const PUZZLE_SECTIONS: { id: string; label: string; about: string; keys: string[] }[] = [
  {
    id: "mates",
    label: "Checkmates",
    about: "By length, and by the pattern the mate makes.",
    keys: [
      "mateIn1", "mateIn2", "mateIn3", "mateIn4", "mateIn5",
      "backRankMate", "smotheredMate", "anastasiaMate", "arabianMate", "bodenMate", "doubleBishopMate", "balestraMate", "dovetailMate", "swallowstailMate",
      "epauletteMate", "triangleMate", "killBoxMate", "hookMate", "cornerMate", "vukovicMate", "operaMate", "pillsburysMate", "morphysMate", "blindSwineMate",
    ],
  },
  {
    id: "motifs",
    label: "Motifs",
    about: "The tactics every game is made of.",
    keys: ["hangingPiece", "fork", "pin", "skewer", "discoveredAttack", "discoveredCheck", "doubleCheck", "trappedPiece", "capturingDefender", "sacrifice", "attackingF2F7", "exposedKing", "kingsideAttack", "queensideAttack", "advancedPawn"],
  },
  {
    id: "advanced",
    label: "Advanced",
    about: "Harder ideas: they move a defender, open a line, or wait.",
    keys: ["deflection", "attraction", "interference", "clearance", "xRayAttack", "collinearMove", "intermezzo", "quietMove", "defensiveMove", "zugzwang"],
  },
  {
    id: "special",
    label: "Special moves",
    about: "The moves with rules of their own.",
    keys: ["castling", "enPassant", "promotion", "underPromotion"],
  },
  {
    id: "phases",
    label: "Phases of the game",
    about: "Where in the game the puzzle comes from, and which pieces are left.",
    keys: ["opening", "middlegame", "endgame", "pawnEndgame", "rookEndgame", "bishopEndgame", "knightEndgame", "queenEndgame", "queenRookEndgame"],
  },
  {
    id: "goals",
    label: "Goals",
    about: "What you are playing for.",
    keys: ["equality", "advantage", "crushing", "mate"],
  },
  {
    id: "lengths",
    label: "Lengths",
    about: "How many moves the solution takes.",
    keys: ["oneMove", "short", "long", "veryLong"],
  },
  {
    id: "origin",
    label: "Where they come from",
    about: "Puzzles taken from the games of strong players.",
    keys: ["master", "masterVsMaster", "superGM"],
  },
];

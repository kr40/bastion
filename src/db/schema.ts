import { index, integer, primaryKey, real, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import type { ClockSummary } from "@/lib/games/clock";

/**
 * Phase 0b tables: the ones the next phases build on first. The rest of the
 * model in PLAN.md section 7 (lessons, repertoire, SRS cards, puzzles, coach,
 * profiles) is added by the phase that needs it, through new migrations.
 */

/** Key/value settings for the single local user (usernames, preferences). */
export const settings = sqliteTable("settings", {
  key: text("key").primaryKey(),
  value: text("value", { mode: "json" }).notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
});

/** The causes the debrief after a loss offers (PLAN-3 phase 30). */
export const DEBRIEF_CAUSES = ["threat", "rushed", "time", "tilt", "opening", "calculation", "other"] as const;
export type DebriefCause = (typeof DEBRIEF_CAUSES)[number];
export interface GameDebrief {
  /** "skipped" when you chose not to answer. */
  cause: DebriefCause | "skipped";
  note?: string;
  /** The ply of the mistake asked about. */
  ply: number;
  at: number;
}

/** Games imported from Lichess, Chess.com or pasted PGN. */
/** See games.followUp. */
export interface GameFollowUp {
  leftBook: { who: "you" | "them"; ply: number; played: string; expected?: string; fen: string } | null;
  /** Mistake cards made from this game. */
  mistakeCards: number;
  /** True when the opening move you got wrong was put back in today's review. */
  openingCardDue: boolean;
}

export const games = sqliteTable(
  "games",
  {
    id: text("id").primaryKey(),
    source: text("source", { enum: ["lichess", "chesscom", "pgn", "practice"] }).notNull(),
    /** The site's own game id, for de-duplication. Null for pasted PGN. */
    sourceId: text("source_id"),
    white: text("white").notNull(),
    black: text("black").notNull(),
    whiteRating: integer("white_rating"),
    blackRating: integer("black_rating"),
    /** "1-0", "0-1", "1/2-1/2" or "*". */
    result: text("result").notNull(),
    playerColor: text("player_color", { enum: ["white", "black"] }),
    timeControl: text("time_control"),
    openingName: text("opening_name"),
    eco: text("eco"),
    pgn: text("pgn").notNull(),
    playedAt: integer("played_at", { mode: "timestamp_ms" }),
    importedAt: integer("imported_at", { mode: "timestamp_ms" }).notNull(),

    // Phase 1: analysis
    /** Link to the game on its site. */
    sourceUrl: text("source_url"),
    /** Start position (FEN) and the main line as UCI moves. */
    startFen: text("start_fen").notNull().default("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"),
    moves: text("moves", { mode: "json" }).$type<string[]>().notNull().default([]),
    /** How many opening plies the site recognised as book (Lichess reports this). */
    bookPlies: integer("book_plies"),
    /** How the game ended, in words: "Checkmate", "Resignation", "Time ran out". */
    termination: text("termination"),
    /** "skipped": imported for its moves and statistics, not analysed unless asked (bullet games from a whole-history import, PLAN-4 phase 32). */
    analysisStatus: text("analysis_status", { enum: ["pending", "running", "done", "error", "skipped"] })
      .notNull()
      .default("pending"),
    analysisError: text("analysis_error"),
    /** Engine output for every position (plies + 1 entries). See src/lib/analysis/types.ts. */
    analysis: text("analysis", { mode: "json" }),
    analysisEngine: text("analysis_engine"),
    analysedAt: integer("analysed_at", { mode: "timestamp_ms" }),

    // PLAN-3 phase 20: games that feed themselves
    /** When you first opened the review; unseen games wait in the inbox on Today. */
    viewedAt: integer("viewed_at", { mode: "timestamp_ms" }),
    /** When the finished analysis was turned into training (cards, an opening check). */
    followedUpAt: integer("followed_up_at", { mode: "timestamp_ms" }),
    /** What the follow-up found: where the game left your repertoire, and how many cards it made. */
    followUp: text("follow_up", { mode: "json" }).$type<GameFollowUp | null>(),

    // PLAN-4 phase 32: the whole history
    /** Accuracy and pieces lost for each side, stored when the game is analysed so lists don't rebuild every review. */
    summary: text("summary", { mode: "json" }).$type<{ white: number; black: number; piecesLost: { white: number; black: number } } | null>(),

    /** What the game's clock says about you (time per move, where the mistakes were), stored so Your habits reads a whole history at once. */
    clock: text("clock", { mode: "json" }).$type<ClockSummary | null>(),

    // PLAN-3 phase 30: habits
    /** Why the worst mistake of a lost game happened, in your words (asked once). */
    debrief: text("debrief", { mode: "json" }).$type<GameDebrief | null>(),
  },
  (t) => [
    uniqueIndex("games_source_unique").on(t.source, t.sourceId),
    index("games_played_at").on(t.playedAt),
    index("games_analysis_status").on(t.analysisStatus),
    index("games_status_played").on(t.analysisStatus, t.playedAt),
    index("games_viewed_played").on(t.viewedAt, t.playedAt),
    index("games_followup_done").on(t.analysisStatus, t.followedUpAt, t.analysedAt),
  ],
);

/**
 * Engine analysis cache, keyed by position (FEN without move counters) so a
 * position is never analysed twice and transpositions share results.
 */
export const positionEvals = sqliteTable("position_evals", {
  positionKey: text("position_key").primaryKey(),
  depth: integer("depth").notNull(),
  multiPv: integer("multi_pv").notNull(),
  /** ScoredLine[] in White's view. */
  lines: text("lines", { mode: "json" }).notNull(),
  engine: text("engine").notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
});

/**
 * Common mistakes at your level in your repertoire (PLAN-3 phase 22): a reply
 * people at your level often play from one of your repertoire positions, which
 * the engine says loses a pawn or more, with the line that punishes it.
 */
export const commonMistakes = sqliteTable(
  "common_mistakes",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    /** Your repertoire's side. */
    side: text("side", { enum: ["white", "black"] }).notNull(),
    /** The position where your opponent is to move. */
    positionKey: text("position_key").notNull(),
    fen: text("fen").notNull(),
    /** Moves from the start to this position, UCI, when known. */
    path: text("path", { mode: "json" }).$type<string[] | null>(),
    replyUci: text("reply_uci").notNull(),
    replySan: text("reply_san").notNull(),
    /** How often it's played there, 0-1, and out of how many games. */
    share: real("share").notNull(),
    games: integer("games").notNull(),
    /** Where the numbers come from: "mine" (your opponents), "club" (your databases), "lichess". */
    source: text("source").notNull(),
    /** How much worse it is than the best reply, in pawns, from the engine. */
    loss: real("loss").notNull(),
    /** Your best answer and the engine's line after it, UCI. */
    refutation: text("refutation", { mode: "json" }).$type<string[]>().notNull(),
    depth: integer("depth").notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (t) => [uniqueIndex("common_mistakes_reply").on(t.side, t.positionKey, t.replyUci)],
);

/** Games from the reference databases you've put aside to study (PLAN-3 phase 26). */
export const studyGames = sqliteTable(
  "study_games",
  {
    dbId: integer("db_id").notNull(),
    gameId: integer("game_id").notNull(),
    /** "Carlsen vs Smith, 2019", kept so the list reads without asking the engine. */
    title: text("title").notNull(),
    addedAt: integer("added_at", { mode: "timestamp_ms" }).notNull(),
  },
  (t) => [uniqueIndex("study_games_ref").on(t.dbId, t.gameId)],
);

/** Guess the move (PLAN-3 phase 26): one game played through, saved after every move so it can be resumed. */
export const guessGames = sqliteTable("guess_games", {
  /** "<db>-<game id>" */
  ref: text("ref").primaryKey(),
  title: text("title").notNull(),
  side: text("side", { enum: ["white", "black"] }).notNull(),
  /** Half-moves of the game played so far. */
  ply: integer("ply").notNull(),
  points: real("points").notNull(),
  /** Moves you've been asked so far. */
  asked: integer("asked").notNull(),
  /** Per move asked: the ply, what you played, the master's move, and the credit given (1, 0.5 or 0). */
  log: text("log", { mode: "json" }).$type<{ ply: number; yours: string; master: string; credit: number; loss: number | null }[]>().notNull(),
  finished: integer("finished", { mode: "boolean" }).notNull().default(false),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
});

/**
 * Sparring positions (PLAN-3 phase 28): positions you play out against the
 * engine with a goal, and how it went each time. Keyed by where they came
 * from ("game:<id>:<ply>", "lesson:<id>", "manual:<n>").
 */
export const sparringPositions = sqliteTable(
  "sparring_positions",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    source: text("source").notNull(),
    fen: text("fen").notNull(),
    side: text("side", { enum: ["white", "black"] }).notNull(),
    /** win: win it; draw: hold it; good: come out of it with a good game. */
    goal: text("goal", { enum: ["win", "draw", "good"] }).notNull(),
    title: text("title").notNull(),
    /** In the library (saved by you), or only played from Win it, Save it or a lesson. */
    saved: integer("saved", { mode: "boolean" }).notNull().default(false),
    plays: integer("plays").notNull().default(0),
    successes: integer("successes").notNull().default(0),
    lastResult: text("last_result"),
    lastPlayedAt: integer("last_played_at", { mode: "timestamp_ms" }),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (t) => [uniqueIndex("sparring_source").on(t.source)],
);

/** Lesson chapters you've finished (phase 2). */
export const lessonProgress = sqliteTable(
  "lesson_progress",
  {
    slug: text("slug").notNull(),
    chapter: text("chapter").notNull(),
    /** Wrong tries on the last completion. */
    mistakes: integer("mistakes").notNull().default(0),
    completedAt: integer("completed_at", { mode: "timestamp_ms" }).notNull(),
    timesCompleted: integer("times_completed").notNull().default(1),
  },
  (t) => [uniqueIndex("lesson_progress_unique").on(t.slug, t.chapter)],
);

/**
 * Your repertoire: the move you've chosen in each position where it's your
 * turn, separately for when you're White and when you're Black. Keyed by
 * position, so transpositions share an answer.
 */
export const repertoire = sqliteTable(
  "repertoire",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    side: text("side", { enum: ["white", "black"] }).notNull(),
    positionKey: text("position_key").notNull(),
    fen: text("fen").notNull(),
    uci: text("uci").notNull(),
    san: text("san").notNull(),
    /** Where it came from: a lesson (slug/chapter) or added by hand. */
    source: text("source").notNull(),
    /** Which repertoire: "main" (trained and checked against your games), or the name of an experimental one. */
    set: text("set").notNull().default("main"),
    /** Your note for this position: the idea, the plan, what to watch for. */
    note: text("note"),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (t) => [uniqueIndex("repertoire_set_position").on(t.side, t.set, t.positionKey)],
);

/** Lichess opening-explorer responses, cached because the service can be slow or down (PLAN.md 5.1). */
export const explorerCache = sqliteTable("explorer_cache", {
  key: text("key").primaryKey(),
  data: text("data", { mode: "json" }).notNull(),
  fetchedAt: integer("fetched_at", { mode: "timestamp_ms" }).notNull(),
});

/**
 * Spaced-repetition cards (PLAN.md 6.3). One card is a position and the move
 * you should play there: from your repertoire, a finished lesson, or a mistake
 * in one of your games. FSRS state is stored as JSON; `due` is copied out so
 * the day's reviews can be queried.
 */
/** What a card from a game remembers about it. */
export interface CardNote {
  /** The move you played in the game. */
  played: string;
  title: string;
  gameTitle: string;
  /** Punish cards: your opponent's move that left the chance, and whether you took it in the game. */
  their?: string;
  found?: boolean;
  /** Concept cards: the answers to choose from (the right one's key is the card's uci), and why. */
  choices?: { key: string; label: string }[];
  explain?: string;
}

export const srsCards = sqliteTable(
  "srs_cards",
  {
    id: text("id").primaryKey(),
    deck: text("deck", { enum: ["opening", "mistake", "punish", "puzzle", "concept"] }).notNull(),
    side: text("side", { enum: ["white", "black"] }).notNull(),
    positionKey: text("position_key").notNull(),
    fen: text("fen").notNull(),
    uci: text("uci").notNull(),
    san: text("san").notNull(),
    /** Moves from the start to this position, when known, so a drill can show the line. */
    path: text("path", { mode: "json" }).$type<string[] | null>(),
    /** "repertoire", "lesson:slug/chapter" or "game:<id>:<ply>". */
    source: text("source").notNull(),
    /** For mistakes: what you played in the game, and a short note. */
    note: text("note", { mode: "json" }).$type<CardNote | null>(),
    state: text("state", { mode: "json" }).$type<Record<string, unknown>>().notNull(),
    due: integer("due", { mode: "timestamp_ms" }).notNull(),
    /** First time it was reviewed; null while it's still new. Used for the daily new-card limit. */
    introducedAt: integer("introduced_at", { mode: "timestamp_ms" }),
    suspended: integer("suspended", { mode: "boolean" }).notNull().default(false),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (t) => [
    uniqueIndex("srs_cards_position").on(t.deck, t.side, t.positionKey),
    index("srs_cards_due").on(t.due),
    index("srs_cards_deck_due").on(t.deck, t.suspended, t.due),
    index("srs_cards_deck_source").on(t.deck, t.source),
  ],
);

export const reviewLog = sqliteTable(
  "review_log",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    cardId: text("card_id").notNull(),
    /** 1 Again, 2 Hard, 3 Good, 4 Easy. */
    rating: integer("rating").notNull(),
    reviewedAt: integer("reviewed_at", { mode: "timestamp_ms" }).notNull(),
    /** How long the answer took. */
    tookMs: integer("took_ms"),
    log: text("log", { mode: "json" }),
  },
  (t) => [index("review_log_card").on(t.cardId), index("review_log_at").on(t.reviewedAt)],
);

/** The Lichess puzzle database (CC0), all of it, imported by scripts/import-puzzles.mjs. */
export const puzzles = sqliteTable(
  "puzzles",
  {
    id: text("id").primaryKey(),
    /** The position before the opponent's move; the first move in `moves` is theirs. */
    fen: text("fen").notNull(),
    /** UCI moves, space-separated. */
    moves: text("moves").notNull(),
    rating: integer("rating").notNull(),
    /** How sure Lichess is of the rating (Glicko deviation); a new puzzle's is large. */
    rd: integer("rd").notNull().default(75),
    popularity: integer("popularity").notNull(),
    plays: integer("plays").notNull(),
    /** Space-separated Lichess theme keys, padded with spaces at both ends. */
    themes: text("themes").notNull(),
    openingTags: text("opening_tags"),
  },
  // Rating then id: a random puzzle at a rating is one index step (ids are random letters).
  (t) => [index("puzzles_rating_id").on(t.rating, t.id)],
);

/**
 * What the puzzles can be picked by: every Lichess theme ("fork"), every opening family
 * ("o:Italian_Game"), and "*" for the whole collection, each with how many puzzles it has.
 * `lesson` holds the ids of the examples a lesson on that theme shows. Filled by the import.
 */
export const puzzleKeys = sqliteTable("puzzle_keys", {
  id: integer("id").primaryKey(),
  key: text("key").notNull().unique(),
  puzzles: integer("puzzles").notNull().default(0),
  lesson: text("lesson", { mode: "json" }).$type<string[]>(),
});

/**
 * Every puzzle under every key it belongs to, in rating order. With six million puzzles a
 * search through the theme text would take seconds; this finds one in a single step.
 * (The table is WITHOUT ROWID: see the migration.)
 */
export const puzzleIndex = sqliteTable(
  "puzzle_index",
  {
    key: integer("key").notNull(),
    rating: integer("rating").notNull(),
    puzzleId: text("puzzle_id").notNull(),
  },
  (t) => [primaryKey({ columns: [t.key, t.rating, t.puzzleId] })],
);

export const puzzleAttempts = sqliteTable(
  "puzzle_attempts",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    puzzleId: text("puzzle_id").notNull(),
    solved: integer("solved", { mode: "boolean" }).notNull(),
    usedHint: integer("used_hint", { mode: "boolean" }).notNull().default(false),
    ratingBefore: integer("rating_before").notNull(),
    ratingAfter: integer("rating_after").notNull(),
    tookMs: integer("took_ms"),
    at: integer("at", { mode: "timestamp_ms" }).notNull(),
    /** A puzzle back from the review deck (PLAN-3 phase 23); unrated. */
    review: integer("review", { mode: "boolean" }).notNull().default(false),
  },
  (t) => [index("puzzle_attempts_puzzle").on(t.puzzleId), index("puzzle_attempts_at").on(t.at)],
);

/** Glicko-2 ratings: "overall" and one per puzzle theme ("theme:fork"). */
export const skillRatings = sqliteTable("skill_ratings", {
  key: text("key").primaryKey(),
  rating: integer("rating").notNull(),
  /** Rating deviation and volatility, Glicko-2. */
  rd: integer("rd").notNull(),
  volatility: text("volatility").notNull(),
  games: integer("games").notNull().default(0),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
});

/** Coach explanations, cached by position + move + level so each is generated once (PLAN.md 6.5). */
export const explanations = sqliteTable("explanations", {
  key: text("key").primaryKey(),
  data: text("data", { mode: "json" }).notNull(),
  model: text("model").notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
});

/**
 * Coach conversations. `history` is the exact message list sent to the API,
 * append-only (the model's thinking blocks must be passed back unchanged);
 * coach_messages holds what the chat shows.
 */
export const coachThreads = sqliteTable("coach_threads", {
  id: text("id").primaryKey(),
  title: text("title").notNull(),
  history: text("history", { mode: "json" }).$type<unknown[]>().notNull(),
  /** Which provider's message format `history` is in; a thread can't move between providers. */
  provider: text("provider", { enum: ["claude", "gemini"] }).notNull().default("claude"),
  /** Moves the tools verified and positions the coach looked at, for the legality check on later answers. */
  known: text("known", { mode: "json" }).$type<{ sans: string[]; positions: string[] }>().notNull().default({ sans: [], positions: [] }),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
});

export const coachMessages = sqliteTable(
  "coach_messages",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    threadId: text("thread_id").notNull(),
    role: text("role", { enum: ["user", "assistant"] }).notNull(),
    text: text("text").notNull(),
    /** Boards and training proposals shown with an answer, and the screen a question was asked from. */
    extras: text("extras", { mode: "json" }).$type<Record<string, unknown> | null>(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (t) => [index("coach_messages_thread").on(t.threadId)],
);

/*
 * Reference databases (other people's games, millions of them) live in the
 * Rust engine's own files under data/refdb, not here. What stays here is
 * yours: searches you saved and the clipboard of games collected from them.
 */

/** A header search kept under a name, to run again from the Databases screen. */
export const savedSearches = sqliteTable("saved_searches", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  /** The search form as sent to the engine. */
  query: text("query", { mode: "json" }).$type<Record<string, unknown>>().notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
});

/** Games collected from any number of searches, to look through or export together. */
export const clipboardGames = sqliteTable(
  "clipboard_games",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    dbId: integer("db_id").notNull(),
    gameId: integer("game_id").notNull(),
    addedAt: integer("added_at", { mode: "timestamp_ms" }).notNull(),
  },
  (t) => [uniqueIndex("clipboard_game").on(t.dbId, t.gameId)],
);

/**
 * What the app knows about a player beyond their games: the FIDE record they
 * were matched to, and a photo and short biography fetched on request (from
 * Wikidata and Wikimedia Commons, with the credit kept) or added by you.
 * Keyed by the player's name in lower case.
 */
export const playerProfiles = sqliteTable("player_profiles", {
  key: text("key").primaryKey(),
  name: text("name").notNull(),
  fideId: integer("fide_id"),
  /** How the FIDE record was found: from the game headers, an exact name match, a likely match, or chosen by you. */
  fideMatch: text("fide_match", { enum: ["header", "exact", "likely", "manual"] }),
  federation: text("federation"),
  birthYear: integer("birth_year"),
  title: text("title"),
  ratingStandard: integer("rating_standard"),
  ratingRapid: integer("rating_rapid"),
  ratingBlitz: integer("rating_blitz"),
  wikidata: text("wikidata"),
  /** File name under data/photos. */
  photo: text("photo"),
  photoCredit: text("photo_credit"),
  photoLicense: text("photo_license"),
  photoSource: text("photo_source"),
  bio: text("bio"),
  bioSource: text("bio_source"),
  lookedUpAt: integer("looked_up_at", { mode: "timestamp_ms" }),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
});

/** Another spelling of a player's name ("Carlsen, M." for "Carlsen, Magnus"), merged into one page. */
export const playerAliases = sqliteTable("player_aliases", {
  aliasKey: text("alias_key").primaryKey(),
  alias: text("alias").notNull(),
  playerKey: text("player_key").notNull(),
});

/**
 * Your analysis of a game, saved as you work: variations, comments, marks,
 * arrows and squares. Keyed by the game it belongs to: "g:<your game id>" or
 * "ref:<database>-<game>" for a reference game.
 */
export const analyses = sqliteTable("analyses", {
  key: text("key").primaryKey(),
  tree: text("tree", { mode: "json" }).$type<Record<string, unknown>>().notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
});

/** Databases you make yourself ("My analysis", "Sicilian model games"). */
export const userDatabases = sqliteTable("user_databases", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
});

/** A game in one of your databases, stored as its full tree with annotations; the header columns are for listing. */
export const userGames = sqliteTable(
  "user_games",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    dbId: integer("db_id").notNull(),
    white: text("white").notNull(),
    black: text("black").notNull(),
    event: text("event"),
    date: text("date"),
    result: text("result").notNull(),
    whiteElo: integer("white_elo"),
    blackElo: integer("black_elo"),
    eco: text("eco"),
    plies: integer("plies").notNull(),
    annotated: integer("annotated", { mode: "boolean" }).notNull().default(false),
    tree: text("tree", { mode: "json" }).$type<Record<string, unknown>>().notNull(),
    /** Where it came from: "ref:3-1245", "g:<id>", or null for a game you entered. */
    source: text("source"),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
  },
  (t) => [index("user_games_db").on(t.dbId)],
);

/**
 * Your progress through a course you own (PLAN-4 phase 35, My courses): one
 * row per exercise or lesson step you've attempted. The course itself (the
 * positions read from your book) lives in data/courses, not in the database.
 */
export const courseProgress = sqliteTable(
  "course_progress",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    course: text("course").notNull(),
    /** The exercise number in the book, or a lesson's step key. */
    item: text("item").notNull(),
    /** Times you've finished it. */
    solves: integer("solves").notNull().default(0),
    /** Wrong moves before your first solve; 0 means you got it first try. */
    firstMistakes: integer("first_mistakes").notNull().default(0),
    /** Whether the answer was shown before your first solve. */
    shown: integer("shown", { mode: "boolean" }).notNull().default(false),
    /** Wrong moves the last time you did it. */
    lastMistakes: integer("last_mistakes").notNull().default(0),
    firstAt: integer("first_at", { mode: "timestamp_ms" }).notNull(),
    lastAt: integer("last_at", { mode: "timestamp_ms" }).notNull(),
  },
  (t) => [uniqueIndex("course_progress_item").on(t.course, t.item)],
);

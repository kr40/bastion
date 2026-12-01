/**
 * The ways to solve puzzles, in the one order they are shown everywhere: as a row of tabs on every
 * solving screen, and as buttons on the lists of themes and openings.
 */
export const PUZZLE_MODES = [
  { id: "mix", label: "Mix", long: "The mix: your weak themes", href: "/train/puzzles?mode=mix", about: "Your weak themes more often, and the puzzles you missed come back. Rated." },
  { id: "endless", label: "Endless", long: "Endless: any puzzle", href: "/train/puzzles", about: "Any puzzle of the whole collection, close to your rating, one after another. Rated." },
  { id: "daily", label: "Daily", long: "Daily puzzle", href: "/train/puzzles/daily", about: "Chess.com's puzzle of the day. Not rated." },
  { id: "streak", label: "Streak", long: "Streak", href: "/train/puzzles?mode=streak", about: "Each puzzle a little harder; one miss ends the run. Not rated." },
  { id: "timed3", label: "3 min", long: "3 minutes", href: "/train/puzzles?mode=timed&min=3", about: "As many easy puzzles as you can in three minutes. Not rated." },
  { id: "timed5", label: "5 min", long: "5 minutes", href: "/train/puzzles?mode=timed&min=5", about: "As many easy puzzles as you can in five minutes. Not rated." },
] as const;

export type PuzzleMode = (typeof PUZZLE_MODES)[number]["id"];

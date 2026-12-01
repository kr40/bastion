import { BookOpen, Crosshair, GraduationCap, House, Library, type LucideIcon, Radio, Swords } from "lucide-react";

/**
 * The map of the app (PLAN-3 phase 19): every screen, grouped by what you're
 * doing. The side menu, the phone tabs, the command palette and the "G then a
 * letter" jumps are all built from this one list, so a screen added here
 * shows up everywhere at once.
 */

export interface MenuItem {
  href: string;
  label: string;
  /** Second key of a "G then key" jump. */
  key?: string;
  /** Extra words the command palette matches. */
  keywords?: string;
  /** Left out of the short menu: shown with "All tools" (and always found by search and by its shortcut). */
  more?: true;
  /**
   * The other parts of this page (PLAN-6 part A): screens that used to have a menu entry of their own and
   * are now tabs under this one's title. The entry itself is the first tab, named by `tab`.
   */
  tabs?: MenuItem[];
  /** What this entry's own tab is called, when it has tabs ("Mistakes" on Insights). */
  tab?: string;
}

export interface MenuGroup {
  id: "learn" | "games" | "repertoire" | "play" | "watch" | "reference";
  label: string;
  Icon: LucideIcon;
  items: MenuItem[];
}

export const TODAY: MenuItem & { Icon: LucideIcon } = { href: "/", label: "Today", key: "h", keywords: "home dashboard start queue plan", Icon: House };

export const MENU: MenuGroup[] = [
  {
    id: "learn",
    label: "Learn",
    Icon: GraduationCap,
    items: [
      { href: "/path", label: "Road to 2000", keywords: "roadmap road to 2000 milestones rating level path checklist skill tests 1000 1200 1500 1800 plan" },
      {
        href: "/learn/everything",
        label: "Lessons",
        keywords: "lessons syllabus all lessons every lesson everything to learn by level beginner intermediate advanced master what is left not yet coverage map curriculum",
        // The lists of lessons (PLAN-7, the sidebar review): five pages of one kind, with the same top
        // and the same rows, so they are tabs of one entry and nothing moves when you change between them.
        tab: "All",
        tabs: [
          { href: "/learn", label: "Openings", key: "o", keywords: "opening library lessons learn" },
          { href: "/train/basics", label: "Checkmates and tactics", key: "b", keywords: "mates tactics and endgames basics checkmate patterns named mates tactic lessons fork pin skewer endgame piece safety" },
          { href: "/learn/strategy", label: "Middlegame and strategy", key: "w", keywords: "strategy middlegame plans lessons blunder check trades development king safety" },
          { href: "/learn/endgames", label: "Endgames", key: "y", keywords: "endgames lucena philidor opposition king pawn rook endings course" },
        ],
      },
      { href: "/learn/games", label: "Famous games", keywords: "famous games games you must know classics immortal evergreen opera game of the century morphy fischer kasparov history explained move by move", more: true },
      { href: "/learn/my-courses", label: "My courses", keywords: "my courses owned bought books workbook 1001 exercises masterclass kasparov polgar pdf" },
    ],
  },
  {
    id: "games",
    label: "My games",
    Icon: Swords,
    items: [
      { href: "/games", label: "Games", key: "g", keywords: "my games import lichess chess.com pgn review" },
      {
        href: "/games/insights",
        label: "Insights",
        key: "i",
        keywords: "statistics mistakes style",
        tab: "Overall",
        tabs: [
          { href: "/games/insights/results", label: "Results", keywords: "results wins losses draws by color colour time control opponent rating length weekday hour streak best wins" },
          { href: "/games/insights/mistakes", label: "Mistakes", keywords: "mistakes blunders by kind by phase by color colour punished counted move number clock" },
          { href: "/games/insights/style", label: "Style", keywords: "style how you play castling queen trades sacrifices open closed openings for you" },
          { href: "/games/habits", label: "Habits", keywords: "your habits stop rule tilt losses in a row clock time debrief why i lose" },
          { href: "/progress", label: "Progress", keywords: "progress milestone skills passed ratings cards known lessons done" },
        ],
      },
      {
        href: "/games/openings",
        label: "My openings",
        keywords: "openings i play and face history score lessons coverage",
        tab: "Played and faced",
        tabs: [
          { href: "/learn/prep/leaks", label: "Leaks", key: "k", keywords: "opening leaks fix my leaks where i lose ground opening mistakes" },
          { href: "/learn/prep/facing", label: "What I face", key: "f", keywords: "openings i face opponents play against me" },
        ],
      },
      {
        href: "/train/mistakes",
        label: "My mistakes",
        key: "m",
        keywords: "mistake cards drill from my games",
        tab: "Mine",
        tabs: [{ href: "/train/punish", label: "Theirs", key: "j", keywords: "punish their mistakes opponent mistakes chances missed wins" }],
      },
    ],
  },
  {
    id: "play",
    label: "Train and play",
    Icon: Crosshair,
    items: [
      {
        href: "/train/puzzles",
        label: "Puzzles",
        key: "z",
        keywords: "puzzles tactics lichess mix streak timed endless unlimited random daily puzzle of the day chess.com",
        // Opens Endless: any puzzle, one after another. Every solving screen has the same row for the
        // other ways to solve (PuzzleModes).
      },
      {
        href: "/train/puzzles/themes",
        label: "Puzzle themes",
        keywords: "puzzle themes mate in fork pin skewer motifs phases goals lengths masters lessons list",
        more: true,
        // The two lists: every theme with its lesson, and the openings the puzzles came out of. Pages
        // of the same kind, so the tabs stay where they are when you change between them.
        tab: "Themes",
        tabs: [{ href: "/train/puzzles/openings", label: "Openings", keywords: "puzzles by opening from an opening variation italian sicilian" }],
      },
      // Playing a master's moves in your own openings is an exercise, so it is here and not under Reference.
      { href: "/games/masters", label: "Guess the move", key: "t", keywords: "guess the move master games play through a master game study list grandmaster against club player your openings", more: true },
      {
        href: "/train/drills",
        label: "Drills",
        keywords: "drills habit",
        tab: "All five",
        tabs: [
          { href: "/train/blunder-check", label: "Blunder check", keywords: "checks captures threats blunder check hanging pieces safety habit" },
          { href: "/train/calculation", label: "Calculation", keywords: "follow the line visualise visualize in your head calculate" },
          { href: "/train/spot-the-mistake", label: "Spot the mistake", keywords: "find the mistake sequence five moves which move was wrong blunder" },
          { href: "/train/two-moves", label: "Which move is better", keywords: "choose between two moves candidate compare better move" },
          { href: "/train/vision", label: "Board vision", keywords: "coordinates squares names board vision" },
        ],
      },
      { href: "/train/practice", label: "Practice game", key: "x", keywords: "play bot engine opponent" },
      { href: "/train/sparring", label: "Play it out", keywords: "sparring positions win it save it convert defend", more: true },
    ],
  },
  {
    id: "watch",
    label: "Watch",
    Icon: Radio,
    items: [
      {
        href: "/watch",
        label: "Live games",
        keywords: "watch live events tournaments broadcast world championship games boards",
        tab: "Live games",
        tabs: [
          { href: "/watch/videos", label: "Videos and chess TV", keywords: "chess tv twitch streams streamers live video youtube videos channels follow series playlists speedrun building habits naroditsky gotham chessbrah" },
          { href: "/watch/news", label: "News", keywords: "news headlines articles chess.com chessbase fide" },
        ],
      },
    ],
  },
  {
    id: "repertoire",
    label: "Repertoire",
    Icon: BookOpen,
    items: [
      { href: "/learn/repertoire", label: "My repertoire", key: "e", keywords: "repertoire lines coverage gaps book import pgn", more: true },
      {
        href: "/train/openings",
        label: "Opening review",
        key: "r",
        keywords: "repertoire cards spaced repetition due",
        more: true,
        tab: "Review",
        tabs: [
          { href: "/train/openings/line", label: "One line", keywords: "drill one line a line repertoire" },
          { href: "/train/openings/timed", label: "Timed", keywords: "timed round clock speed repertoire" },
        ],
      },
      { href: "/learn/prep/board", label: "Prep board", key: "p", keywords: "prepare opening explorer answers", more: true },
      { href: "/learn/prep/opponent", label: "Opponent prep", key: "n", keywords: "scout an opponent username prepare player", more: true },
      { href: "/glance", label: "Second screen", keywords: "glance second screen phone large", more: true },
    ],
  },
  {
    id: "reference",
    label: "Reference",
    Icon: Library,
    items: [
      { href: "/analysis", label: "Analysis board", key: "a", keywords: "engine position fen pgn analyze analyse", more: true },
      {
        href: "/games/databases",
        label: "Databases",
        key: "d",
        keywords: "reference gigabase search games position material",
        more: true,
        tab: "Search",
        tabs: [
          { href: "/games/databases/mine", label: "Mine", keywords: "my databases my own databases collections saved games reviewed games watched broadcast" },
          { href: "/games/databases/eco", label: "Opening codes", keywords: "eco codes browser openings counts" },
          { href: "/games/databases/report", label: "Opening report", keywords: "opening statistics report position" },
          { href: "/games/databases/names", label: "Names", keywords: "name tools merge spellings player names duplicates" },
        ],
      },
      {
        href: "/games/players",
        label: "Players",
        key: "l",
        keywords: "player explorer fide ratings photo profile",
        more: true,
        tab: "Find",
        tabs: [
          { href: "/games/players/compare", label: "Compare", keywords: "compare players head to head" },
          { href: "/games/players/me", label: "Me", keywords: "my player page me my record openings rating history" },
        ],
      },
      { href: "/games/events", label: "Events", key: "v", keywords: "tournament cross-table crosstable standings event", more: true },
    ],
  },
];

/**
 * Screens that left the menu because another screen already holds them (PLAN-6 part A): the list of
 * recommended courses is inside each milestone of the road, and the key positions open from the
 * endgame course. Search and their shortcuts still reach them.
 */
export const REACHED_FROM: (MenuItem & { area: string })[] = [
  { href: "/learn/courses", label: "Recommended courses", area: "Road to 2000", keywords: "courses and books recommended outside youtube free video series written masterclass kasparov reading list" },
  { href: "/train/concepts", label: "Key positions", key: "q", area: "Endgames", keywords: "concept cards win or draw key positions remember" },
  { href: "/train/puzzles/daily", label: "Daily puzzle", area: "Puzzles", keywords: "daily puzzle chess.com puzzle of the day today" },
];

/** Below the groups, always visible. */
export const FOOTER_ITEMS: MenuItem[] = [
  { href: "/coach", label: "Coach", key: "c", keywords: "ask ai chat" },
  { href: "/settings", label: "Settings", key: "s", keywords: "engine books board theme pieces sound notation backup" },
  { href: "/help", label: "Help", key: "u", keywords: "help guide how manual" },
];

/** Every screen worth jumping to, for the command palette and the shortcut sheet. */
export const DESTINATIONS: (MenuItem & { area: string })[] = [
  { ...TODAY, area: "Today" },
  ...MENU.flatMap((g) => g.items.flatMap((i) => [{ ...i, area: g.label }, ...(i.tabs ?? []).map((t) => ({ ...t, area: i.label }))])),
  ...REACHED_FROM,
  ...FOOTER_ITEMS.map((i) => ({ ...i, area: i.label })),
  { href: "/help/glossary", label: "Glossary", area: "Help", keywords: "glossary terms words definitions what does it mean fork pin zugzwang outpost" },
  // "/design" is the app's own reference of colours and type, for whoever works on it: it opens by its
  // address and is not offered in search.
];

/**
 * The screens of a group that the menu shows: all of them, or the short list. The page you are on is
 * always there, so the menu never hides where you are.
 */
export function shownItems(g: MenuGroup, all: boolean, current: string | null): MenuItem[] {
  return all ? g.items : g.items.filter((i) => !i.more || i.href === current);
}

export function isActive(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}

/**
 * The one menu item for a page: the entry whose address, or whose tab's address, holds it most closely.
 * So /games/databases/eco is "Databases" (it is a tab of it), and /games/abc123 is "Games".
 */
export function activeHref(pathname: string): string | null {
  // /games/guess is the board screen for "Guess the move" (/games/masters), under Train and play.
  if (isActive(pathname, "/games/guess")) return "/games/masters";
  const all = [TODAY, ...MENU.flatMap((g) => g.items), ...FOOTER_ITEMS];
  let best: { href: string; length: number } | null = null;
  for (const i of all) {
    for (const href of [i.href, ...(i.tabs ?? []).map((t) => t.href)]) {
      if (isActive(pathname, href) && (!best || href.length > best.length)) best = { href: i.href, length: href.length };
    }
  }
  return best?.href ?? null;
}

/** What the menu calls the page at an address, when the address is a menu entry's or a tab's own: "Today", "Puzzles", "Insights". */
export function pageLabel(pathname: string): string | null {
  for (const i of [TODAY, ...MENU.flatMap((g) => g.items), ...FOOTER_ITEMS]) {
    if (i.href === pathname || (i.tabs ?? []).some((t) => t.href === pathname)) return i.label;
  }
  return null;
}

/** The tabs of a page that has them, the entry itself first: what `SectionTabs` shows under the title. */
export function tabsOf(href: string): { href: string; label: string }[] {
  const item = MENU.flatMap((g) => g.items).find((i) => i.href === href);
  if (!item?.tabs?.length) return [];
  return [{ href: item.href, label: item.tab ?? item.label }, ...item.tabs.map((t) => ({ href: t.href, label: t.label }))];
}

/** The group a page belongs to, if any. */
export function activeGroup(pathname: string): MenuGroup | null {
  const href = activeHref(pathname);
  return href ? (MENU.find((g) => g.items.some((i) => i.href === href)) ?? null) : null;
}

export interface PinnableMenuItem {
  href: string;
  label: string;
  groupId: MenuGroup["id"];
  groupLabel: string;
  advancedOnly: boolean;
}

/** Every left-menu item that can be pinned to the Favorites dropdown at the top of the menu. */
export const PINNABLE_MENU_ITEMS: PinnableMenuItem[] = MENU.flatMap((g) =>
  g.items.map((i) => ({
    href: i.href,
    label: g.items.length === 1 ? g.label : i.label,
    groupId: g.id,
    groupLabel: g.label,
    advancedOnly: Boolean(i.more),
  })),
);

const PINNABLE_MAP = new Map(PINNABLE_MENU_ITEMS.map((i) => [i.href, i]));

export function pinnableByHref(href: string): PinnableMenuItem | undefined {
  return PINNABLE_MAP.get(href);
}

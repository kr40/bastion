import type { StyleTag } from "@/lib/insights/profile";

/** Onboarding questions (PLAN.md 3.4), shared by the page and the server. */

export const EXPERIENCE = [
  { id: "new", label: "I'm just learning how the pieces move", note: "Learner mode — starts with the fundamentals", level: 400, mode: "learner" },
  { id: "months", label: "I know the rules and play now and then", note: "Learner mode — casual play, building board vision", level: 600, mode: "learner" },
  { id: "online", label: "I play online, rated under 1200", note: "Learner mode — clean menus, core training", level: 900, mode: "learner" },
  { id: "year", label: "Club or online player, rated 1200 to 1600", note: "Advanced mode — unlocks repertoire, databases, and full insights", level: 1350, mode: "advanced" },
  { id: "years", label: "Experienced player, rated 1600 or more", note: "Advanced mode — full toolkit, repertoire builder, and deep prep", level: 1750, mode: "advanced" },
] as const;

export type ExperienceId = (typeof EXPERIENCE)[number]["id"];

export function isAdvancedExperience(id: ExperienceId | null | undefined): boolean {
  const e = EXPERIENCE.find((x) => x.id === id);
  return e?.mode === "advanced";
}

/** Each answer leans attacking (+1), solid (-1) or neither (0). The theory question sets a preference instead. */
export const QUIZ = [
  {
    id: "attack",
    question: "In a game, you'd rather…",
    options: [
      { label: "Attack the enemy king", value: 1 },
      { label: "It depends on the position", value: 0 },
      { label: "Keep your own king safe first", value: -1 },
    ],
  },
  {
    id: "theory",
    question: "When you learn an opening, you'd rather…",
    options: [
      { label: "Memorize the moves", value: 1 },
      { label: "A bit of both", value: 0 },
      { label: "Understand the ideas, with fewer moves to remember", value: -1 },
    ],
  },
  {
    id: "trades",
    question: "When pieces face each other, you tend to…",
    options: [
      { label: "Keep the tension and complications", value: 1 },
      { label: "No strong feeling", value: 0 },
      { label: "Trade and simplify", value: -1 },
    ],
  },
  {
    id: "tricks",
    question: "Which win feels better?",
    options: [
      { label: "A clever trap or sacrifice", value: 1 },
      { label: "Either", value: 0 },
      { label: "Slowly outplaying them", value: -1 },
    ],
  },
] as const;

export type QuizAnswers = Record<(typeof QUIZ)[number]["id"], number>;

/** A provisional style from the three style questions. */
export function styleFromQuiz(a: QuizAnswers): StyleTag {
  const s = (a.attack ?? 0) + (a.trades ?? 0) + (a.tricks ?? 0);
  return s >= 2 ? "attacking" : s <= -2 ? "solid" : "balanced";
}

export const prefersLightTheory = (a: QuizAnswers) => (a.theory ?? 0) < 0;

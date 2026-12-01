/** Sample "Today" session, consistent with the sample game and lesson. */
export const todaySession = {
  minutes: 14,
  steps: [
    {
      kind: "review" as const,
      title: "Opening review",
      detail: "5 moves due from your Italian Game",
      minutes: 4,
    },
    {
      kind: "mistake" as const,
      title: "Fix a mistake",
      detail: "Move 13 from Tuesday's game against rookpusher_88",
      minutes: 2,
    },
    {
      kind: "puzzles" as const,
      title: "Puzzles: knight forks",
      detail: "Your trickiest pattern this month",
      minutes: 5,
    },
    {
      kind: "lesson" as const,
      title: "New: Two Knights Defense",
      detail: "Chapter 2, meeting 4.Ng5",
      minutes: 3,
    },
  ],
  /** First step's position: Italian Game after 3…Bc5, White to move. */
  previewFen: "r1bqk1nr/pppp1ppp/2n5/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4",
  previewLastMove: ["f8", "c5"] as [string, string],
  week: [
    { day: "Mon", done: true },
    { day: "Tue", done: true },
    { day: "Wed", done: true },
    { day: "Thu", done: true },
    { day: "Fri", done: false, today: true },
    { day: "Sat", done: false },
    { day: "Sun", done: false },
  ],
};

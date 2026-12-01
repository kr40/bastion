/** Shared horizontal win/draw/loss and White/draw/Black distribution bars. */

export function WdlBar({
  wins,
  draws,
  losses,
  className = "h-2.5",
}: {
  wins: number;
  draws: number;
  losses: number;
  className?: string;
}) {
  const total = wins + draws + losses || 1;
  const pct = (n: number) => Math.round((n / total) * 100);
  return (
    <span
      className={`flex w-full overflow-hidden rounded-full bg-surface-sunk ${className}`}
      role="img"
      aria-label={`${pct(wins)}% wins, ${pct(draws)}% draws, ${pct(losses)}% losses`}
      title={`Wins ${pct(wins)}%, draws ${pct(draws)}%, losses ${pct(losses)}%`}
    >
      <span className="bg-good" style={{ width: `${(wins / total) * 100}%` }} />
      <span className="bg-ink-faint" style={{ width: `${(draws / total) * 100}%` }} />
      <span className="bg-blunder" style={{ width: `${(losses / total) * 100}%` }} />
    </span>
  );
}

export function ScoreBar({
  white,
  draws,
  black,
  className = "h-2.5",
}: {
  white: number;
  draws: number;
  black: number;
  className?: string;
}) {
  const total = white + draws + black || 1;
  const pct = (n: number) => Math.round((n / total) * 100);
  return (
    <span
      className={`flex w-full overflow-hidden rounded-full ring-1 ring-inset ring-line-strong/60 ${className}`}
      role="img"
      aria-label={`White wins ${pct(white)}%, draws ${pct(draws)}%, Black wins ${pct(black)}%`}
      title={`White ${pct(white)}%, draw ${pct(draws)}%, Black ${pct(black)}%`}
    >
      <span style={{ width: `${(white / total) * 100}%`, background: "var(--eval-white)" }} />
      <span style={{ width: `${(draws / total) * 100}%`, background: "var(--ink-faint)" }} />
      <span style={{ width: `${(black / total) * 100}%`, background: "var(--eval-black)" }} />
    </span>
  );
}

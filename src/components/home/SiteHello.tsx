import { timeOfDay } from "@/lib/region";
import { ExternalLink } from "lucide-react";
import { chesscomPlayer, chesscomToMove } from "@/server/chesscom";
import { getAccounts } from "@/server/games";

/**
 * Beside Today's title, for an account on Chess.com (PLAN-6, item 20): your picture, and your
 * daily games where it is your move, with the nearest deadline. Read from the site's public data;
 * nothing is shown when the switch in Settings is off or the site doesn't answer.
 */
export async function SitePicture() {
  const { chesscom } = await getAccounts().catch(() => ({ chesscom: undefined }));
  if (!chesscom) return null;
  const me = await chesscomPlayer(chesscom).catch(() => null);
  if (!me?.avatar) return null;
  // eslint-disable-next-line @next/next/no-img-element -- the account's own picture, by the site's address
  return <img src={me.avatar} alt="" title={`${me.username} on Chess.com`} referrerPolicy="no-referrer" className="size-12 shrink-0 rounded-full border border-line-strong bg-surface object-cover sm:size-14" />;
}

export async function DailyToMove({ timeZone, clock }: { timeZone: string; clock?: "12" | "24" }) {
  const games = await chesscomToMove().catch(() => []);
  if (games.length === 0) return null;
  const soonest = games.map((g) => g.moveBy).filter((x): x is number => x !== null).sort((a, b) => a - b)[0];
  return (
    <a href="https://www.chess.com/games/daily" target="_blank" rel="noreferrer" className="mt-1 inline-flex min-h-6 items-center gap-1.5 text-small font-semibold text-brass-text underline-offset-2 hover:underline">
      Your move in {games.length} daily {games.length === 1 ? "game" : "games"}
      {soonest ? `, the first by ${new Date(soonest).toLocaleString("en-GB", { timeZone, weekday: "short", ...timeOfDay({ clock }) })}` : ""}
      <ExternalLink aria-hidden className="size-3.5" />
      <span className="sr-only"> (opens Chess.com in a new tab)</span>
    </a>
  );
}

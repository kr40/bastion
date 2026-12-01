import { notFound } from "next/navigation";
import { connection } from "next/server";
import { AnalysisBoard, type StoredGame } from "@/components/analysis/AnalysisBoard";
import { tuesdayGame } from "@/data/sample/games";
import { type Back, backFrom } from "@/lib/games/back";
import { buildStoredGamePayload } from "@/server/game-payload";

export type { Back };

/**
 * A stored game on its page (PLAN-8, step 7): the analysis board with the game on it, whatever the
 * game is and however far its analysis has got. A game of your own that has its review opens on the
 * Review tab; one still waiting shows the quick look and "Review this game".
 *
 * The same page at two addresses: /games/<id> for a game of your own, and under Databases for one
 * of "Reviewed games", so the menu stays where the game was opened from. `home` is where "back"
 * goes when the address names no other place.
 */
export async function GamePage({ id, ply, from, home }: { id: string; ply?: string; from?: string; home?: Back }) {
  const at = Number(ply);
  const startPly = ply !== undefined && Number.isInteger(at) ? at : null;
  // The sample game of a first visit is not stored, but it opens on the same board (PLAN-8, step 9): the server words it as it words a stored game.
  if (id === tuesdayGame.id) {
    const sample = (await buildStoredGamePayload(id)) as StoredGame | null;
    return <AnalysisBoard key={id} gameId={id} initialGame={sample} startPly={startPly} back={backFrom(from) ?? home ?? { href: "/", label: "Today" }} />;
  }
  if (!/^[a-z]+-[A-Za-z0-9_-]{4,40}$/.test(id)) notFound();
  // Real games are read from the database, so render per request and pass straight to the board (no blank-board client waterfall).
  await connection();
  const payload = (await buildStoredGamePayload(id)) as StoredGame | null;
  if (!payload) notFound();
  const back = backFrom(from) ?? home ?? (payload.playerColor ? { href: "/games", label: "Games" } : { href: "/games/databases/mine/reviewed", label: "Reviewed games" });
  return <AnalysisBoard key={id} gameId={id} initialGame={payload} startPly={startPly} back={back} />;
}

import "server-only";
import { chessStreams } from "./twitch";
import { youtubeLive } from "./youtube";

/** Someone streaming chess now, on Twitch or on YouTube. */
export interface LiveStream {
  platform: "twitch" | "youtube";
  /** The Twitch login, or the YouTube video's id: what the player needs. */
  id: string;
  name: string;
  title: string;
  viewers: number;
  thumbnail: string | null;
}

/**
 * Chess TV: every live chess stream the app can see, the most watched first. Twitch needs the keys
 * of a Twitch application, YouTube a YouTube key (both in Settings); `ready` says which are there.
 * Streams are in English or Hindi, with more than five people watching.
 */
export async function liveStreams(): Promise<{ streams: LiveStream[]; ready: { twitch: boolean; youtube: boolean } }> {
  const [t, y] = await Promise.all([chessStreams().catch(() => []), youtubeLive("chess").catch(() => [])]);
  const twitch: LiveStream[] = (t ?? []).map((s) => ({ platform: "twitch", id: s.login, name: s.name, title: s.title, viewers: s.viewers, thumbnail: s.thumbnail }));
  return { streams: [...twitch, ...(y ?? [])].sort((a, b) => b.viewers - a.viewers), ready: { twitch: t !== null, youtube: y !== null } };
}

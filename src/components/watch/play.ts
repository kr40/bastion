/** Something the app's player can play: a Twitch channel that is live, or a YouTube video. */
export type Playing = {
  platform: "twitch" | "youtube";
  id: string;
  title: string;
  by?: string;
  /** Being broadcast now: it starts at this moment (no place is kept for it), and "Go to live" brings it back there. */
  live?: boolean;
};

/** "twitch:login" or "youtube:videoId" from an address, as something to play. */
export function playingFrom(text: string | null | undefined): Playing | null {
  const m = (text ?? "").match(/^(twitch|youtube):([A-Za-z0-9_-]{2,40})$/);
  return m ? { platform: m[1] as Playing["platform"], id: m[2], title: m[2] } : null;
}

/** A YouTube or Twitch address someone pasted, as something to play; null when it is neither. */
export function playingFromLink(text: string): Playing | null {
  const t = text.trim();
  const yt = t.match(/(?:youtube\.com\/(?:watch\?(?:.*&)?v=|live\/|embed\/|shorts\/)|youtu\.be\/)([A-Za-z0-9_-]{6,20})/)?.[1];
  if (yt) return { platform: "youtube", id: yt, title: "The stream you added" };
  const tw = t.match(/twitch\.tv\/([A-Za-z0-9_]{2,30})(?:[/?#]|$)/)?.[1];
  if (tw && !["videos", "directory", "settings"].includes(tw.toLowerCase())) return { platform: "twitch", id: tw, title: `${tw}, live on Twitch` };
  return null;
}

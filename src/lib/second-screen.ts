/**
 * The second screen (`/glance`): a window, or a phone on the same network, that shows a position
 * large with what you prepared for it. It shows whatever was sent to it last: the analysis board
 * sends its position as you step through a game ("following"), and a line of an opening lesson,
 * of your repertoire or of the opening review can be sent with "Show on the second screen".
 */
export const SECOND_SCREEN_CHANNEL = "outpost-glance";

export interface SecondScreenMessage {
  /** The position to show. */
  fen: string;
  /** The moves leading to it, in SAN, when known. */
  line: string[];
  /** 0-based index of the first move in `line` (a game from a set-up position starts later). */
  from: number;
  /** The position `line` starts from, when it isn't the usual starting position. */
  start?: string;
  /** What is being shown, in a few words ("Italian Game: the main line"). The analysis board sends none. */
  title?: string;
  at: number;
}

/** Sends a position to the second screen: at once to a window of this browser, and through the app for another device. */
export function sendToSecondScreen(msg: Omit<SecondScreenMessage, "at">) {
  const full: SecondScreenMessage = { ...msg, at: Date.now() };
  try {
    const c = new BroadcastChannel(SECOND_SCREEN_CHANNEL);
    c.postMessage(full);
    c.close();
  } catch {}
  void fetch("/api/glance", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(full) }).catch(() => {});
}

/** Opens the second screen in its own window (the same window if it is already open). */
export function openSecondScreen() {
  window.open("/glance", "outpost-glance", "width=980,height=860");
}

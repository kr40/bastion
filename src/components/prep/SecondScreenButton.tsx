"use client";

import { Check, Monitor } from "lucide-react";
import { useState } from "react";
import { START_FEN, replaySan } from "@/lib/chess/position";
import { openSecondScreen, sendToSecondScreen } from "@/lib/second-screen";

/**
 * "Show on the second screen": sends a line (an opening lesson's, one of your repertoire, the one
 * just reviewed) to the second screen and opens it. There every move can be stepped through on a
 * large board, with what you prepared and what your games show at each position.
 */
export function SecondScreenButton({
  sans,
  start,
  title,
  label = "Second screen",
  compact = false,
}: {
  /** The line, in SAN, from `start`. */
  sans: string[];
  /** Where the line starts, when it isn't the usual starting position. */
  start?: string;
  /** What the line is, shown above the board there. */
  title: string;
  label?: string;
  /** Only the icon, for a row of small controls. */
  compact?: boolean;
}) {
  const [sent, setSent] = useState(false);
  const send = () => {
    let fen = start ?? START_FEN;
    try {
      fen = replaySan(start ?? START_FEN, sans).at(-1)?.fen ?? fen;
    } catch {
      return;
    }
    sendToSecondScreen({ fen, line: sans, from: 0, start, title });
    openSecondScreen();
    setSent(true);
    setTimeout(() => setSent(false), 2500);
  };
  const Icon = sent ? Check : Monitor;
  const hint = `Show this line on the second screen: ${title}`;
  return compact ? (
    <button type="button" onClick={send} aria-label={hint} title={hint} className="grid size-10 shrink-0 place-items-center rounded-control text-ink-soft hover:bg-surface-sunk hover:text-ink">
      <Icon aria-hidden className={`size-4 ${sent ? "text-good" : ""}`} />
    </button>
  ) : (
    <button type="button" onClick={send} title={hint} className="inline-flex h-10 shrink-0 items-center gap-2 rounded-control border border-line-strong bg-surface px-3 text-small font-semibold hover:border-ink-soft">
      <Icon aria-hidden className={`size-4 ${sent ? "text-good" : ""}`} />
      {sent ? "Sent" : label}
    </button>
  );
}

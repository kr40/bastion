"use client";

import { Volume2, VolumeX } from "lucide-react";
import { usePref } from "@/lib/prefs";
import { playMoveSound } from "@/lib/sound";

export function SoundToggle() {
  const [on, setOn] = usePref("sound");
  return (
    <button
      type="button"
      onClick={() => {
        setOn(!on);
        if (!on) setTimeout(() => playMoveSound("move"), 0);
      }}
      aria-pressed={on}
      aria-label={on ? "Move sounds on. Turn off." : "Move sounds off. Turn on."}
      title={on ? "Sounds on" : "Sounds off"}
      className="grid size-9 place-items-center rounded-control text-ink-soft hover:bg-surface-sunk hover:text-ink"
    >
      {on ? <Volume2 aria-hidden className="size-4" /> : <VolumeX aria-hidden className="size-4" />}
    </button>
  );
}

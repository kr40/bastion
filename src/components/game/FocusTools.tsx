"use client";

import { Power, Target } from "lucide-react";

/**
 * The two switches every game screen has, in the same corner of the box for the move in focus in all
 * three states: "Guess the next move" and the engine. They exclude each other (the engine's lines
 * would give the answer away), so turning one on turns the other off.
 */
export function FocusTools({ guessOn, canGuess, onGuess, engineOn, onEngine }: { guessOn: boolean; canGuess: boolean; onGuess: () => void; engineOn: boolean; onEngine: () => void }) {
  const base = "grid size-10 place-items-center rounded-full transition-colors active:scale-95 lg:size-8 lg:rounded-control";
  const lit = "bg-brass text-brass-ink";
  const dim = "border border-line-strong text-ink-soft hover:text-ink";
  return (
    // Floated, not laid over the box: the heading and the evaluation beside it wrap around the two
    // buttons on a narrow panel, where they used to run underneath them.
    <div className="float-right -mr-1 mb-1 ml-3 flex items-center gap-1.5">
      <button
        type="button"
        aria-pressed={guessOn}
        disabled={!canGuess}
        onClick={onGuess}
        aria-label={guessOn ? "Stop guessing the next move" : "Guess the next move"}
        title={guessOn ? "Stop guessing" : "Guess the next move: play the move you expect on the board before it is shown (turns the engine off)"}
        className={`${base} ${guessOn ? lit : dim} disabled:opacity-40`}
      >
        <Target aria-hidden className="size-4" />
      </button>
      <button type="button" aria-pressed={engineOn} onClick={onEngine} aria-label={engineOn ? "Turn the engine off" : "Turn the engine on"} title={`${engineOn ? "The engine is on: turn it off" : "The engine is off: turn it on"} (E)`} className={`${base} ${engineOn ? lit : dim}`}>
        <Power aria-hidden className="size-4" />
      </button>
    </div>
  );
}

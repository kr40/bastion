"use client";

import { useSyncExternalStore } from "react";
import { haptic } from "./haptics";
import { type Choice, getChoice, getPref } from "./prefs";

/**
 * Tactile chess-club audio engine:
 *  - DynamicsCompressor limiter on the master bus prevents clipping during rapid stepping;
 *  - Pre-built noise buffer + 1.5 ms attack ramp removes digital clicks;
 *  - Subtle pitch/gain micro-variation keeps consecutive moves feeling organic;
 *  - Covers moves, captures, castling, promotions, checks, and gentle learning/game-end cues;
 *  - Wires all bundled Lichess SFX recordings (public/sounds/sfx/, AGPLv3+) plus custom files.
 */
let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let noiseBuffer: AudioBuffer | null = null;
let lastBoardSoundAt = 0;

const VOLUME_KEY = "sound:volume";
const volumeListeners = new Set<() => void>();

/** 0 to 100; 60 until you move the slider. */
export function getVolume(): number {
  try {
    const raw = localStorage.getItem(VOLUME_KEY);
    const v = Number(raw);
    if (raw !== null && Number.isFinite(v)) return Math.min(100, Math.max(0, v));
  } catch {}
  return 60;
}

export function setVolume(v: number) {
  const clamped = Math.round(Math.min(100, Math.max(0, v)));
  try {
    localStorage.setItem(VOLUME_KEY, String(clamped));
  } catch {}
  if (master && ctx) master.gain.setTargetAtTime(gainOf(clamped), ctx.currentTime, 0.012);
  volumeListeners.forEach((l) => l());
}

function subscribeVolume(fn: () => void) {
  volumeListeners.add(fn);
  const onStorage = (e: StorageEvent) => e.key === VOLUME_KEY && fn();
  window.addEventListener("storage", onStorage);
  return () => {
    volumeListeners.delete(fn);
    window.removeEventListener("storage", onStorage);
  };
}

export function useVolume(): [number, (v: number) => void] {
  const vol = useSyncExternalStore(subscribeVolume, getVolume, () => 60);
  return [vol, setVolume];
}

/** Perceptual loudness curve: half-way on the slider sounds roughly half as loud. */
const gainOf = (volume: number) => Math.pow(volume / 100, 1.85) * 1.25;

function audio(): { ac: AudioContext; out: AudioNode } | null {
  if (typeof window === "undefined" || !("AudioContext" in window)) return null;
  if (!ctx) {
    ctx = new AudioContext();
    master = ctx.createGain();
    master.gain.value = gainOf(getVolume());
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -6;
    limiter.knee.value = 10;
    limiter.ratio.value = 12;
    limiter.attack.value = 0.002;
    limiter.release.value = 0.08;
    master.connect(limiter).connect(ctx.destination);
  }
  if (ctx.state === "suspended") void ctx.resume();
  return { ac: ctx, out: master! };
}

function getNoiseBuffer(ac: AudioContext): AudioBuffer {
  if (noiseBuffer && noiseBuffer.sampleRate === ac.sampleRate) return noiseBuffer;
  const frames = Math.floor(ac.sampleRate * 0.16);
  const buf = ac.createBuffer(1, frames, ac.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < frames; i++) data[i] = Math.random() * 2 - 1;
  noiseBuffer = buf;
  return buf;
}

/** Subtle organic variation so rapid arrow-key stepping never feels robotic. */
const jitter = (amount = 0.035) => 1 + (Math.random() * 2 - 1) * amount;

/** Filtered noise transient with a 1.5 ms anti-click attack ramp and smooth decay. */
function knock(ac: AudioContext, out: AudioNode, at: number, freq: number, gain: number, length: number, q = 1.6, type: BiquadFilterType = "bandpass") {
  const src = ac.createBufferSource();
  src.buffer = getNoiseBuffer(ac);
  const filter = ac.createBiquadFilter();
  filter.type = type;
  filter.frequency.value = freq;
  filter.Q.value = q;
  const g = ac.createGain();
  g.gain.setValueAtTime(0.0001, at);
  g.gain.linearRampToValueAtTime(gain, at + 0.0015);
  g.gain.exponentialRampToValueAtTime(0.0001, at + length);
  src.connect(filter).connect(g).connect(out);
  src.start(at);
  src.stop(at + length + 0.01);
}

/** Smoothly enveloped tone with optional pitch fall (like a damped wooden body or marimba bar). */
function tone(ac: AudioContext, out: AudioNode, at: number, freq: number, gain: number, length: number, type: OscillatorType = "sine", to?: number) {
  const osc = ac.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, at);
  if (to) osc.frequency.exponentialRampToValueAtTime(to, at + length);
  const g = ac.createGain();
  g.gain.setValueAtTime(0.0001, at);
  g.gain.linearRampToValueAtTime(gain, at + 0.003);
  g.gain.exponentialRampToValueAtTime(0.0001, at + length);
  osc.connect(g).connect(out);
  osc.start(at);
  osc.stop(at + length + 0.015);
}

export type MoveSound = "move" | "capture" | "castle" | "promote" | "check";
export type UiSound = "correct" | "wrong" | "notify" | "lowTime" | "victory" | "defeat" | "draw";
export type SoundEvent = MoveSound | UiSound;
export type SoundStyle = Choice<"soundStyle">;
type Synth = Exclude<SoundStyle, "sfx" | "custom">;
type Play = (ac: AudioContext, out: AudioNode, t: number) => void;

/** Warm weighted wooden piece landing on a tournament board: low damped body + cavity resonance + soft felt contact. */
const clubTap = (ac: AudioContext, out: AudioNode, t: number, body: number, gain: number, length: number) => {
  const p = jitter(0.035);
  const v = jitter(0.05);
  tone(ac, out, t, body * p, gain * 0.85 * v, length, "sine", body * 0.56 * p);
  knock(ac, out, t, 680 * p, gain * 0.42 * v, 0.032, 2.1, "bandpass");
  knock(ac, out, t, 1450 * p, gain * 0.24 * v, 0.02, 0.85, "lowpass");
};

const STYLES: Record<Synth, Record<MoveSound, Play>> = {
  soft: {
    move: (ac, out, t) => clubTap(ac, out, t, 168, 0.44, 0.072),
    capture: (ac, out, t) => {
      const p = jitter(0.03);
      clubTap(ac, out, t, 142, 0.52, 0.09);
      knock(ac, out, t + 0.004, 1180 * p, 0.28, 0.036, 1.5, "bandpass");
      clubTap(ac, out, t + 0.044, 205, 0.24, 0.055);
    },
    castle: (ac, out, t) => {
      clubTap(ac, out, t, 165, 0.42, 0.068);
      clubTap(ac, out, t + 0.078, 198, 0.34, 0.06);
    },
    promote: (ac, out, t) => {
      clubTap(ac, out, t, 185, 0.42, 0.07);
      tone(ac, out, t + 0.02, 523.25, 0.11, 0.13, "sine");
      tone(ac, out, t + 0.075, 783.99, 0.1, 0.18, "sine");
    },
    check: (ac, out, t) => {
      clubTap(ac, out, t, 168, 0.42, 0.072);
      tone(ac, out, t + 0.025, 587.33, 0.11, 0.17, "sine");
      tone(ac, out, t + 0.025, 880, 0.045, 0.12, "sine");
    },
  },
  wood: {
    move: (ac, out, t) => {
      const p = jitter(0.04);
      tone(ac, out, t, 205 * p, 0.28, 0.055, "sine", 122 * p);
      knock(ac, out, t, 1380 * p, 0.42, 0.052, 1.8, "bandpass");
    },
    capture: (ac, out, t) => {
      const p = jitter(0.04);
      tone(ac, out, t, 155 * p, 0.36, 0.075, "sine", 95 * p);
      knock(ac, out, t, 760 * p, 0.5, 0.078, 1.5, "bandpass");
      knock(ac, out, t + 0.022, 1620 * p, 0.32, 0.05, 1.7, "bandpass");
    },
    castle: (ac, out, t) => {
      const p = jitter(0.03);
      knock(ac, out, t, 1320 * p, 0.38, 0.05, 1.8, "bandpass");
      knock(ac, out, t + 0.075, 1560 * p, 0.34, 0.048, 1.8, "bandpass");
    },
    promote: (ac, out, t) => {
      knock(ac, out, t, 1450, 0.38, 0.05, 1.8, "bandpass");
      tone(ac, out, t + 0.025, 587.33, 0.1, 0.14, "sine", 880);
    },
    check: (ac, out, t) => {
      const p = jitter(0.03);
      knock(ac, out, t, 1380 * p, 0.4, 0.055, 1.8, "bandpass");
      knock(ac, out, t + 0.068, 1920 * p, 0.3, 0.052, 2.0, "bandpass");
    },
  },
  felt: {
    move: (ac, out, t) => {
      const p = jitter(0.03);
      tone(ac, out, t, 132 * p, 0.36, 0.07, "sine", 82 * p);
      knock(ac, out, t, 460 * p, 0.44, 0.075, 0.9, "bandpass");
    },
    capture: (ac, out, t) => {
      const p = jitter(0.03);
      tone(ac, out, t, 112 * p, 0.46, 0.095, "sine", 68 * p);
      knock(ac, out, t, 310 * p, 0.62, 0.1, 0.9, "bandpass");
      knock(ac, out, t + 0.024, 590 * p, 0.28, 0.065, 0.9, "bandpass");
    },
    castle: (ac, out, t) => {
      knock(ac, out, t, 440, 0.44, 0.07, 0.9, "bandpass");
      knock(ac, out, t + 0.082, 520, 0.36, 0.065, 0.9, "bandpass");
    },
    promote: (ac, out, t) => {
      knock(ac, out, t, 480, 0.44, 0.07, 0.9, "bandpass");
      tone(ac, out, t + 0.03, 493.88, 0.1, 0.15, "sine");
      tone(ac, out, t + 0.085, 659.25, 0.09, 0.18, "sine");
    },
    check: (ac, out, t) => {
      knock(ac, out, t, 460, 0.44, 0.075, 0.9, "bandpass");
      knock(ac, out, t + 0.075, 740, 0.32, 0.068, 1.0, "bandpass");
    },
  },
  glass: {
    move: (ac, out, t) => {
      const p = jitter(0.025);
      tone(ac, out, t, 880 * p, 0.11, 0.13);
      tone(ac, out, t, 1320 * p, 0.045, 0.085);
    },
    capture: (ac, out, t) => {
      const p = jitter(0.025);
      knock(ac, out, t, 820 * p, 0.24, 0.045, 1.4, "bandpass");
      tone(ac, out, t, 659.25 * p, 0.13, 0.18);
      tone(ac, out, t + 0.014, 987.77 * p, 0.065, 0.13);
    },
    castle: (ac, out, t) => {
      tone(ac, out, t, 880, 0.1, 0.11);
      tone(ac, out, t + 0.075, 1174.66, 0.085, 0.12);
    },
    promote: (ac, out, t) => {
      tone(ac, out, t, 880, 0.1, 0.13);
      tone(ac, out, t + 0.06, 1318.5, 0.09, 0.18);
    },
    check: (ac, out, t) => {
      tone(ac, out, t, 880, 0.11, 0.13);
      tone(ac, out, t + 0.08, 1318.5, 0.095, 0.16);
    },
  },
  digital: {
    move: (ac, out, t) => tone(ac, out, t, 540, 0.085, 0.065, "triangle"),
    capture: (ac, out, t) => {
      tone(ac, out, t, 420, 0.095, 0.075, "triangle");
      tone(ac, out, t + 0.055, 315, 0.09, 0.09, "triangle");
    },
    castle: (ac, out, t) => {
      tone(ac, out, t, 520, 0.08, 0.06, "triangle");
      tone(ac, out, t + 0.07, 620, 0.075, 0.06, "triangle");
    },
    promote: (ac, out, t) => {
      tone(ac, out, t, 540, 0.08, 0.07, "triangle");
      tone(ac, out, t + 0.06, 810, 0.085, 0.11, "triangle");
    },
    check: (ac, out, t) => {
      tone(ac, out, t, 540, 0.085, 0.065, "triangle");
      tone(ac, out, t + 0.065, 760, 0.085, 0.095, "triangle");
    },
  },
};

/** Calm, encouraging feedback cues (warm marimba/wood character — never a harsh buzzer). */
const UI_SYNTH: Record<UiSound, Play> = {
  correct: (ac, out, t) => {
    tone(ac, out, t, 523.25, 0.11, 0.15, "sine");
    tone(ac, out, t + 0.068, 659.25, 0.11, 0.22, "sine");
  },
  wrong: (ac, out, t) => {
    tone(ac, out, t, 138, 0.24, 0.11, "sine", 92);
    knock(ac, out, t, 320, 0.22, 0.055, 1.1, "lowpass");
  },
  notify: (ac, out, t) => {
    clubTap(ac, out, t, 220, 0.22, 0.05);
    tone(ac, out, t + 0.015, 440, 0.085, 0.16, "sine");
  },
  lowTime: (ac, out, t) => {
    tone(ac, out, t, 740, 0.09, 0.065, "sine");
    knock(ac, out, t, 1200, 0.16, 0.025, 1.5, "bandpass");
  },
  victory: (ac, out, t) => {
    tone(ac, out, t, 523.25, 0.1, 0.18, "sine");
    tone(ac, out, t + 0.09, 659.25, 0.1, 0.2, "sine");
    tone(ac, out, t + 0.18, 783.99, 0.11, 0.34, "sine");
  },
  defeat: (ac, out, t) => {
    tone(ac, out, t, 329.63, 0.1, 0.22, "sine");
    tone(ac, out, t + 0.13, 261.63, 0.11, 0.32, "sine");
  },
  draw: (ac, out, t) => {
    tone(ac, out, t, 392, 0.09, 0.24, "sine");
    tone(ac, out, t + 0.08, 440, 0.08, 0.28, "sine");
  },
};

/** Recorded sounds: read once, kept decoded. A missing file falls back gracefully to synth. */
const SFX_FILES: Partial<Record<SoundEvent, string>> = {
  move: "/sounds/sfx/Move.mp3",
  capture: "/sounds/sfx/Capture.mp3",
  check: "/sounds/sfx/Check.mp3",
  victory: "/sounds/sfx/Victory.mp3",
  defeat: "/sounds/sfx/Defeat.mp3",
  draw: "/sounds/sfx/Draw.mp3",
  notify: "/sounds/sfx/GenericNotify.mp3",
  lowTime: "/sounds/sfx/LowTime.mp3",
};

const CUSTOM_FILES: Partial<Record<SoundEvent, string>> = {
  move: "/api/themes/sound/move",
  capture: "/api/themes/sound/capture",
  check: "/api/themes/sound/check",
};

const decoded = new Map<string, Promise<AudioBuffer | null>>();

function sample(ac: AudioContext, url: string): Promise<AudioBuffer | null> {
  let p = decoded.get(url);
  if (!p) {
    p = fetch(url)
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error("no file"))))
      .then((b) => ac.decodeAudioData(b))
      .catch(() => null);
    decoded.set(url, p);
  }
  return p;
}

let preloadedSfx = false;
function preloadSfx(ac: AudioContext) {
  if (preloadedSfx) return;
  preloadedSfx = true;
  for (const url of Object.values(SFX_FILES)) if (url) void sample(ac, url);
}

/** Forget the custom sounds that were read, so files just put in the folder are heard. */
export function reloadCustomSounds() {
  for (const url of Object.values(CUSTOM_FILES)) if (url) decoded.delete(url);
}

const isMoveSound = (e: SoundEvent): e is MoveSound => e === "move" || e === "capture" || e === "castle" || e === "promote" || e === "check";

/** Plays any board or learning sound event in the chosen style (or `style` when previewing in Settings). */
export function playSound(event: SoundEvent, style?: SoundStyle) {
  if (!style && !getPref("sound")) return;
  // Smoothly throttle rapid arrow-key / wheel scrubbing on quiet moves without dropping feedback cues or previews.
  if (!style && (event === "move" || event === "capture" || event === "castle")) {
    const now = performance.now();
    if (now - lastBoardSoundAt < 35) return;
    lastBoardSoundAt = now;
  }
  if (!style) {
    if (event === "check") haptic("check");
    else if (event === "capture" || event === "promote") haptic("capture");
    else if (event === "move" || event === "castle") haptic("move");
    else if (event === "correct" || event === "victory") haptic("solved");
    else if (event === "wrong" || event === "defeat") haptic("error");
  }
  const a = audio();
  if (!a) return;
  const chosen = style ?? getChoice("soundStyle");
  const at = a.ac.currentTime + 0.004;

  const fallback = () => {
    const nowAt = a.ac.currentTime + 0.004;
    return isMoveSound(event) ? STYLES.soft[event](a.ac, a.out, nowAt) : UI_SYNTH[event](a.ac, a.out, nowAt);
  };

  if (chosen !== "sfx" && chosen !== "custom") {
    if (isMoveSound(event)) return STYLES[chosen][event](a.ac, a.out, at);
    return UI_SYNTH[event](a.ac, a.out, at);
  }

  if (chosen === "sfx") preloadSfx(a.ac);
  const map = chosen === "sfx" ? SFX_FILES : CUSTOM_FILES;

  // Castling on recorded sets plays a crisp double-tap of the recorded move sample.
  if (event === "castle" && map.move) {
    void sample(a.ac, map.move).then((b) => {
      if (!b) return fallback();
      const t0 = a.ac.currentTime + 0.004;
      for (const offset of [0, 0.078]) {
        const src = a.ac.createBufferSource();
        src.buffer = b;
        src.playbackRate.value = offset === 0 ? 1 : 1.07;
        src.connect(a.out);
        src.start(t0 + offset);
      }
    });
    return;
  }

  const url = map[event];
  if (!url) return fallback();
  void sample(a.ac, url)
    .then((b) => b ?? (event === "check" && map.move ? sample(a.ac, map.move) : null))
    .then((b) => {
      if (!b) return fallback();
      const src = a.ac.createBufferSource();
      src.buffer = b;
      src.connect(a.out);
      src.start();
    });
}

/** Backwards-compatible entry point for board moves. */
export function playMoveSound(kind: MoveSound, style?: SoundStyle) {
  playSound(kind, style);
}

/** Number of pieces in a FEN's board field; a drop means a capture. */
export function pieceCount(fen: string): number {
  return (fen.split(" ")[0].match(/[a-zA-Z]/g) ?? []).length;
}

function pieceAt(fen: string, square: string): string | null {
  if (square.length < 2) return null;
  const file = square.charCodeAt(0) - 97;
  const rank = 8 - Number(square[1]);
  if (file < 0 || file > 7 || rank < 0 || rank > 7) return null;
  const row = fen.split(" ")[0].split("/")[rank];
  if (!row) return null;
  let col = 0;
  for (const ch of row) {
    const n = Number(ch);
    if (Number.isInteger(n) && n > 0) col += n;
    else {
      if (col === file) return ch;
      col++;
    }
  }
  return null;
}

function plyOfFen(fen: string): number {
  const parts = fen.split(" ");
  const full = Number(parts[5] ?? 1);
  const blackToMove = parts[1] === "b";
  return (Number.isFinite(full) ? full : 1) * 2 + (blackToMove ? 1 : 0);
}

function pawnCount(fen: string): number {
  return (fen.split(" ")[0].match(/[pP]/g) ?? []).length;
}

/**
 * Classifies a board transition into the right tactile chess sound:
 * check, castle, promote, capture (forward only), or quiet move.
 */
export function classifyMoveSound(beforeFen: string, afterFen: string, lastMove: [string, string] | undefined, inCheck: boolean): MoveSound {
  if (inCheck) return "check";
  // Stepping backward in history increases or rewinds the ply counter: play a soft quiet move, never capture/castle/promote.
  if (plyOfFen(afterFen) < plyOfFen(beforeFen)) return "move";
  if (lastMove) {
    const [from, to] = lastMove;
    const moved = pieceAt(beforeFen, from);
    if (moved && (moved === "K" || moved === "k")) {
      const df = Math.abs(to.charCodeAt(0) - from.charCodeAt(0));
      if (df === 2 && from[1] === to[1]) return "castle";
    }
    if ((moved === "P" && to[1] === "8") || (moved === "p" && to[1] === "1")) return "promote";
  }
  const pawnsBefore = pawnCount(beforeFen);
  const pawnsAfter = pawnCount(afterFen);
  const totalBefore = pieceCount(beforeFen);
  const totalAfter = pieceCount(afterFen);
  if (pawnsAfter < pawnsBefore && totalAfter - pawnsAfter > totalBefore - pawnsBefore) return "promote";
  if (totalAfter < totalBefore) return "capture";
  return "move";
}

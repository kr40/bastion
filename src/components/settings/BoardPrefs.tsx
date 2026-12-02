"use client";

import { Volume2 } from "lucide-react";
import { useEffect, useState } from "react";
import { Board } from "@/components/board/Board";
import { Switch } from "@/components/ui/Switch";
import { type Theme, useTheme } from "@/components/ui/ThemeToggle";
import { CHOICES, type Choice, type ChoiceKey, useChoice, useExperience, usePref } from "@/lib/prefs";
import { type SoundEvent, playMoveSound, playSound, reloadCustomSounds, useVolume } from "@/lib/sound";
import { FIELD_LABEL } from "@/components/ui/Text";

const BOARD: Record<Choice<"board">, { name: string; light: string; dark: string }> = {
  green: { name: "Bastion green", light: "#e5dfc6", dark: "#5f8b72" },
  walnut: { name: "Walnut", light: "#ead9b8", dark: "#b08560" },
  slate: { name: "Slate blue", light: "#dfe5ea", dark: "#7f98ab" },
  marble: { name: "Marble", light: "#e6e6e1", dark: "#8f9590" },
  plum: { name: "Plum", light: "#ebe2ee", dark: "#8d6f9f" },
  tournament: { name: "Tournament", light: "#f3f0d5", dark: "#6f9a54" },
  midnight: { name: "Midnight", light: "#9fb0bf", dark: "#35485a" },
  wood: { name: "Brown wood", light: "#e9cfa3", dark: "#a8693a" },
  clay: { name: "Sand and clay", light: "#f1dcb9", dark: "#c2703f" },
  sand: { name: "Warm sand", light: "#f2e6cd", dark: "#c9a676" },
  ice: { name: "Ice", light: "#e7f0f4", dark: "#8db4c8" },
  newsprint: { name: "Newsprint", light: "#ecebe6", dark: "#a3a39d" },
  contrast: { name: "High contrast", light: "#ffffff", dark: "#4a7a9c" },
  custom: { name: "Your own colors", light: "var(--board-own-light, #efe6d2)", dark: "var(--board-own-dark, #7a9a6a)" },
};

const PIECES: Record<Choice<"pieces">, string> = {
  cburnett: "Classic",
  merida: "Merida",
  alpha: "Alpha",
  staunty: "Staunty",
  maestro: "Maestro",
  chessnut: "Chessnut",
  mpchess: "MPChess",
  pixel: "Pixel",
  cardinal: "Cardinal",
  california: "California",
  gioco: "Gioco",
  tatiana: "Tatiana",
  fresca: "Fresca",
  dubrovny: "Dubrovny",
  governor: "Governor",
  kosal: "Kosal",
  fantasy: "Fantasy",
  celtic: "Celtic",
  horsey: "Horsey",
  caliente: "Caliente",
  custom: "Your own",
};

const SIZE: Record<Choice<"boardSize">, { name: string; hint: string }> = {
  fit: { name: "Fit the window", hint: "As large as the window's height allows" },
  large: { name: "Large", hint: "Up to 760 pixels" },
  medium: { name: "Medium", hint: "Up to 600 pixels" },
  small: { name: "Small", hint: "Up to 480 pixels" },
  custom: { name: "Your own size", hint: "Drag the handle at a board's corner" },
};

const FONT: Record<Choice<"font">, { name: string; css: string }> = {
  geist: { name: "Geist", css: "var(--font-geist), system-ui, sans-serif" },
  atkinson: { name: "Atkinson Hyperlegible", css: "var(--font-atkinson), system-ui, sans-serif" },
  inter: { name: "Inter", css: "var(--font-inter), system-ui, sans-serif" },
  plex: { name: "IBM Plex Sans", css: "var(--font-plex), system-ui, sans-serif" },
  source: { name: "Source Sans", css: "var(--font-source), system-ui, sans-serif" },
  system: { name: "This computer's own", css: "system-ui, 'Segoe UI', sans-serif" },
};
const TINT: Record<Choice<"tint">, { name: string; light: string; dark: string }> = {
  green: { name: "Green", light: "#edf0ec", dark: "#0e1c15" },
  slate: { name: "Slate", light: "#eceff3", dark: "#0f1720" },
  graphite: { name: "Graphite", light: "#eeeeec", dark: "#1b1a18" },
  walnut: { name: "Warm walnut", light: "#f1ede6", dark: "#1e1712" },
  plum: { name: "Aubergine", light: "#f0edf2", dark: "#18131e" },
};
const THEME_OPTIONS: { value: Theme; label: string }[] = [
  { value: "system", label: "Match device" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
];
const SCALE: Record<Choice<"scale">, string> = { auto: "Automatic", "90": "Smaller", "100": "Normal", "110": "Larger", "125": "Largest" };
const COORDS: Record<Choice<"coordinates">, string> = { outside: "Outside the board", inside: "On the squares", off: "Hidden" };
const ANIM: Record<Choice<"animation">, string> = { normal: "Normal", fast: "Fast", slow: "Slow", off: "None" };

const NOTATION: Record<Choice<"notation">, { name: string; example: string }> = {
  letters: { name: "Letters", example: "Nc6, Kf4, Qxc5" },
  figurine: { name: "Figurines", example: "A piece symbol in place of the letter" },
};

const SOUND: Record<Choice<"soundStyle">, { name: string; hint: string }> = {
  soft: { name: "Club wood", hint: "Warm weighted wood on felt" },
  wood: { name: "Maple", hint: "Crisper wooden knock" },
  felt: { name: "Felt", hint: "Softer and lower" },
  glass: { name: "Glass", hint: "Warm crystal tap" },
  digital: { name: "Digital", hint: "Clean, quiet tones" },
  sfx: { name: "Recorded", hint: "The SFX set from Lichess" },
  custom: { name: "Your own", hint: "Files in data/themes/sounds" },
};

/** A row of options where exactly one is chosen. */
function Options<K extends ChoiceKey>({
  legend,
  name,
  value,
  onChange,
  render,
  columns,
}: {
  legend: string;
  name: K;
  value: Choice<K>;
  onChange: (v: Choice<K>) => void;
  render: (v: Choice<K>) => React.ReactNode;
  columns: string;
}) {
  return (
    <fieldset>
      <legend className={FIELD_LABEL}>{legend}</legend>
      <div className={`mt-2 grid gap-2 ${columns}`}>
        {(CHOICES[name] as readonly Choice<K>[]).map((v) => (
          <label
            key={v}
            className={`flex min-w-0 cursor-pointer items-center gap-3 rounded-control border px-3 py-2 text-small [overflow-wrap:anywhere] has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-brass ${
              value === v ? "border-brass bg-surface font-semibold" : "border-line-strong hover:border-ink-soft"
            }`}
          >
            <input type="radio" name={name} checked={value === v} onChange={() => onChange(v)} className="sr-only" />
            {render(v)}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** The two colours of "Your own colors", kept on this device. */
function OwnColours() {
  const [colours, setColours] = useState({ light: "#efe6d2", dark: "#7a9a6a" });
  useEffect(() => {
    const t = setTimeout(() => {
      try {
        const light = localStorage.getItem("board:own-light");
        const dark = localStorage.getItem("board:own-dark");
        setColours((c) => ({ light: light && /^#[0-9a-f]{6}$/i.test(light) ? light : c.light, dark: dark && /^#[0-9a-f]{6}$/i.test(dark) ? dark : c.dark }));
      } catch {}
    }, 0);
    return () => clearTimeout(t);
  }, []);
  const set = (which: "light" | "dark", value: string) => {
    setColours((c) => ({ ...c, [which]: value }));
    try {
      localStorage.setItem(`board:own-${which}`, value);
    } catch {}
    document.documentElement.style.setProperty(`--board-own-${which}`, value);
  };
  return (
    <div className="-mt-3 flex flex-wrap items-center gap-x-6 gap-y-2 text-small">
      {(["light", "dark"] as const).map((which) => (
        <label key={which} className="flex items-center gap-2">
          <input type="color" value={colours[which]} onChange={(e) => set(which, e.target.value)} className="size-9 cursor-pointer rounded-control border border-line-strong bg-transparent p-0.5" />
          {which === "light" ? "Light squares" : "Dark squares"}
          <span className="tabular text-ink-soft">{colours[which]}</span>
        </label>
      ))}
    </div>
  );
}

/** Which of your own files the app found, and where the folder is. */
function OwnFiles() {
  const [found, setFound] = useState<{ folder: string; pieces: string[]; sounds: string[] } | null>(null);
  useEffect(() => {
    let live = true;
    fetch("/api/themes/list/all")
      .then((r) => r.json())
      .then((j) => live && setFound(j))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);
  return (
    <p className="-mt-3 max-w-[70ch] text-small text-ink-soft">
      Your own pieces and sounds are read from a folder on the Bastion host{found ? <span className="break-all font-semibold text-ink"> {found.folder}</span> : ""}. Pieces go in <span className="font-semibold text-ink">pieces</span> as wK, wQ, wR, wB, wN, wP and bK to bP (.svg, .png or .webp); sounds go
      in <span className="font-semibold text-ink">sounds</span> as move, capture and check (.mp3, .ogg or .wav).
      {found && ` Found now: ${found.pieces.length} of 12 pieces, ${found.sounds.length} of 3 sounds.`} A piece with no file keeps the classic picture; a missing sound is the soft tap.
    </p>
  );
}

/** How the board looks and sounds on this device, with a board that shows the result. */
export function BoardPrefs() {
  const [sound, setSound] = usePref("sound");
  const [board, setBoard] = useChoice("board");
  const [pieces, setPieces] = useChoice("pieces");
  const [size, setSize] = useChoice("boardSize");
  const [style, setStyle] = useChoice("soundStyle");
  const [notation, setNotation] = useChoice("notation");
  const [coords, setCoords] = useChoice("coordinates");
  const [anim, setAnim] = useChoice("animation");
  const [scale, setScale] = useChoice("scale");
  const [tint, setTint] = useChoice("tint");
  const [font, setFont] = useChoice("font");
  const [headings, setHeadings] = useChoice("headings");
  const [legalDots, setLegalDots] = usePref("legalDots");
  const [highlights, setHighlights] = usePref("highlights");
  const [autoQueen, setAutoQueen] = usePref("autoQueen");
  const [premoves, setPremoves] = usePref("premoves");
  const [volume, setVolume] = useVolume();
  const { mode: experience, setMode: setExperience } = useExperience();

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(260px,380px)]">
      <div className="flex flex-col gap-7">
        <fieldset>
          <legend className={FIELD_LABEL}>Experience mode</legend>
          <p className="mt-0.5 hidden text-caption text-ink-soft sm:block">Switch any time. All your games, lessons, openings and databases stay intact in both modes.</p>
          <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
            {(
              [
                { id: "learner", name: "Learner (up to 1200)", shortHint: "Calm menus, plain-English reviews & core drills.", hint: "Calm menus, plain-English game reviews, core drills and Beginner shelves first." },
                { id: "advanced", name: "Advanced (1200+)", shortHint: "Repertoire, 20M-game databases, Multi-PV & all tools.", hint: "Full repertoire builder, 20M-game Reference databases, Multi-PV, tablebases and all tools." },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                aria-pressed={experience === opt.id}
                onClick={() => setExperience(opt.id)}
                className={`flex flex-col items-start rounded-2xl border px-3.5 py-3 text-left transition-colors sm:rounded-control ${
                  experience === opt.id ? "border-brass bg-surface font-semibold text-ink shadow-[var(--shadow-xs)]" : "border-line text-ink-soft hover:border-line-strong hover:text-ink"
                }`}
              >
                <span className="text-small font-semibold text-ink">{opt.name}</span>
                <span className="mt-0.5 text-caption font-normal text-ink-soft sm:hidden">{opt.shortHint}</span>
                <span className="mt-0.5 hidden text-caption font-normal text-ink-soft sm:inline">{opt.hint}</span>
              </button>
            ))}
          </div>
        </fieldset>
        <Options
          legend="Board colors"
          name="board"
          value={board}
          onChange={setBoard}
          columns="grid-cols-[repeat(auto-fill,minmax(8.75rem,1fr))]"
          render={(v) => (
            <>
              <span aria-hidden className="grid size-7 shrink-0 grid-cols-2 overflow-hidden rounded-[3px]">
                <span style={{ background: BOARD[v].light }} />
                <span style={{ background: BOARD[v].dark }} />
                <span style={{ background: BOARD[v].dark }} />
                <span style={{ background: BOARD[v].light }} />
              </span>
              {BOARD[v].name}
            </>
          )}
        />
        {board === "custom" && <OwnColours />}
        <Options
          legend="Pieces"
          name="pieces"
          value={pieces}
          onChange={setPieces}
          columns="grid-cols-[repeat(auto-fill,minmax(8.75rem,1fr))]"
          render={(v) => (
            <>
              {v === "custom" ? (
                // Your own set has no picture here: its files may not be in the folder yet, and a missing one would show as a broken picture.
                <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-[3px] bg-[var(--square-dark)] text-caption font-bold text-[var(--square-light)]">+</span>
              ) : (
                // eslint-disable-next-line @next/next/no-img-element -- a tiny local SVG; nothing for the image optimiser to do
                <img src={`/pieces/${v}/wN.svg`} alt="" className="size-8 shrink-0 rounded-[3px] bg-[var(--square-dark)]" />
              )}
              {PIECES[v]}
            </>
          )}
        />
        {(pieces === "custom" || style === "custom") && <OwnFiles />}
        {/* Desktop-only: on phones (< lg) the board automatically expands edge-to-edge */}
        <div className="hidden lg:block">
          <Options
            legend="Board size"
            name="boardSize"
            value={size}
            onChange={setSize}
            columns="grid-cols-1 sm:grid-cols-2"
            render={(v) => (
              <span>
                <span className="block">{SIZE[v].name}</span>
                <span className="block text-caption font-normal text-ink-soft">{SIZE[v].hint}</span>
              </span>
            )}
          />
        </div>
        <Options
          legend="Text"
          name="font"
          value={font}
          onChange={setFont}
          columns="grid-cols-[repeat(auto-fill,minmax(8.75rem,1fr))]"
          render={(v) => (
            <span style={{ fontFamily: FONT[v].css }}>
              <span className="block">{FONT[v].name}</span>
              <span className="tabular block text-caption font-normal text-ink-soft">Il1 O0 rn 68%</span>
            </span>
          )}
        />
        <Options legend="Headings and big numbers" name="headings" value={headings} onChange={setHeadings} columns="grid-cols-[repeat(auto-fill,minmax(8.75rem,1fr))]" render={(v) => (v === "serif" ? "Serif (Young Serif)" : "Same as the text")} />
        <p className="-mt-2 text-caption text-ink-soft">
          Moves, clocks, evaluations and the board&apos;s letters are always in JetBrains Mono, whose digits are all one width: <span className="chess-mono text-ink">14.Nbd2 0-0 +1.45 0:09.4</span>
        </p>
        <Options legend="Size of the interface" name="scale" value={scale} onChange={setScale} columns="grid-cols-[repeat(auto-fill,minmax(6.75rem,1fr))]" render={(v) => SCALE[v]} />
        <ThemeFieldset />
        <Options
          legend="Colors of the interface"
          name="tint"
          value={tint}
          onChange={setTint}
          columns="grid-cols-[repeat(auto-fill,minmax(8.75rem,1fr))]"
          render={(v) => (
            <>
              {/* The family's page colour in light and in dark: the button beside the menu switches between the two. */}
              <span aria-hidden className="grid size-7 shrink-0 grid-cols-2 overflow-hidden rounded-[3px] border border-line-strong">
                <span style={{ background: TINT[v].light }} />
                <span style={{ background: TINT[v].dark }} />
              </span>
              {TINT[v].name}
            </>
          )}
        />
        <div className="grid gap-7 sm:grid-cols-2">
          <Options legend="Coordinates" name="coordinates" value={coords} onChange={setCoords} columns="grid-cols-1" render={(v) => COORDS[v]} />
          <Options legend="Piece movement" name="animation" value={anim} onChange={setAnim} columns="grid-cols-2" render={(v) => ANIM[v]} />
        </div>
        <fieldset>
          <legend className={FIELD_LABEL}>Playing on the board</legend>
          <div className="mt-2 border-y border-line">
            <Switch checked={legalDots} onChange={setLegalDots} label="Show legal moves" hint="Dots on the squares a piece you pick up can go to" />
            <Switch checked={highlights} onChange={setHighlights} label="Highlight the last move and checks" />
            <Switch checked={premoves} onChange={setPremoves} label="Premoves" hint="Line up your next move while the opponent is thinking; it's played the moment it's your turn" />
            <Switch checked={autoQueen} onChange={setAutoQueen} label="Always promote to a queen" hint="Skip the choice of piece when a pawn reaches the last rank" />
          </div>
        </fieldset>
        <Options
          legend="Move notation"
          name="notation"
          value={notation}
          onChange={setNotation}
          columns="grid-cols-1 sm:grid-cols-2"
          render={(v) => (
            <span>
              <span className="block">{NOTATION[v].name}</span>
              <span className="block text-caption font-normal text-ink-soft">{NOTATION[v].example}</span>
            </span>
          )}
        />
        <div>
          <Options
            legend="Move sounds"
            name="soundStyle"
            value={style}
            onChange={(v) => {
              setStyle(v);
              // Hear it straight away: a move, then a capture, then a check.
              if (v === "custom") reloadCustomSounds();
              playMoveSound("move", v);
              setTimeout(() => playMoveSound("capture", v), 320);
              setTimeout(() => playMoveSound("check", v), 700);
            }}
            columns="grid-cols-[repeat(auto-fill,minmax(8.75rem,1fr))]"
            render={(v) => (
              <span>
                <span className="flex items-center gap-1.5">
                  <Volume2 aria-hidden className="size-4 text-ink-soft" />
                  {SOUND[v].name}
                </span>
                <span className="block text-caption font-normal text-ink-soft">{SOUND[v].hint}</span>
              </span>
            )}
          />
          <div className="mt-3 flex flex-wrap items-center gap-1.5" role="group" aria-label="Preview sounds">
            <span className="mr-1 text-caption text-ink-soft">Test:</span>
            {(
              [
                ["move", "Move"],
                ["capture", "Capture"],
                ["castle", "Castle"],
                ["check", "Check"],
                ["correct", "Solved"],
                ["wrong", "Wrong"],
              ] as [SoundEvent, string][]
            ).map(([ev, label]) => (
              <button
                key={ev}
                type="button"
                onClick={() => playSound(ev, style)}
                className="inline-flex h-8 items-center rounded-control border border-line bg-surface px-2.5 text-caption font-semibold text-ink-soft transition-colors hover:border-line-strong hover:text-ink"
              >
                {label}
              </button>
            ))}
          </div>
          <label className="mt-3 flex max-w-md items-center gap-3 text-small">
            <span className="w-16 shrink-0 font-semibold">Volume</span>
            <input
              type="range"
              min={0}
              max={100}
              step={5}
              value={volume}
              onChange={(e) => setVolume(Number(e.target.value))}
              // Hear the new level when you let go.
              onPointerUp={() => playMoveSound("move", style)}
              onKeyUp={() => playMoveSound("move", style)}
              className="h-6 min-w-0 flex-1 accent-[var(--brass)]"
            />
            <span className="tabular w-10 shrink-0 text-right text-ink-soft">{volume}%</span>
          </label>
          <div className="mt-2 border-y border-line">
            <Switch checked={sound} onChange={setSound} label="Play board and feedback sounds" hint="Moves, captures, castling, checks, and gentle solved/wrong cues" />
          </div>
        </div>
      </div>
      <div aria-hidden className="w-full max-w-[380px] lg:sticky lg:top-6 lg:self-start">
        <Board fen="r1bq1rk1/pppp1ppp/2n2n2/2b1p3/2B1P3/2NP1N2/PPP2PPP/R1BQK2R w KQ - 5 6" lastMove={["e8", "g8"]} />
        <p className="mt-2 text-caption text-ink-soft">This is how boards look everywhere in the app. Board size applies to full screens, not this preview.</p>
      </div>
    </div>
  );
}

function ThemeFieldset() {
  const [theme, setTheme] = useTheme();
  return (
    <fieldset>
      <legend className={FIELD_LABEL}>Theme</legend>
      <div className="mt-2 grid grid-cols-3 gap-2">
        {THEME_OPTIONS.map((opt) => (
          <label
            key={opt.value}
            className={`flex min-h-11 cursor-pointer items-center justify-center rounded-control border px-3 py-2 text-small font-semibold transition-colors has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-brass ${
              theme === opt.value ? "border-brass bg-surface font-semibold text-ink shadow-[var(--shadow-xs)]" : "border-line bg-surface text-ink-soft hover:border-line-strong hover:text-ink"
            }`}
          >
            <input type="radio" name="theme" value={opt.value} checked={theme === opt.value} onChange={() => setTheme(opt.value)} className="sr-only" />
            {opt.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

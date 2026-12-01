# Design direction

Working name: **Bastion** — in chess, a strong square where a piece can settle and can't be chased away. That's what this app wants to be for the player: a safe, steady place to get better. (Placeholder; easy to rename.)

## Where the look comes from

The visual language comes from a real chess club, not from software:

- **The roll-up tournament board.** Green and buff vinyl, coordinates printed in the border. Our board is framed the same way: a deep green frame with printed coordinates outside the squares. This frame is the one memorable element of the app.
- **The brass chess clock.** Brass is the single accent. It marks what matters right now: the primary action, the last move, coach arrows, key moments.
- **The scoresheet.** Moves are written like a scoresheet: tabular figures, figurine notation using the same piece set as the board.
- **Club-room ink.** Text is a deep bottle green, not black or grey.

The mood is a quiet study table: calm, unhurried, encouraging. Never a trading terminal, never a game show.

## Palette

| Token | Light | Dark | Use |
|---|---|---|---|
| `paper` | `#EDF0EC` | `#0E1C15` | App background |
| `surface` | `#F8FAF7` | `#182D23` | Panels that sit above the paper |
| `ink` | `#1C3327` | `#E4ECE6` | Text, icons, primary strokes |
| `ink-soft` | `#4D6357` | `#A3B9AC` | Secondary text |
| `line` | `#D2DAD3` | `#2B4839` | Hairlines and borders |
| `brass` | `#B9861F` | `#D7A646` | The only accent |
| `square-light` | `#E5DFC6` | `#C3BEA4` | Board, buff squares |
| `square-dark` | `#5F8B72` | `#4C7860` | Board, green squares |
| `frame` | `#1F4232` | `#1C3A2B` | Board frame |

Move-quality colours are separate from the accent and always come with an icon and a word: good `#3D7A57`, inaccuracy `#B98A1F`, mistake `#C0603F`, blunder `#A23A4E`.

## Type

- **Geist** for everything that is read as words: menus, headings, names, lessons. (Since 23 November 2026, at the owner's request. Before that the default was Young Serif for headings and Atkinson Hyperlegible Next for text; both can still be chosen in Settings.)
- **JetBrains Mono** for everything that is read as chess: moves, clocks, evaluations, ratings beside a name, the board's letters and numbers. Its digits are all one width, so a running clock and a column of moves don't shift. Ligatures are off ("0-0" stays as typed), and it is sized by its small letters (`font-size-adjust`) so that it sits level with Geist beside it. The class is `chess-mono`.
- **Young Serif** for headings and the board coordinates. Chunky, warm, bookish — the voice of an old chess primer, friendly rather than formal. One weight; size and spacing carry hierarchy.
- **Atkinson Hyperlegible Next** for everything else. Built for legibility, which matters for a tool aimed at newer players. Tabular figures for moves, ratings and clocks.
- Scale (rem): 0.8125 · 0.9375 · 1.0625 (body) · 1.25 · 1.5625 · 2 · 2.75. Body line-height 1.55; headings 1.15.
- Sentence case everywhere. No all-caps labels, no eyebrow text above headings.

## Layout

- Desktop: a quiet navigation rail on the left (same paper colour, no border); content to the right. The board is always the largest element on a screen that has one, with its explanation in a column beside it.
- Phone: board on top, content below, five-item tab bar at the bottom.
- Content is left-aligned. Line length under 70 characters for any explanation.
- Spacing on a 4px base; generous outer margins. Radius is small and varies by role: 6px for controls, 10px for panels, 2px for the board frame.

## Principles

1. **The board talks.** Explanations point at squares with brass arrows and highlights rather than describing them in prose.
2. **Words before numbers.** "You're a little better" comes first; centipawns only in Detailed mode.
3. **One next step.** Every screen has one obvious action, in brass. Everything else is quieter.
4. **Encourage.** Lead with what went right. Mistakes are things to try again, not red alarms.
5. **Vary the form.** Different content gets different shapes — a step list, a strip of squares, a scoresheet row — not a grid of identical cards.

## What we are avoiding

The stock component-library look; dashboards of equal rounded cards with soft grey shadows; gradient washes; cream backgrounds with terracotta accents; near-black with neon accents; all-caps eyebrow labels; arrows appended to button text; decorative motion. Chess.com's exact green/cream board colours (ours are bluer and greyer, so it doesn't read as a copy).

## How this was decided

First draft was a cool slate-blue interface with brass. On review it was generic: it could have been any productivity app. The revision ties every choice to a chess-club object (roll-up board, brass clock, scoresheet), which makes the look specific to this product. Display face candidates Fraunces and Instrument Serif were rejected as overused; Young Serif was chosen for warmth and character.

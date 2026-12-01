# Bastion

**A local-first, open-source chess trainer, game reviewer, opening repertoire builder, and 20M-game study suite — running on your own hardware with zero accounts, zero subscriptions, and complete privacy.**

[![License: GPL v3](https://img.shields.io/badge/License-GPLv3-blue.svg)](LICENSE)
![Next.js 16](https://img.shields.io/badge/Next.js-16-black)
![Rust Engine](https://img.shields.io/badge/Database%20Engine-Rust-orange)
![Local-First](https://img.shields.io/badge/Storage-SQLite%20(Local)-2f6f4e)

---

## TL;DR

**Bastion** combines everything a chess player usually splits across 5 paid subscriptions into one fast, private, self-hosted web app:

- **Post-game loop:** Auto-syncs your Chess.com & Lichess games, analyzes them locally with Stockfish, explains your mistakes in plain English, and turns them into spaced-repetition drills.
- **Structured curriculum:** 484 engine-validated lessons (198 openings across 1,420 chapters, 42 checkmates, 61 tactics, 91 middlegame concepts, 86 endgames) + 205 annotated classic games.
- **Grows with you:** **Learner mode (`<1200`)** keeps menus calm and focused; **Advanced mode (`1200+`)** unlocks the full Repertoire tree, Opponent Prep, 20M-game Rust Reference Databases, and deep analysis.
- **Runs anywhere:** Use locally on `localhost:3000`, or self-host 24/7 on a home Linux server behind Tailscale HTTPS and install it as a native-feeling PWA on Android and desktop.

---

## Features

### 1. Daily Workbench & Roadmap
- **Today:** Adapts to your time budget (`15` / `30` / `45` min) with a calm daily queue — new games to review, mistake & opening cards due, weak-theme puzzles, next lesson, and a weekly training streak.
- **Road to 2000:** Five structured rating milestones (`700 → 2000` plus `2000+`), tracking checklists, practical skill tests (timed checkmates, piece-safety tests, calculation rounds), and curated free & paid study resources.
- **Pinned Favorites:** Star any screen in the left menu (or configure in **Settings → Left menu favorites**) to pin your most-used tools into a collapsible **Favorites** dropdown at the top.

### 2. Automatic Game Review & Personal Insights
- **Chess.com & Lichess sync:** Imports public games automatically and analyzes them in the background with your chosen Stockfish engine.
- **Plain-English Game Review:** Explains *why* a move was a blunder, what tactic it allowed, and lets you replay the better move — plus an optional **"Your own look first"** mode before showing engine arrows.
- **Mistake & Punish Cards:** Missed tactics and blunders from your games become FSRS spaced-repetition cards; unpunished opponent blunders become "Punish their mistakes" drills.
- **Insights & Habits:** Accuracy trends, results by color/time control, mistake breakdown by game phase, opening win rates, clock usage, and tilt/streak patterns.

### 3. Curriculum & Interactive Lessons
- **Openings (198 lessons, 1,420 chapters):** Main lines, sidelines, 55 gambits, and 44 traps — every line validated against Stockfish, complete with statistics, model games, and printable prep sheets.
- **Checkmates, Tactics, Strategy & Endgames:** 42 checkmate patterns, 61 tactical motifs, 91 middlegame lessons, and 86 tablebase/engine-verified endgame exercises.
- **205 Famous Games:** Move-by-move annotated classics with historical context.
- **My Courses:** Turn your own annotated PGNs or personally owned chess books/video courses into interactive lessons stored strictly in your local `data/courses/` folder.

### 4. Training, Puzzles & Human-Like Play
- **Offline Puzzles:** Import the entire 6.2M-puzzle Lichess database (CC0) with rating-matched mixes weighted toward your weak themes, themed sets, opening-specific puzzles, Streak, Timed Rush, and daily puzzles.
- **Habit Drills:** Blunder Check, Calculation (visualization), Spot the Mistake, Which Move Is Better, and Board Vision.
- **Practice Games & Sparring:** Play against Stockfish or **Maia-3** (human-like moves calibrated to any rating), with an optional blunder safety gate and "Play it out" endgame/advantage sparring positions.

### 5. Repertoire, Analysis & 20M-Game Rust Database
- **Opening Repertoire:** Build White and Black move trees from lessons, PGNs, Polyglot books, or your own games; drill with FSRS spaced repetition; inspect coverage, leaks, and opponent prep.
- **Analysis Board:** Multi-PV Stockfish (browser WASM, native local, or remote over WebSocket), evaluation graph, threat indicator, variations, annotations, engine-vs-engine matches, Polyglot book moves, Maia-3 human moves, and Syzygy tablebases.
- **Rust Reference Database Engine (`engine/`):** Imports multi-gigabyte PGN archives (20M+ games) with sub-second position, opening-tree, player, material, and tournament cross-table search — plus **Guess the Move** through master games in your openings.
- **Watch & Optional AI Coach:** Follow live tournaments, curated chess channels, and chess news. Optionally bring your own Gemini or Claude API key for a board-aware AI coach (never called unless you ask).

---

## Quick Start

### Prerequisites
- **[Node.js 22+](https://nodejs.org/)**
- **[Rust (`cargo`)](https://rustup.rs/)** — required once to compile the local Rust reference-database engine.

### Install & Run

```bash
git clone https://github.com/kr40/bastion.git
cd bastion
npm install
npm run build
npm start
```

Open **`http://localhost:3000`** — Bastion launches a guided first-run wizard tailored to your rating (Learner `<1200` or Advanced `1200+`) and walks you through connecting accounts, setting up your repertoire, and adding any optional extras below.

*(For development with hot reload, use `npm run dev` instead of `npm run build && npm start`.)*

---

## Optional Power-Ups

Bastion works immediately out of the box with built-in browser Stockfish (depth 18), starter puzzles, and online 7-piece tablebases. Everything below is optional and configurable directly from **Settings** or **`/welcome?step=tools`**:

| Add-on | What it unlocks | How to get it |
|---|---|---|
| **Native Stockfish** | Fast, deep game reviews & multi-core analysis | Download from [stockfishchess.org/download](https://stockfishchess.org/download/) and add in **Settings → Engine** (or run `npm run setup -- --stockfish`). |
| **Syzygy Tablebases** | Instant `<1 ms` offline 3–5 piece endgame verdicts | Run `npm run tablebases -- --small` (3–4 pieces, ~4 MB) or `npm run tablebases` (3–5 pieces, ~940 MB), or click download in `/welcome?step=tools`. |
| **Lichess 6.2M Puzzles** | Full offline puzzle bank across 73 themes & openings | Download `lichess_db_puzzle.csv.zst` (~310 MB) from [database.lichess.org/#puzzles](https://database.lichess.org/#puzzles) into `data-src/puzzles/`, then run `npm run puzzles:import`. |
| **Reference Databases** | Local master explorer, player lookup & Guess the Move | Download PGNs from [Lumbra's Gigabase](https://lumbrasgigabase.com/) or [Lichess Database](https://database.lichess.org/) and import via **Databases → Add a database**. |
| **Polyglot Books (`.bin`)** | Instant book moves & realistic practice openings | Grab free `.bin` books from [ChrisWhittington/polyglot-books](https://github.com/ChrisWhittington/polyglot-books) and link in **Settings → Opening books**. |
| **Maia-3 Opponent** | Human-like move predictions at any ELO | Install [CSSLab/maia-chess](https://github.com/CSSLab/maia-chess) locally (CPU works for 5M/23M) or serve `scripts/maia-server.py --http` from a GPU PC over Tailscale. |
| **AI Coach & APIs** | Board-aware AI coach, rating-filtered Lichess explorer | Bring your own keys in **Settings**: [Gemini](https://aistudio.google.com/apikey), [Claude](https://console.anthropic.com/), [Lichess token](https://lichess.org/account/oauth/token). |

---

## Self-Hosting 24/7 & Remote Compute

Bastion is built to run 24/7 on a spare Linux machine (Ubuntu/Debian/Raspberry Pi) behind **Tailscale Serve**, giving you private automatic HTTPS across your phone, laptop, and desktop with zero public port exposure — plus installable PWA support on Android and desktop browsers.

- **24/7 Linux + Tailscale + PWA + Desktop GPU offload guide:** [docs/SELF-HOSTING.md](docs/SELF-HOSTING.md)
- **Standalone remote UCI engine bridge (`engine-bridge/`):** [docs/ENGINE-SERVER.md](docs/ENGINE-SERVER.md)
- **Design principles:** [docs/DESIGN.md](docs/DESIGN.md)

---

## Privacy & Local-First Data

- **Everything stays on your machine** inside `data/` (`data/bastion.db`, `data/refdb/`, `data/syzygy/`, `data/courses/`, `data/photos/`), which is git-ignored.
- **No accounts, no telemetry, no cloud sync.** Network calls only occur for features you actively use (fetching public Chess.com/Lichess games, online 6–7 piece tablebase lookups, live broadcasts, or asking your own AI coach).
- **Safe backups:** Download a portable JSON backup anytime from **Settings → Your data**. API keys, tokens, and machine-specific file paths are excluded from backups automatically.

---

## Tech Stack & Commands

- **Frontend / App:** Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4, `chessground`, `chessops`, `ts-fsrs`
- **Storage:** SQLite via Drizzle ORM & `@libsql/client`
- **Database Engine:** Rust (`engine/`) using `shakmaty`, `shakmaty-syzygy`, `pgn-reader`, `rusqlite`, `memmap2`

| Command | Description |
|---|---|
| `npm run setup` | Check Node/Rust prerequisites, install deps, build the Rust engine, and initialize SQLite |
| `npm run build` / `npm start` | Production build & start (use `npm run start:local` to bind `127.0.0.1` only) |
| `npm run dev` | Local development server with hot reload |
| `npm test` | Run the full Vitest test suite (`1,000+` tests) |
| `npm run lint` | Run ESLint across `src/` |
| `npm run engine:build` / `npm run engine:test` | Build or test the Rust reference-database engine |
| `npm run validate:lessons` | Validate every lesson and endgame line against Stockfish/tablebases |
| `npm run puzzles:import` | Import `data-src/puzzles/lichess_db_puzzle.csv.zst` into SQLite |
| `npm run tablebases` | Download 3–5 piece Syzygy tables (`-- --small` for 3–4 pieces) |

---

## License & Legal

Bastion is licensed under the **GNU General Public License v3.0 or later (`GPL-3.0-or-later`)** — see [LICENSE](LICENSE).

For full attribution of bundled libraries, Lichess piece sets & sound packs (including non-commercial-only artwork notices), and third-party API terms, see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

*Bastion is an independent open-source project and is not affiliated with, sponsored by, or endorsed by Chess.com or Lichess.*

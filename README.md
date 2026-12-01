# Bastion

**Your calm, free, open-source chess coach — running privately on your own computer.**

[![License: GPL v3](https://img.shields.io/badge/License-GPLv3-blue.svg)](LICENSE)
![Next.js 16](https://img.shields.io/badge/Next.js-16-black)
![Rust Engine](https://img.shields.io/badge/Database%20Engine-Rust-orange)
![100% Local](https://img.shields.io/badge/Privacy-100%25%20Local-2f6f4e)

![Bastion — Interactive Italian Game Lesson](docs/images/lesson.png)

## TL;DR

**Bastion** is an all-in-one chess trainer built for beginners and improving players who want to actually understand their games — without subscriptions, accounts, or cluttered menus.

Connect your **Chess.com** or **Lichess** username, and Bastion reviews your games in plain English, turns your mistakes into bite-sized drills, and guides you step by step from the basics to 2000+. Everything stays privately on your own machine.

---

## Built for Beginners First (and Ready When You Level Up)

- **Starts calm, grows with you:** **Learner mode (`<1200`)** keeps the sidebar clean and distraction-free. Whenever you're ready, switch to **1200+ mode** in one click to unlock the opening repertoire tree, opponent prep, and 20M-game master databases.
- **Plain-English game reviews:** Imports your Chess.com and Lichess games, runs Stockfish locally, and explains *why* a move went wrong — then lets you find the better move yourself before revealing the answer.
- **Step-by-step interactive lessons:** Learn by playing moves on the board across **198 openings**, **42 checkmate patterns**, **61 tactical motifs**, **91 middlegame ideas**, **86 endgames**, and **205 classic games** — all verified against Stockfish.
- **A simple daily plan:** Pick **15, 30, or 45 minutes** on **Today**, and Bastion queues up your new games, mistake drills, weak-theme puzzles, and next lesson.
- **Road to 2000:** Five clear milestones with practical skill tests (timed checkmates, blunder checks, calculation drills) so you always know what to work on next.

![Bastion — Plain-English Game Review](docs/images/review.png)

---

## Quick Start

Requires **[Node.js 22+](https://nodejs.org/)** and **[Rust (`cargo`)](https://rustup.rs/)** *(needed once to build the native reference-database engine)*.

```bash
git clone https://github.com/kr40/bastion.git
cd bastion
npm install && npm run build && npm start
```

Open **`http://localhost:3000`**. The first-run setup wizard asks your playing level, lets you connect Chess.com and/or Lichess (and pick or import a PGN repertoire if you're 1200+), and walks through optional tools.

*(For local development with hot reload, run `npm run dev`.)*

---

## Optional Add-Ons & Datasets

Bastion ships with browser Stockfish (depth 18), starter puzzles, and online 7-piece tablebases. Every integration below is optional and configurable from **Settings** or **`/welcome?step=tools`**:

| Add-on | Capability | Setup |
|---|---|---|
| **Native Stockfish** | Multi-core local or remote UCI analysis & faster background game reviews | Install or update in 1 click via **Settings → Updates** (or `npm run updates -- update stockfish`), or point **Settings → Engine** to any UCI binary. |
| **Syzygy Tablebases** | Sub-millisecond offline 3–5 piece endgame verdicts (plus optional remote 6-piece server) | Run `npm run tablebases -- --small` (3–4 pieces, ~4 MB) or `npm run tablebases` (3–5 pieces, ~940 MB), or trigger in `/welcome?step=tools`. |
| **Lichess 6.2M Puzzles** | Full offline puzzle bank indexed across 73 themes & opening tags | Import or refresh in 1 click via **Settings → Updates** (or `npm run updates -- update puzzles`), or manually run `npm run puzzles:import`. |
| **Reference Databases** | Sub-second search across 20M+ master games, opening trees, player pages & Guess the Move | Import PGNs from [Lumbra's Gigabase](https://lumbrasgigabase.com/) or [Lichess Database](https://database.lichess.org/) via **Databases**. Includes a built-in **Lumbra's Gigabase Update Assistant** (detects new releases, extracts `.7z` archives, imports safely, and asks before deleting old databases/files). |
| **Polyglot Books (`.bin`)** | Instant book moves on the analysis board & realistic practice opponents | Download free `.bin` books from [ChrisWhittington/polyglot-books](https://github.com/ChrisWhittington/polyglot-books) and link in **Settings → Opening books**. |
| **Maia-3 Opponent** | Rating-calibrated human move predictions & sparring opponents | Install [CSSLab/maia3](https://github.com/CSSLab/maia3) locally (CPU works for `5M`/`23M`; 1-click updates in **Settings → Updates**) or serve `scripts/maia-server.py --http` on a GPU PC over Tailscale with automatic local fallback. |
| **AI Coach & APIs** | Board-aware AI coach, rating-filtered Lichess Explorer, Watch streams | Bring your own keys in **Settings**: [Gemini](https://aistudio.google.com/apikey), [Claude](https://console.anthropic.com/), [Lichess personal token](https://lichess.org/account/oauth/token), YouTube/Twitch. |

---

## Architecture & Tech Stack

- **Web App:** Next.js 16 (App Router, Cache Components / PPR), React 19, TypeScript, Tailwind CSS 4
- **Chess Core:** `chessground` (board UI), `chessops` (rules, FEN/PGN/SAN), `ts-fsrs` (spaced repetition), `stockfish` WASM + local/remote UCI WebSocket bridge (`engine-bridge/engine-bridge.mjs`)
- **Database:** SQLite via Drizzle ORM & `@libsql/client` (`WAL` mode, sequential `PRAGMA` tuning, local `data/bastion.db`)
- **Rust Reference Engine (`engine/`):** Compiled native helper (`bastion-engine`) using `shakmaty`, `shakmaty-syzygy`, `pgn-reader`, `rusqlite`, and `memmap2` — communicates over newline-delimited JSON on stdin/stdout and searches 20M+ indexed games in well under a second.

### Data Layout (`data/`, git-ignored)

- `data/bastion.db` — SQLite database (games, reviews, FSRS cards, repertoire, puzzle bank, settings)
- `data/engines/` — Auto-managed native Stockfish binaries installed via **Settings → Updates**
- `data/refdb/` — Indexed reference databases built by `bastion-engine`
- `data/syzygy/` — Local Syzygy `.rtbw`/`.rtbz` endgame tables
- `data/courses/` — User-imported PGN/book courses (`npm run course:import`)
- `data/photos/` — Cached player portraits

---

## Commands & Environment Variables

| Command | Description |
|---|---|
| `npm run setup` | Check Node/Rust prerequisites, install deps, build `bastion-engine`, and initialize SQLite |
| `npm run build` / `npm start` | Production build & start (use `npm run start:local` to bind `127.0.0.1` only) |
| `npm run dev` | Local development server with hot reload |
| `npm test` | Run the Vitest suite (`1,009` tests across chess logic, lessons, bridge, updates, and SQLite) |
| `npm run lint` | Run ESLint across `src/` |
| `npm run engine:build` / `npm run engine:test` | Build or test the Rust reference-database engine |
| `npm run validate:lessons` | Validate every lesson and endgame against Stockfish and tablebases |
| `npm run puzzles:import` | Import `data-src/puzzles/lichess_db_puzzle.csv.zst` into SQLite |
| `npm run tablebases` | Download 3–5 piece Syzygy tables (`-- --small` for 3–4 pieces) |
| `npm run updates` | Check or run 1-click updates for Stockfish, Maia-3, Lichess puzzles, or Gigabase from the terminal |
| `npm run db:generate` / `npm run db:migrate` | Generate or apply Drizzle SQLite migrations |

Optional environment variables (see [.env.example](.env.example)):

- `BASTION_DATA_DIR` — store `data/` outside the repository checkout
- `DATABASE_URL` — explicit SQLite file path override
- `BASTION_BRIDGE_PORT` — pin a fixed port (e.g. `8765`) for the local UCI WebSocket bridge behind `tailscale serve`
- `BASTION_SYZYGY_DIR`, `BASTION_MAIA_PYTHON`, `BASTION_ENGINE_BIN`, `BASTION_REFDB_DIR` — explicit path overrides

---

## Self-Hosting 24/7 & Remote Compute

Bastion is designed to run 24/7 on a spare Linux machine behind **Tailscale Serve**, giving you private automatic HTTPS/WSS across phone and desktop with installable PWA support (`src/app/manifest.ts`) and optional desktop GPU/Stockfish offloading:

- **24/7 Linux + `systemd` + Tailscale Serve + Automated GitHub Updates Guide:** [docs/SELF-HOSTING.md](docs/SELF-HOSTING.md) (`deploy/bastion.service`, `deploy/auto-update.sh`, `deploy/bastion-update.timer`)
- **Standalone Remote UCI Engine Bridge (`engine-bridge/`):** [docs/ENGINE-SERVER.md](docs/ENGINE-SERVER.md)
- **Design Principles:** [docs/DESIGN.md](docs/DESIGN.md)

---

## Privacy & Backups

- **No accounts, no cloud, no telemetry.** Network calls only occur for features you trigger (public Chess.com/Lichess game sync, online 6–7 piece tablebases, live broadcasts, or your own BYOK AI coach).
- **Same-origin CSRF guard:** `src/proxy.ts` enforces same-origin checks on all mutating `/api/*` requests (with `x-forwarded-host` support for Tailscale Serve).
- **Portable backups:** Export/restore JSON backups anytime in **Settings → Your data**. API keys, tokens, and machine-specific file paths (`LOCAL_SETTINGS`) are automatically excluded.

---

## License & Credits

Bastion is free and open-source software licensed under the **GNU General Public License v3.0 or later (`GPL-3.0-or-later`)** — see [LICENSE](LICENSE).

For full attribution of Chessground, Chessops, Stockfish, `shakmaty`, Lichess piece sets & sound packs (including non-commercial artwork license notices), and third-party API terms, see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

*Bastion is an independent open-source project and is not affiliated with, sponsored by, or endorsed by Chess.com or Lichess.*

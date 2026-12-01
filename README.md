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

## Get Started (3 Steps)

You'll need **[Node.js 22+](https://nodejs.org/)** and **[Rust](https://rustup.rs/)** *(needed once to build the fast local database engine)*.

```bash
git clone https://github.com/kr40/bastion.git
cd bastion
npm install && npm run build && npm start
```

Open **`http://localhost:3000`** in your browser. The quick setup wizard will ask your experience level, let you connect Chess.com or Lichess, and walk you through any optional add-ons.

*(Developing locally? Use `npm run dev` instead of `npm run build && npm start`.)*

---

## Optional Add-Ons

Bastion works right out of the box with built-in Stockfish, starter puzzles, and online endgame tablebases. Whenever you want more, everything below can be added right from **Settings** or **`/welcome?step=tools`**:

<details>
<summary><strong>Engines, 6.2M offline puzzles, tablebases, books, Maia-3, and AI coach</strong></summary>

| Add-on | Why you might want it | Where to get it |
|---|---|---|
| **Native Stockfish** | Faster, deeper game reviews on your CPU | [stockfishchess.org/download](https://stockfishchess.org/download/) → add in **Settings → Engine** |
| **Syzygy Tablebases** | Instant offline 3–5 piece endgame verdicts | `npm run tablebases -- --small` (4 MB) or `npm run tablebases` (940 MB), or one-click in `/welcome?step=tools` |
| **6.2M Lichess Puzzles** | Huge offline bank by theme & opening | Download `lichess_db_puzzle.csv.zst` from [database.lichess.org/#puzzles](https://database.lichess.org/#puzzles) into `data-src/puzzles/` → `npm run puzzles:import` |
| **Master Game Databases** | Search 20M+ games in `<1s` with Rust | Download PGNs from [Lumbra's Gigabase](https://lumbrasgigabase.com/) or [Lichess Database](https://database.lichess.org/) → import in **Databases** |
| **Polyglot Books (`.bin`)** | Opening book moves & realistic practice bots | Free books at [ChrisWhittington/polyglot-books](https://github.com/ChrisWhittington/polyglot-books) → link in **Settings → Opening books** |
| **Maia-3 Opponent** | Play against human-like bots at any rating | [CSSLab/maia-chess](https://github.com/CSSLab/maia-chess) (local CPU or remote GPU via `scripts/maia-server.py --http`) |
| **AI Coach & Explorer** | Optional board-aware coach & rating stats | Bring your own key in **Settings**: [Gemini](https://aistudio.google.com/apikey), [Claude](https://console.anthropic.com/), or [Lichess token](https://lichess.org/account/oauth/token) |

</details>

---

## Run 24/7 on a Home Server + Phone PWA

Want Bastion on your phone and desktop anytime? Host it privately on a spare Linux laptop, mini-PC, or Raspberry Pi behind **Tailscale Serve** (automatic private HTTPS + installable Android/desktop PWA, with optional desktop GPU/Stockfish offload):

- **24/7 Linux + Tailscale + PWA Guide:** [docs/SELF-HOSTING.md](docs/SELF-HOSTING.md)
- **Remote UCI Engine Bridge:** [docs/ENGINE-SERVER.md](docs/ENGINE-SERVER.md)
- **Design Principles:** [docs/DESIGN.md](docs/DESIGN.md)

---

## Privacy & Local Data

- **No accounts, no cloud, no telemetry.** Your games, reviews, puzzles, and progress live in one local SQLite folder (`data/`), completely ignored by Git.
- **Portable backups:** Export or restore a backup anytime in **Settings → Your data** (API keys and local file paths are excluded automatically).

---

## License & Credits

Bastion is free and open-source software licensed under the **GNU General Public License v3.0 or later (`GPL-3.0-or-later`)** — see [LICENSE](LICENSE).

For full attribution of Chessground, Chessops, Stockfish, Lichess piece sets & sound packs, and third-party APIs, see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

*Bastion is an independent open-source project and is not affiliated with, sponsored by, or endorsed by Chess.com or Lichess.*

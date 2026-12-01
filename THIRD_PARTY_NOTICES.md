# Third-Party Notices & Attributions

Bastion's source code is licensed under the **GNU General Public License v3.0 or later (`GPL-3.0-or-later`)** — see [LICENSE](LICENSE).

Bastion is an independent open-source project and is **not affiliated with, sponsored by, or endorsed by Chess.com or Lichess**.

---

## Core Open-Source Libraries & Engines

| Component | Author / Project | License |
|---|---|---|
| [chessground](https://github.com/lichess-org/chessground) | Lichess | GPL-3.0 |
| [chessops](https://github.com/lichess-org/chessops) | Niklas Fiekas / Lichess | GPL-3.0-or-later |
| [Stockfish](https://stockfishchess.org/) (`stockfish` npm build) | The Stockfish developers | GPL-3.0 |
| [shakmaty](https://github.com/niklasf/shakmaty) & [shakmaty-syzygy](https://github.com/niklasf/shakmaty) | Niklas Fiekas | GPL-3.0-or-later |
| [pgn-reader](https://github.com/niklasf/rust-pgn-reader) | Niklas Fiekas | Apache-2.0 / MIT |
| [ts-fsrs](https://github.com/open-spaced-repetition/ts-fsrs) | Open Spaced Repetition | MIT |
| [Next.js](https://nextjs.org/), [React](https://react.dev/), [Tailwind CSS](https://tailwindcss.com/), [Drizzle ORM](https://orm.drizzle.team/), [Lucide Icons](https://lucide.dev/) | Respective authors | MIT / ISC |

---

## Bundled Art & Audio Assets (from `lichess-org/lila`)

### Piece Sets (`public/pieces/`)
Piece SVGs in `public/pieces/` are taken unmodified from [lichess-org/lila](https://github.com/lichess-org/lila/tree/master/public/piece) and retain their individual upstream licenses, documented in full in [public/pieces/LICENSES.md](public/pieces/LICENSES.md):

- **GPL / AGPL / Permissive open-source sets:** `cburnett` (GPLv2+), `merida` (GPLv2+), `mpchess` (GPLv3+), `chessnut` (Apache-2.0), `fantasy` (MIT), `celtic` (MIT), `pixel` (AGPLv3+), `governor` (AGPLv3+), `kosal` (AGPLv3+).
- **Non-commercial-only sets (separate asset licenses, NOT under GPL-3.0):** `alpha` (free for personal non-commercial use), `staunty`, `maestro`, `cardinal`, `california`, `gioco`, `tatiana`, `fresca`, `dubrovny`, `caliente`, `horsey` (CC BY-NC-SA 4.0). Just like `lichess-org/lila`, these artwork files keep their original non-commercial licenses; remove them before any commercial redistribution.

### Audio (`public/sounds/`)
- **Synthesized sound themes** (`Club wood`, `Maple`, `Felt`, `Glass`, `Digital`) are generated locally in the browser via the Web Audio API with no external audio files.
- **Recorded SFX pack** (`public/sounds/sfx/*.mp3`) is by [Enigmahack](https://github.com/Enigmahack), taken unmodified from `lichess-org/lila`, licensed under **AGPLv3+** (see [public/sounds/LICENSES.md](public/sounds/LICENSES.md)), combined with Bastion under Section 13 of the GNU GPLv3 / AGPLv3.

---

## External APIs & Optional User-Downloaded Datasets

None of the datasets below are bundled in this repository; users fetch them directly from their respective providers if desired:

- **Chess.com Published-Data API (`api.chess.com/pub/`):** Accessed read-only for public game archives, ratings, and daily puzzles with an identifying `User-Agent` header (`Bastion/1.0 (+https://github.com/kr40/bastion)`). Bastion never bundles Chess.com boards, piece sets, sounds, or proprietary branding.
- **Lichess Open API, Opening Explorer & Online Tablebase:** Accessed politely with caching and rate-limit respect (`Bastion/1.0 (+https://github.com/kr40/bastion)`).
- **Lichess Puzzle Database:** Licensed under [CC0 (Public Domain)](https://database.lichess.org/#puzzles).
- **Syzygy Endgame Tablebases:** Created by Ronald de Man; 3–5 piece tables are public domain and hosted by Lichess.
- **Polyglot Opening Books:** Optional `.bin` books downloaded by the user (e.g. [ChrisWhittington/polyglot-books](https://github.com/ChrisWhittington/polyglot-books)).
- **Maia-3:** Optional human-like chess model by [CSSLab](https://github.com/CSSLab/maia-chess), installed and run locally or on the user's own hardware.
- **User-Imported Courses & Books:** Any books or video courses imported via `npm run course:import` remain strictly in the git-ignored `data/courses/` directory on the user's own machine.

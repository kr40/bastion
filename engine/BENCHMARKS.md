# Engine benchmarks

Recorded with `npm run engine:bench`. The phase 8 targets for Lumbra's Gigabase (about 13 million games): import under 20 minutes, under 6 GB on disk, any header search's first page under 0.25 s.

The Gigabase itself hasn't been downloaded yet, so the first run below uses 13 million synthetic games written by `bastion-engine gen`: master-database-shaped headers (400,000 players, events, ratings, dates), openings that share their first moves, then legal but arbitrary moves (30 to 140 half-moves). Real games are a little longer, so expect reading and the tree to take somewhat longer on the real file. Rerun with `npm run engine:bench -- <the Gigabase .pgn files>` once it's downloaded.

## 2026-11-21: 13,000,000 synthetic games (4 files, 8.87 GB of PGN)

24 logical cores, 23 import workers, 68 GB RAM, Windows 11.

| | |
|---|---|
| Games | 13,000,000 |
| PGN read | 8.87 GB |
| On disk | 3.67 GB |
| Import, total | 225.4 s (57,688 games a second) |
| indexing | 162.7 s |
| reading | 28.9 s |
| tree | 33.7 s |

| Query (first page of 50, or the count) | ms |
|---|---|
| newest games, no filter | 2.5 |
| page 200, no filter | 62.9 |
| player starts with 'Kumar' | 12.9 |
| player contains 'ova' | 24.8 |
| white 'Smith, AA' vs black 'Petrov' | 6.5 |
| ECO B90-B99, newest | 11.1 |
| both 2600+, 2000-2010, by average rating | 2.6 |
| event contains 'Open 12', decisive, 40+ moves | 11.8 |
| sort by white rating, no filter | 1.8 |
| count, ECO B9x | 377.1 |
| tree: start position | 0.3 |
| tree: after 1.e4 | 0.1 |

Before the search planner (same data), the busiest searches took 0.4 to 1.9 s: "player starts with Kumar" 911 ms, "player contains ova" 1,877 ms, "event contains Open 12, decisive, 40+ moves" 1,119 ms, "ECO B90-B99" 387 ms. The count is shown after the first page, separately.

## 2026-11-21: phase 9, the same 13,000,000 synthetic games, new move format

Moves are now stored the way SCID stores them (a piece number and a move code per byte), so replaying a game needs no legal-move generation: replaying every game in the database takes 1.2 s on 23 threads (25 ns a move), against 38 s with the phase 8 format. Each game also has a 32-byte signature (home-pawn order, final material) that rules most games out of a position search without replaying them.

| | |
|---|---|
| Games | 13,000,000 |
| On disk | 4.24 GB |
| Import, total | 212 s |
| indexing | 164.0 s |
| reading | 26.1 s |
| tree | 21.8 s |

Phase 9 targets: an exact position search instant within the first 15 moves and under 3 s anywhere; a material search under 5 s.

| Search | ms | Matches |
|---|---|---|
| position: start (strongest 50) | 2805 | 13000000 |
| position: after 2 moves (strongest 50) | 151.4 | 171502 |
| position: move 6 of a game | 213.2 | 9 |
| position: move 20 of a game (full scan) | 98.1 | 1 |
| material: rook endings, 4+ moves | 615.2 | 1681 |
| material: queens off for 10+ moves | 1170.6 | 2904889 |
| material: bishop vs knight, either side | 639.2 | 2957 |
| partial: white knight d4, black knight f6 | 1734.5 | 220903 |
| report: after 2 moves | 454.6 | 171408 |

The start position took 2.8 s here only because the rating order of all games was built on that first search; it is now built during the import.

# bastion-engine

The reference-database engine behind Games → Databases: imports PGN collections of millions of games, searches them by header, and serves the opening tree. Written in Rust; the app starts it as a helper process.

```bash
npm run engine:build   # cargo build --release (also run by npm run dev and npm run build)
npm run engine:test    # unit tests
npm run engine:bench -- D:\Chess\Gigabase\*.pgn   # time an import and typical searches, recorded in BENCHMARKS.md
```

## Storage

Everything lives under `data/refdb/` (git-ignored, backed up as files):

- `catalog.json`: the list of databases, their source files and import progress.
- `db-<id>/games.sqlite`: one row per game (player, event and site ids, ratings, date, ECO, result, length, flags, where its moves start), the names tables, counts used to plan searches, and the import's resume point.
- `db-<id>/moves.bin`: every game's main line, one byte per move (two for a diagonal queen move): which of the side's pieces moves and how, after SCID's format, so games replay without legal-move generation.
- `db-<id>/sig.bin`: a 32-byte signature per game (where its moves start, length, result, rating, year, the order its home pawns left, final material) that position searches read to skip games.
- `db-<id>/by_elo.bin`: game numbers from the highest average rating down, for "strongest games first".
- `db-<id>/tree.bin`: the opening tree for the first 30 half-moves (moves, results, average rating, last year), 40-byte records sorted by position key, read by binary search on a memory map. On databases over 500,000 games, moves played only once are left out.

## Import

One thread reads the PGN in 8 MB blocks cut at game boundaries; worker threads on every core parse and encode; one writer stores games in order and commits every 100,000 games together with the file position, so an import cut off by a restart carries on from there. Duplicates (same players, year, result and moves) are skipped; games from other variants, without moves or with an unreadable start position are skipped and counted; a game with an illegal move is kept up to that move. Headers that aren't UTF-8 are read as Windows-1252. Indexes, search statistics and the tree are built after the games are in.

## Searching

Each search is planned per database: from the stored counts (games per player, event, ECO code, year, rating band, length) the engine estimates how many games match. When many do, it walks the index of the sort column and tests each game, so the first page arrives early; when few do, it starts from the most selective filter's index and sorts the matches.

## Protocol

One JSON object per line on stdin and stdout. Request `{"rid": 1, "op": "search", ...fields}`, reply `{"rid": 1, "ok": true, "result": ...}` or `{"rid": 1, "ok": false, "error": "..."}`. Requests run in parallel. `hello` returns the version and the protocol number, which the app checks at start-up.

| op | fields | result |
|---|---|---|
| `hello` | | `{ version, protocol, workers }` |
| `list` | | databases with status, progress, skipped counts, timings |
| `add` | `path` (a .pgn file or a folder of them), `name?` | `{ id }`; the import starts in the background |
| `cancel`, `resume`, `remove` | `id` | |
| `rename` | `id`, `name` | |
| `search` | filters (see `search.rs`), `sort`, `dir`, `page`, `pageSize` | `{ games, more, ms }` |
| `count` | filters | number of matches |
| `game` | `db`, `id` | `{ headers, moves (SAN), fen }` |
| `headers` | `refs: [[db, id], ...]` | header rows |
| `tree` | `fen`, `db?` | `{ moves: [{ uci, san, white, draws, black }], databases }` |
| `dedupe` | `id` | marks games already in an earlier database; `{ duplicates }` |
| `position` | `fen`, `limit?`, `supersede?` | the reference panel: `{ total, exact, moves, games (with ply) }` |
| `pattern` | `pieces?: [{square, piece}]`, `turn?`, `material?: { lo, hi, pawnDiff, either, minMoves }`, `limit`, `offset` | partial-position and material search |
| `report` | `fen` | the opening report: lines, moves, by year, by rating, players |

## Position search

A game is ruled out from its signature when the position's missing home pawns aren't the first ones the game moved, or (without promotions) when the game ends with more of some piece than the position has. The rest are replayed on every core and stop as soon as the position can no longer occur. For common positions the reference panel visits games in rating order, a wave at a time, and stops once it has the strongest 50. A newer request marked `supersede` stops an older one still running, so stepping through a game never queues searches.

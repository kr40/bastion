//! PGN import: one thread reads the files in large blocks cut at game
//! boundaries, worker threads parse and encode the games on every core, and
//! one writer thread stores them in order. Progress is committed every
//! 100,000 games together with the file position it reached, so an import
//! cut off by a restart carries on from there.

use crate::catalog::{self, Shared, Skipped};
use crate::board::{self, Board};
use crate::encode::game_hash;
use crate::sig::{self, Departures, Sig};
use crate::store::{self, *};
use crossbeam_channel::{bounded, Receiver, Sender};
use pgn_reader::{BufferedReader, Nag, Outcome, RawComment, RawHeader, SanPlus, Skip, Visitor};
use rusqlite::params;
use rustc_hash::{FxHashMap, FxHashSet};
use shakmaty::fen::Fen;
use shakmaty::{CastlingMode, Chess, Color, Position};
use std::collections::BTreeMap;
use std::fs::{File, OpenOptions};
use std::io::{BufWriter, Read, Seek, SeekFrom, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Instant;

const BLOCK: usize = 8 << 20;
const COMMIT_EVERY: u64 = 100_000;
const MAX_PLIES: usize = 1200;

/// Only one import runs at a time; others wait their turn as "queued".
static SLOT: Mutex<()> = Mutex::new(());

pub struct Parsed {
    pub white: String,
    pub black: String,
    pub event: String,
    pub site: String,
    pub round: Option<String>,
    pub white_elo: Option<i64>,
    pub black_elo: Option<i64>,
    pub date: u32,
    pub year: u32,
    pub eco: Option<i64>,
    pub result: u8,
    pub white_title: Option<String>,
    pub black_title: Option<String>,
    pub white_fide: Option<i64>,
    pub black_fide: Option<i64>,
    pub flags: i64,
    pub moves: Vec<u8>,
    pub plies: u16,
    pub departures: u64,
    pub dep_count: u8,
    pub material: [u8; 10],
    pub promoted: bool,
    pub setup: Option<String>,
    pub hash: u64,
}

enum SkipReason {
    NoMoves,
    BadSetup,
    Variant,
}

#[derive(Default)]
struct Headers {
    white: String,
    black: String,
    event: String,
    site: String,
    round: Option<String>,
    white_elo: Option<i64>,
    black_elo: Option<i64>,
    date: String,
    eco: Option<String>,
    result: Option<String>,
    white_title: Option<String>,
    black_title: Option<String>,
    white_fide: Option<i64>,
    black_fide: Option<i64>,
    fen: Option<String>,
    variant: Option<String>,
}

/// Reads one game at a time; most work is resolving each SAN move against the position.
struct GameVisitor {
    h: Headers,
    pos: Chess,
    board: Board,
    deps: Departures,
    plies: usize,
    promoted: bool,
    moves: Vec<u8>,
    flags: i64,
    skip: Option<SkipReason>,
    outcome: Option<Outcome>,
    recoded: bool,
}

impl GameVisitor {
    fn new() -> GameVisitor {
        GameVisitor { h: Headers::default(), pos: Chess::default(), board: Board::start(), deps: Departures::default(), plies: 0, promoted: false, moves: Vec::with_capacity(180), flags: 0, skip: None, outcome: None, recoded: false }
    }
}

/// Header text as UTF-8; files from older programs are often Windows-1252, which is decoded as such.
fn text(v: RawHeader<'_>, recoded: &mut bool) -> String {
    let raw = v.decode();
    match std::str::from_utf8(&raw) {
        Ok(s) => s.trim().to_string(),
        Err(_) => {
            *recoded = true;
            encoding_rs::WINDOWS_1252.decode_without_bom_handling(&raw).0.trim().to_string()
        }
    }
}

/// Whether a comment has anything besides [%...] commands and spaces.
fn has_words(b: &[u8]) -> bool {
    let mut depth = 0usize;
    let mut i = 0;
    while i < b.len() {
        if b[i] == b'[' && b.get(i + 1) == Some(&b'%') {
            depth += 1;
            i += 2;
            continue;
        }
        if b[i] == b']' && depth > 0 {
            depth -= 1;
        } else if depth == 0 && !b[i].is_ascii_whitespace() {
            return true;
        }
        i += 1;
    }
    false
}

fn opt(s: String) -> Option<String> {
    let t = s.trim();
    if t.is_empty() || t == "?" || t == "-" {
        None
    } else {
        Some(t.chars().take(120).collect())
    }
}

fn int(s: &str) -> Option<i64> {
    s.trim().parse::<i64>().ok().filter(|n| *n > 0)
}

impl Visitor for GameVisitor {
    type Result = (Result<Parsed, SkipReason>, bool);

    fn begin_game(&mut self) {
        self.h = Headers::default();
        self.pos = Chess::default();
        self.board = Board::start();
        self.deps = Departures::default();
        self.plies = 0;
        self.promoted = false;
        self.moves.clear();
        self.flags = 0;
        self.skip = None;
        self.outcome = None;
        self.recoded = false;
    }

    fn header(&mut self, key: &[u8], value: RawHeader<'_>) {
        let r = &mut self.recoded;
        match key {
            b"White" => self.h.white = text(value, r),
            b"Black" => self.h.black = text(value, r),
            b"Event" => self.h.event = text(value, r),
            b"Site" => self.h.site = text(value, r),
            b"Round" => self.h.round = opt(text(value, r)),
            b"WhiteElo" => self.h.white_elo = int(&text(value, r)),
            b"BlackElo" => self.h.black_elo = int(&text(value, r)),
            b"Date" => self.h.date = text(value, r),
            b"UTCDate" if self.h.date.is_empty() => self.h.date = text(value, r),
            b"ECO" => self.h.eco = Some(text(value, r)),
            b"Result" => self.h.result = Some(text(value, r)),
            b"WhiteTitle" => self.h.white_title = opt(text(value, r)),
            b"BlackTitle" => self.h.black_title = opt(text(value, r)),
            b"WhiteFideId" => self.h.white_fide = int(&text(value, r)),
            b"BlackFideId" => self.h.black_fide = int(&text(value, r)),
            b"FEN" => self.h.fen = opt(text(value, r)),
            b"Variant" => self.h.variant = opt(text(value, r)),
            _ => {}
        }
    }

    fn end_headers(&mut self) -> Skip {
        if let Some(v) = &self.h.variant {
            let v = v.to_ascii_lowercase();
            if !(v == "standard" || v == "chess" || v == "normal" || v == "from position") {
                self.skip = Some(SkipReason::Variant);
                return Skip(true);
            }
        }
        if let Some(fen) = &self.h.fen {
            match Fen::from_ascii(fen.as_bytes()).ok().and_then(|f| f.into_position::<Chess>(CastlingMode::Standard).ok()) {
                Some(p) => match Board::from_position(&p) {
                    Some(b) => {
                        self.board = b;
                        self.pos = p;
                        self.flags |= FLAG_SETUP;
                    }
                    None => {
                        self.skip = Some(SkipReason::BadSetup);
                        return Skip(true);
                    }
                },
                None => {
                    self.skip = Some(SkipReason::BadSetup);
                    return Skip(true);
                }
            }
        }
        Skip(false)
    }

    fn san(&mut self, san_plus: SanPlus) {
        if self.flags & FLAG_TRUNCATED != 0 || self.plies >= MAX_PLIES {
            return;
        }
        match san_plus.san.to_move(&self.pos) {
            Ok(m) => {
                let mv = board::from_shakmaty(&m);
                self.promoted |= mv.promo != 0;
                self.board.encode(mv, &mut self.moves);
                self.pos.play_unchecked(&m);
                self.plies += 1;
                self.deps.update(self.board.departed());
            }
            Err(_) => self.flags |= FLAG_TRUNCATED,
        }
    }

    fn nag(&mut self, _nag: Nag) {
        self.flags |= FLAG_COMMENTS;
    }

    fn comment(&mut self, comment: RawComment<'_>) {
        // Clock and evaluation commands ({[%clk 0:03:00]}, {[%eval 0.3]}) that online games carry on every move aren't annotations.
        if has_words(comment.as_bytes()) {
            self.flags |= FLAG_COMMENTS;
        }
    }

    fn begin_variation(&mut self) -> Skip {
        self.flags |= FLAG_VARIATIONS;
        Skip(true)
    }

    fn outcome(&mut self, outcome: Option<Outcome>) {
        self.outcome = outcome;
    }

    fn end_game(&mut self) -> Self::Result {
        if let Some(reason) = self.skip.take() {
            return (Err(reason), self.recoded);
        }
        if self.plies == 0 {
            return (Err(SkipReason::NoMoves), self.recoded);
        }
        let h = std::mem::take(&mut self.h);
        let (date, year) = parse_date(&h.date);
        let mut result = h.result.as_deref().map(parse_result).unwrap_or(RESULT_UNKNOWN);
        if result == RESULT_UNKNOWN {
            result = match self.outcome {
                Some(Outcome::Decisive { winner: Color::White }) => RESULT_WHITE,
                Some(Outcome::Decisive { winner: Color::Black }) => RESULT_BLACK,
                Some(Outcome::Draw) => RESULT_DRAW,
                None => RESULT_UNKNOWN,
            };
        }
        let name = |s: String| -> String {
            let t: String = s.split_whitespace().collect::<Vec<_>>().join(" ");
            if t.is_empty() { "?".into() } else { t.chars().take(80).collect() }
        };
        let white = name(h.white);
        let black = name(h.black);
        let moves = std::mem::take(&mut self.moves);
        let deps = std::mem::take(&mut self.deps);
        let hash = game_hash(&white, &black, year, result, &moves, h.fen.as_deref());
        let avg = |x: Option<i64>| x.filter(|e| *e >= 100 && *e <= 3500);
        (
            Ok(Parsed {
                white,
                black,
                event: name(h.event),
                site: name(h.site),
                round: h.round,
                white_elo: avg(h.white_elo),
                black_elo: avg(h.black_elo),
                date,
                year,
                eco: h.eco.as_deref().and_then(parse_eco),
                result,
                white_title: h.white_title.map(|t| t.chars().take(4).collect()),
                black_title: h.black_title.map(|t| t.chars().take(4).collect()),
                white_fide: h.white_fide,
                black_fide: h.black_fide,
                flags: self.flags,
                moves,
                plies: self.plies as u16,
                departures: deps.order,
                dep_count: deps.count,
                material: self.board.material(),
                promoted: self.promoted,
                setup: h.fen,
                hash,
            }),
            self.recoded,
        )
    }
}

struct Chunk {
    seq: u64,
    file: usize,
    end: u64,
    bytes: u64,
    data: Vec<u8>,
}

struct ChunkOut {
    seq: u64,
    file: usize,
    end: u64,
    bytes: u64,
    games: Vec<Parsed>,
    skipped: Skipped,
}

fn parse_chunk(c: Chunk) -> ChunkOut {
    let mut games = Vec::with_capacity(c.data.len() / 900);
    let mut skipped = Skipped::default();
    let mut reader = BufferedReader::new_cursor(&c.data[..]);
    let mut v = GameVisitor::new();
    loop {
        match reader.read_game(&mut v) {
            Ok(Some((res, recoded))) => {
                if recoded {
                    skipped.recoded += 1;
                }
                match res {
                    Ok(p) => {
                        if p.flags & FLAG_TRUNCATED != 0 {
                            skipped.truncated += 1;
                        }
                        games.push(p)
                    }
                    Err(SkipReason::NoMoves) => skipped.no_moves += 1,
                    Err(SkipReason::BadSetup) => skipped.bad_setup += 1,
                    Err(SkipReason::Variant) => skipped.variants += 1,
                }
            }
            Ok(None) => break,
            Err(_) => break,
        }
    }
    ChunkOut { seq: c.seq, file: c.file, end: c.end, bytes: c.bytes, games, skipped }
}

/// The last place in `b` where a new game starts: a blank line followed by a tag.
fn last_boundary(b: &[u8]) -> Option<usize> {
    let mut i = b.len().checked_sub(3)?;
    loop {
        if b[i + 2] == b'[' && b[i + 1] == b'\n' && (b[i] == b'\n' || (b[i] == b'\r' && i > 0 && b[i - 1] == b'\n')) {
            return Some(i + 2);
        }
        if i == 0 {
            return None;
        }
        i -= 1;
    }
}

fn reader_thread(sources: Vec<PathBuf>, start_file: usize, start_off: u64, tx: Sender<Chunk>, cancel: Arc<AtomicBool>) -> std::io::Result<()> {
    let mut seq = 0u64;
    for (fi, path) in sources.iter().enumerate().skip(start_file) {
        let mut f = File::open(path)?;
        let mut pos = if fi == start_file { start_off } else { 0 };
        f.seek(SeekFrom::Start(pos))?;
        let mut carry: Vec<u8> = Vec::new();
        let mut buf = vec![0u8; BLOCK];
        loop {
            if cancel.load(Ordering::Relaxed) {
                return Ok(());
            }
            let n = f.read(&mut buf)?;
            if n == 0 {
                if !carry.is_empty() {
                    let len = carry.len() as u64;
                    pos += len;
                    if tx.send(Chunk { seq, file: fi, end: pos, bytes: len, data: std::mem::take(&mut carry) }).is_err() {
                        return Ok(());
                    }
                    seq += 1;
                }
                // An empty chunk marks the end of a file, so the writer records the next file's start.
                if tx.send(Chunk { seq, file: fi + 1, end: 0, bytes: 0, data: Vec::new() }).is_err() {
                    return Ok(());
                }
                seq += 1;
                break;
            }
            carry.extend_from_slice(&buf[..n]);
            if carry.len() < BLOCK {
                continue;
            }
            if let Some(cut) = last_boundary(&carry) {
                if cut == 0 {
                    continue;
                }
                let rest = carry.split_off(cut);
                let len = carry.len() as u64;
                pos += len;
                if tx.send(Chunk { seq, file: fi, end: pos, bytes: len, data: std::mem::replace(&mut carry, rest) }).is_err() {
                    return Ok(());
                }
                seq += 1;
            }
        }
    }
    Ok(())
}

/// Names (players, events, sites) are stored once and referred to by number.
struct Names {
    map: FxHashMap<String, i64>,
    next: i64,
    table: &'static str,
}

impl Names {
    fn load(c: &rusqlite::Connection, table: &'static str) -> rusqlite::Result<Names> {
        let mut map = FxHashMap::default();
        let mut next = 1;
        let mut st = c.prepare(&format!("select id, name from {table}"))?;
        let rows = st.query_map([], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, String>(1)?)))?;
        for row in rows {
            let (id, name) = row?;
            next = next.max(id + 1);
            map.insert(name, id);
        }
        Ok(Names { map, next, table })
    }

    fn id(&mut self, tx: &rusqlite::Transaction, name: &str) -> rusqlite::Result<i64> {
        if let Some(id) = self.map.get(name) {
            return Ok(*id);
        }
        let id = self.next;
        self.next += 1;
        tx.prepare_cached(&format!("insert into {} (id, name) values (?, ?)", self.table))?.execute(params![id, name])?;
        self.map.insert(name.to_string(), id);
        Ok(id)
    }
}

fn add_skipped(a: &mut Skipped, b: &Skipped) {
    a.duplicates += b.duplicates;
    a.no_moves += b.no_moves;
    a.bad_setup += b.bad_setup;
    a.variants += b.variants;
    a.truncated += b.truncated;
    a.recoded += b.recoded;
}

pub fn workers() -> usize {
    std::thread::available_parallelism().map(|n| n.get()).unwrap_or(4).saturating_sub(1).clamp(1, 32)
}

/// Runs (or resumes) the import of one database, then its indexes and opening tree.
pub fn run(cat: Shared, id: u32, cancel: Arc<AtomicBool>) {
    let result = (|| -> Result<(), String> {
        let _slot = SLOT.lock().unwrap_or_else(|e| e.into_inner());
        if cancel.load(Ordering::Relaxed) {
            return Ok(());
        }
        let (root, info) = {
            let c = cat.lock().unwrap();
            (c.root.clone(), c.get(id).cloned().ok_or("Database not found")?)
        };
        let dir = store::db_dir(&root, id);
        std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
        let mut conn = store::open_rw(&dir).map_err(|e| e.to_string())?;

        if store::meta_get(&conn, "read_done") == 0 {
            read_games(&cat, id, &info, &dir, &mut conn, &cancel)?;
            if cancel.load(Ordering::Relaxed) {
                return Ok(());
            }
        }

        // Indexes.
        if store::meta_get(&conn, "indexed") == 0 {
            catalog::update(&cat, id, |d| {
                d.status = "indexing".into();
                d.stage_progress = 0.0;
                d.eta = None;
            });
            let t = Instant::now();
            for (i, sql) in store::INDEXES.iter().enumerate() {
                if cancel.load(Ordering::Relaxed) {
                    return Ok(());
                }
                conn.execute_batch(sql).map_err(|e| e.to_string())?;
                catalog::update(&cat, id, |d| d.stage_progress = (i + 1) as f64 / store::INDEXES.len() as f64);
            }
            store::build_stats(&conn).map_err(|e| e.to_string())?;
            conn.execute_batch("analyze").map_err(|e| e.to_string())?;
            store::meta_set(&conn, "indexed", 1).map_err(|e| e.to_string())?;
            let secs = t.elapsed().as_secs_f64();
            catalog::update(&cat, id, |d| {
                d.timings.insert("indexing".into(), secs);
            });
        }

        // Opening tree.
        if store::meta_get(&conn, "tree_done") == 0 {
            catalog::update(&cat, id, |d| {
                d.status = "tree".into();
                d.stage_progress = 0.0;
                d.eta = None;
            });
            let t = Instant::now();
            let cat2 = cat.clone();
            crate::tree::build(&dir, &cancel, &move |p| catalog::update(&cat2, id, |d| d.stage_progress = p)).map_err(|e| e.to_string())?;
            if cancel.load(Ordering::Relaxed) {
                return Ok(());
            }
            store::meta_set(&conn, "tree_done", 1).map_err(|e| e.to_string())?;
            let secs = t.elapsed().as_secs_f64();
            catalog::update(&cat, id, |d| {
                d.timings.insert("tree".into(), secs);
            });
        }

        // Games in rating order, for "strongest games first" in position search.
        crate::scan::build_by_elo(&dir)?;
        conn.execute_batch("pragma wal_checkpoint(truncate)").ok();
        drop(conn);
        let disk = dir_size(&dir);
        catalog::update(&cat, id, |d| {
            d.status = "ready".into();
            d.stage_progress = 1.0;
            d.eta = None;
            d.finished_at = Some(catalog::now_ms());
            d.disk_bytes = disk;
        });
        Ok(())
    })();
    let cancelled = cancel.load(Ordering::Relaxed);
    match result {
        Err(e) => catalog::update(&cat, id, |d| {
            d.status = "error".into();
            d.error = Some(e);
        }),
        Ok(()) if cancelled => catalog::update(&cat, id, |d| {
            if d.status != "ready" {
                d.status = "cancelled".into();
            }
        }),
        Ok(()) => {}
    }
    cat.lock().unwrap().cancels.remove(&id);
}

pub fn dir_size(dir: &Path) -> u64 {
    std::fs::read_dir(dir).map(|it| it.filter_map(|e| e.ok()).filter_map(|e| e.metadata().ok()).filter(|m| m.is_file()).map(|m| m.len()).sum()).unwrap_or(0)
}

fn read_games(cat: &Shared, id: u32, info: &catalog::DbInfo, dir: &Path, conn: &mut rusqlite::Connection, cancel: &Arc<AtomicBool>) -> Result<(), String> {
    let e = |x: rusqlite::Error| x.to_string();
    let start_file = store::meta_get(conn, "file") as usize;
    let start_off = store::meta_get(conn, "offset") as u64;
    let moves_len = store::meta_get(conn, "moves_len") as u64;
    let mut games = store::meta_get(conn, "games") as u64;
    let mut bytes_done = store::meta_get(conn, "bytes_done") as u64;
    let mut skipped = info.skipped.clone();
    if games == 0 {
        skipped = Skipped::default();
    }

    // Drop anything written after the last commit, then carry on from there.
    conn.execute("delete from games where id > ?", [games as i64]).map_err(e)?;
    let mf = OpenOptions::new().create(true).read(true).write(true).truncate(false).open(dir.join("moves.bin")).map_err(|x| x.to_string())?;
    mf.set_len(moves_len).map_err(|x| x.to_string())?;
    let mut moves_out = BufWriter::with_capacity(4 << 20, mf);
    moves_out.seek(SeekFrom::Start(moves_len)).map_err(|x| x.to_string())?;
    let sf = OpenOptions::new().create(true).read(true).write(true).truncate(false).open(dir.join("sig.bin")).map_err(|x| x.to_string())?;
    let sig_len = games * sig::REC as u64;
    sf.set_len(sig_len).map_err(|x| x.to_string())?;
    let mut sig_out = BufWriter::with_capacity(1 << 20, sf);
    sig_out.seek(SeekFrom::Start(sig_len)).map_err(|x| x.to_string())?;
    let mut moves_at = moves_len;

    let mut players = Names::load(conn, "players").map_err(e)?;
    let mut events = Names::load(conn, "events").map_err(e)?;
    let mut sites = Names::load(conn, "sites").map_err(e)?;
    let mut seen: FxHashSet<u64> = FxHashSet::default();
    if games > 0 {
        let mut st = conn.prepare("select hash from games").map_err(e)?;
        for h in st.query_map([], |r| r.get::<_, i64>(0)).map_err(e)? {
            seen.insert(h.map_err(e)? as u64);
        }
    }

    catalog::update(cat, id, |d| {
        d.status = "reading".into();
        d.error = None;
    });

    let sources: Vec<PathBuf> = info.sources.iter().map(PathBuf::from).collect();
    for s in &sources {
        if !s.is_file() {
            return Err(format!("The file {} is no longer there.", s.display()));
        }
    }
    let n = workers();
    let (chunk_tx, chunk_rx) = bounded::<Chunk>(n * 2);
    let (out_tx, out_rx) = bounded::<ChunkOut>(n * 2);
    let c2 = cancel.clone();
    let reader = std::thread::spawn(move || reader_thread(sources, start_file, start_off, chunk_tx, c2));
    let mut handles = Vec::new();
    for _ in 0..n {
        let rx: Receiver<Chunk> = chunk_rx.clone();
        let tx = out_tx.clone();
        handles.push(std::thread::spawn(move || {
            for c in rx {
                if tx.send(parse_chunk(c)).is_err() {
                    break;
                }
            }
        }));
    }
    drop(chunk_rx);
    drop(out_tx);

    let started = Instant::now();
    let games_at_start = games;
    let bytes_at_start = bytes_done;
    let mut pending: BTreeMap<u64, ChunkOut> = BTreeMap::new();
    let mut next_seq = 0u64;
    let mut since_commit = 0u64;
    let mut file_pos = (start_file, start_off);
    let mut tx = conn.transaction().map_err(e)?;

    let commit = |tx: rusqlite::Transaction, moves_out: &mut BufWriter<File>, sig_out: &mut BufWriter<File>, file_pos: (usize, u64), moves_at: u64, games: u64, bytes_done: u64| -> Result<(), String> {
        moves_out.flush().map_err(|x| x.to_string())?;
        moves_out.get_ref().sync_data().map_err(|x| x.to_string())?;
        sig_out.flush().map_err(|x| x.to_string())?;
        sig_out.get_ref().sync_data().map_err(|x| x.to_string())?;
        for (k, v) in [("file", file_pos.0 as i64), ("offset", file_pos.1 as i64), ("moves_len", moves_at as i64), ("games", games as i64), ("bytes_done", bytes_done as i64)] {
            store::meta_set(&tx, k, v).map_err(|x| x.to_string())?;
        }
        tx.commit().map_err(|x| x.to_string())
    };

    for out in out_rx.iter() {
        if cancel.load(Ordering::Relaxed) {
            break;
        }
        pending.insert(out.seq, out);
        while let Some(out) = pending.remove(&next_seq) {
            next_seq += 1;
            add_skipped(&mut skipped, &out.skipped);
            for g in out.games {
                if !seen.insert(g.hash) {
                    skipped.duplicates += 1;
                    continue;
                }
                let w = players.id(&tx, &g.white).map_err(e)?;
                let b = players.id(&tx, &g.black).map_err(e)?;
                let ev = events.id(&tx, &g.event).map_err(e)?;
                let si = sites.id(&tx, &g.site).map_err(e)?;
                games += 1;
                let avg = match (g.white_elo, g.black_elo) {
                    (Some(a), Some(b)) => Some((a + b) / 2),
                    _ => None,
                };
                tx.prepare_cached(
                    "insert into games (id, white, black, event, site, round, white_elo, black_elo, avg_elo, date, year, eco, result, plies, white_title, black_title, white_fide, black_fide, flags, moves_at, hash)
                     values (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18, ?19, ?20, ?21)",
                )
                .map_err(e)?
                .execute(params![
                    games as i64,
                    w,
                    b,
                    ev,
                    si,
                    g.round,
                    g.white_elo,
                    g.black_elo,
                    avg,
                    g.date,
                    g.year,
                    g.eco,
                    g.result,
                    g.plies as i64,
                    g.white_title,
                    g.black_title,
                    g.white_fide,
                    g.black_fide,
                    g.flags,
                    moves_at as i64,
                    g.hash as i64
                ])
                .map_err(e)?;
                if let Some(fen) = &g.setup {
                    tx.prepare_cached("insert into setups (game, fen) values (?, ?)").map_err(e)?.execute(params![games as i64, fen]).map_err(e)?;
                }
                moves_out.write_all(&g.moves).map_err(|x| x.to_string())?;
                let s = Sig {
                    moves_at,
                    plies: g.plies,
                    result: g.result,
                    flags: (if g.setup.is_some() { sig::SETUP } else { 0 }) | (if g.promoted { sig::PROMOTION } else { 0 }),
                    avg_elo: avg.unwrap_or(0).clamp(0, 4000) as u16,
                    year: g.year.min(9999) as u16,
                    departures: g.departures,
                    dep_count: g.dep_count,
                    material: g.material,
                    bytes: g.moves.len().min(u16::MAX as usize) as u16,
                };
                sig_out.write_all(&s.write()).map_err(|x| x.to_string())?;
                moves_at += g.moves.len() as u64;
                since_commit += 1;
            }
            bytes_done += out.bytes;
            file_pos = if out.bytes == 0 { (out.file, 0) } else { (out.file, out.end) };
            if since_commit >= COMMIT_EVERY {
                since_commit = 0;
                commit(tx, &mut moves_out, &mut sig_out, file_pos, moves_at, games, bytes_done)?;
                tx = conn.transaction().map_err(e)?;
                let secs = started.elapsed().as_secs_f64().max(0.001);
                let rate = (games - games_at_start) as f64 / secs;
                let bps = (bytes_done - bytes_at_start) as f64 / secs;
                let sk = skipped.clone();
                catalog::update(cat, id, |d| {
                    d.games = games;
                    d.bytes_done = bytes_done;
                    d.skipped = sk;
                    d.rate = rate;
                    d.eta = if bps > 0.0 { Some((d.bytes_total.saturating_sub(bytes_done)) as f64 / bps) } else { None };
                });
            }
        }
    }
    let read_ok = !cancel.load(Ordering::Relaxed);
    // Unblock and finish the other threads.
    drop(out_rx);
    let reader_result = reader.join().unwrap_or(Ok(()));
    for h in handles {
        let _ = h.join();
    }
    commit(tx, &mut moves_out, &mut sig_out, file_pos, moves_at, games, bytes_done)?;
    reader_result.map_err(|x| format!("Reading the file failed: {x}"))?;
    let secs = started.elapsed().as_secs_f64();
    let rate = (games - games_at_start) as f64 / secs.max(0.001);
    catalog::update(cat, id, |d| {
        d.games = games;
        d.bytes_done = bytes_done;
        d.skipped = skipped;
        d.rate = rate;
        d.eta = None;
        *d.timings.entry("reading".into()).or_insert(0.0) += secs;
    });
    if read_ok {
        store::meta_set(conn, "read_done", 1).map_err(e)?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn parse(pgn: &str) -> (Vec<Parsed>, Skipped) {
        let out = parse_chunk(Chunk { seq: 0, file: 0, end: 0, bytes: 0, data: pgn.as_bytes().to_vec() });
        (out.games, out.skipped)
    }

    #[test]
    fn clock_comments_are_not_annotations() {
        assert!(!has_words(b" [%clk 0:03:00] [%eval 0.31] "));
        assert!(has_words(b"[%clk 0:03:00] A blunder"));
        let (g, _) = parse("[White \"A\"]\n[Black \"B\"]\n[Result \"1-0\"]\n\n1. e4 { [%clk 0:03:00] } e5 { [%clk 0:02:59] } 1-0\n\n[White \"C\"]\n[Black \"D\"]\n[Result \"0-1\"]\n\n1. d4 { The best move } d5 (1... Nf6) 0-1\n");
        assert_eq!(g.len(), 2);
        assert_eq!(g[0].flags & (FLAG_COMMENTS | FLAG_VARIATIONS), 0);
        assert_eq!(g[1].flags & FLAG_COMMENTS, FLAG_COMMENTS);
        assert_eq!(g[1].flags & FLAG_VARIATIONS, FLAG_VARIATIONS);
    }

    #[test]
    fn skips_and_keeps_what_it_should() {
        let pgn = concat!(
            "[White \"A\"]\n[Black \"B\"]\n[Result \"*\"]\n\n*\n\n",
            "[White \"A\"]\n[Black \"B\"]\n[Variant \"Crazyhouse\"]\n\n1. e4 e5 *\n\n",
            "[White \"A\"]\n[Black \"B\"]\n[FEN \"not a fen\"]\n\n1. e4 *\n\n",
            "[White \"A\"]\n[Black \"B\"]\n[Result \"1-0\"]\n\n1. e4 e5 2. Ke2 Qh4 3. Ke4 Qxe4 1-0\n\n",
            "[White \"A\"]\n[Black \"B\"]\n[SetUp \"1\"]\n[FEN \"4k3/8/8/8/8/8/4P3/4K3 b - - 0 1\"]\n[Result \"1/2-1/2\"]\n\n1... Kd7 2. e4 1/2-1/2\n\n",
        );
        let (g, s) = parse(pgn);
        assert_eq!((s.no_moves, s.variants, s.bad_setup), (1, 1, 1));
        assert_eq!(g.len(), 2);
        assert_eq!(g[0].plies, 4);
        assert_eq!(g[0].flags & FLAG_TRUNCATED, FLAG_TRUNCATED);
        assert_eq!(g[1].flags & FLAG_SETUP, FLAG_SETUP);
        assert_eq!(g[1].plies, 2);
        assert_eq!(g[1].result, RESULT_DRAW);
    }

    #[test]
    fn reads_windows_1252_names() {
        let mut bytes = b"[White \"Ljubojevi".to_vec();
        bytes.push(0xe6); // "æ" in Windows-1252, and not valid UTF-8 on its own
        bytes.extend_from_slice(b", L\"]\n[Black \"B\"]\n[Result \"1-0\"]\n\n1. e4 1-0\n");
        let out = parse_chunk(Chunk { seq: 0, file: 0, end: 0, bytes: 0, data: bytes });
        assert_eq!(out.skipped.recoded, 1);
        assert_eq!(out.games[0].white, "Ljubojeviæ, L");
    }

    #[test]
    fn finds_game_boundaries() {
        let b = b"[Event \"a\"]\n\n1. e4 *\n\n[Event \"b\"]\n\n1. d4 *\n";
        let cut = last_boundary(b).unwrap();
        assert!(b[cut..].starts_with(b"[Event \"b\"]"));
        let crlf = b"1. e4 *\r\n\r\n[Event \"b\"]\r\n";
        assert!(crlf[last_boundary(crlf).unwrap()..].starts_with(b"[Event"));
    }
}

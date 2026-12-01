//! Searches that look inside games: an exact position, a partial position
//! (pieces on given squares), or a material balance held for some moves.
//!
//! Every game's signature (sig.rs) is checked first and most games are ruled
//! out without decoding a move: a position can only occur in a game whose
//! home pawns left in an order that starts with the position's missing home
//! pawns, and (without promotions) only while the game still has at least the
//! position's material. The rest are replayed on every core with the fast
//! board (board.rs), stopping as soon as the position can no longer occur.
//!
//! For "strongest games first" on a common position, games are visited in
//! order of rating, a wave at a time, and the scan stops once a wave has
//! enough matches.

use crate::board::{self, Board, BLACK, HOME, P};
use crate::sig::{self, Sig, Sigs};
use crate::store;
use memmap2::Mmap;
use rustc_hash::FxHashMap;
use std::fs::File;
use std::path::Path;
use std::sync::atomic::{AtomicU64, AtomicUsize, Ordering};

const CHUNK: usize = 16_384;

/// Bumped by each new superseding request; a scan started under an older value stops early.
pub static GENERATION: AtomicU64 = AtomicU64::new(0);

#[derive(Clone, Default)]
pub struct Material {
    /// Ranges for white P N B R Q, then black P N B R Q.
    pub lo: [u8; 10],
    pub hi: [u8; 10],
    /// White pawns minus black pawns.
    pub pawn_diff: Option<(i8, i8)>,
    /// Also match with the colours swapped.
    pub either: bool,
    /// The balance has to hold for at least this many half-moves.
    pub min_plies: u16,
}

impl Material {
    fn ok(&self, m: &[u8; 10]) -> bool {
        self.ok_one(m) || (self.either && self.ok_one(&mirror(m)))
    }
    fn ok_one(&self, m: &[u8; 10]) -> bool {
        for i in 0..10 {
            if m[i] < self.lo[i] || m[i] > self.hi[i] {
                return false;
            }
        }
        if let Some((a, b)) = self.pawn_diff {
            let d = m[0] as i8 - m[5] as i8;
            if d < a || d > b {
                return false;
            }
        }
        true
    }
    /// Whether a game without promotions, ending with `fin`, could ever have had this material.
    /// Counts only go down, so the final count must already be within the upper bound.
    fn possible(&self, fin: &[u8; 10]) -> bool {
        let one = |m: &[u8; 10]| (0..10).all(|i| m[i] <= self.hi[i]);
        one(fin) || (self.either && one(&mirror(fin)))
    }
}

fn mirror(m: &[u8; 10]) -> [u8; 10] {
    let mut r = [0u8; 10];
    r[..5].copy_from_slice(&m[5..]);
    r[5..].copy_from_slice(&m[..5]);
    r
}

pub enum Target {
    Exact { board: Box<Board>, departed: u16, need_departures: u8, material: [u8; 10] },
    /// Pieces that must stand on squares (piece codes as in board.rs), an optional side to move, optional material.
    Partial { need: Vec<(u8, u8)>, turn: Option<u8>, material: Option<Material>, home_pawns: u16 },
    Material(Material),
}

impl Target {
    pub fn exact(b: Board) -> Target {
        let departed = b.departed();
        let material = b.material();
        Target::Exact { need_departures: departed.count_ones() as u8, departed, material, board: Box::new(b) }
    }

    pub fn partial(need: Vec<(u8, u8)>, turn: Option<u8>, material: Option<Material>) -> Target {
        // A pawn required on its own home square: the position can only occur before that pawn leaves.
        let mut home_pawns = 0u16;
        for (i, &s) in HOME.iter().enumerate() {
            let want = if i < 8 { P } else { P | BLACK };
            if need.iter().any(|&(sq, p)| sq == s && p == want) {
                home_pawns |= 1 << i;
            }
        }
        Target::Partial { need, turn, material, home_pawns }
    }

    /// Rules a game out from its signature alone, when it can.
    #[inline]
    fn skip(&self, g: &Sig) -> bool {
        if g.flags & sig::SETUP != 0 {
            return false;
        }
        let no_promo = g.flags & sig::PROMOTION == 0;
        match self {
            Target::Exact { departed, need_departures, material, .. } => {
                if g.dep_count < *need_departures || g.first_departures(*need_departures) != *departed {
                    return true;
                }
                no_promo && (0..10).any(|i| g.material[i] > material[i])
            }
            Target::Partial { material: Some(m), .. } => no_promo && !m.possible(&g.material),
            Target::Partial { .. } => false,
            Target::Material(m) => no_promo && !m.possible(&g.material),
        }
    }
}

/// Where in a game the target first holds: the half-move number, and the move played next (packed, 0 if none).
#[inline]
fn test(target: &Target, start: &Board, bytes: &[u8], promo_game: bool) -> Option<(u16, u16)> {
    let mut b = start.clone();
    let mut at = 0usize;
    let mut ply: u16 = 0;
    match target {
        Target::Exact { board: t, departed, material, .. } => {
            let mut pieces = piece_total(&b);
            loop {
                if b.key == t.key && b.turn == t.turn && b.sq == t.sq {
                    let next = if at < bytes.len() { b.clone().decode(&bytes[at..]).map_or(0, |(mv, _)| board::pack(mv)) } else { 0 };
                    return Some((ply, next));
                }
                if at >= bytes.len() {
                    return None;
                }
                let (mv, used) = b.decode(&bytes[at..])?;
                at += used;
                ply += 1;
                // Once a home pawn the target still has at home has left, the position can't come back.
                if b.departed() & !departed != 0 {
                    return None;
                }
                let now = piece_total(&b);
                if now != pieces || mv.promo != 0 {
                    pieces = now;
                    if !promo_game {
                        let m = b.material();
                        if (0..10).any(|i| m[i] < material[i]) {
                            return None;
                        }
                    }
                }
            }
        }
        Target::Partial { need, turn, material, home_pawns } => loop {
            let fits = turn.is_none_or(|t| t == b.turn) && need.iter().all(|&(s, p)| b.sq[s as usize] == p) && material.as_ref().is_none_or(|m| m.ok(&b.material()));
            if fits {
                let next = if at < bytes.len() { b.clone().decode(&bytes[at..]).map_or(0, |(mv, _)| board::pack(mv)) } else { 0 };
                return Some((ply, next));
            }
            if at >= bytes.len() {
                return None;
            }
            let (_, used) = b.decode(&bytes[at..])?;
            at += used;
            ply += 1;
            if *home_pawns != 0 && b.departed() & home_pawns != 0 {
                return None;
            }
        },
        Target::Material(m) => {
            let mut run_start: Option<u16> = if m.ok(&b.material()) { Some(0) } else { None };
            let mut pieces = piece_total(&b);
            loop {
                if let Some(s) = run_start {
                    if ply - s >= m.min_plies {
                        return Some((s, 0));
                    }
                }
                if at >= bytes.len() {
                    // The game ended before the balance had held long enough.
                    return None;
                }
                let (mv, used) = b.decode(&bytes[at..])?;
                at += used;
                ply += 1;
                let now = piece_total(&b);
                if now != pieces || mv.promo != 0 {
                    pieces = now;
                    let ok = m.ok(&b.material());
                    run_start = match (ok, run_start) {
                        (true, None) => Some(ply),
                        (true, s) => s,
                        (false, _) => None,
                    };
                }
            }
        }
    }
}

#[inline]
fn piece_total(b: &Board) -> u32 {
    b.pieces()
}

#[derive(Clone, Copy)]
pub struct Hit {
    /// Game index (id - 1).
    pub idx: u32,
    pub ply: u16,
    pub next: u16,
    pub result: u8,
    pub elo: u16,
    pub year: u16,
}

pub struct ScanOut {
    pub hits: Vec<Hit>,
    /// False when the scan stopped after enough strong games (the hits are then the strongest, not all).
    pub complete: bool,
}

struct Db {
    sigs: Sigs,
    moves: Option<Mmap>,
    setups: FxHashMap<u32, Board>,
    include_duplicates: bool,
}

fn open(dir: &Path, include_duplicates: bool) -> Result<Db, String> {
    let sigs = Sigs::open(dir).map_err(|e| format!("This database needs re-importing for position search ({e})."))?;
    let f = File::open(dir.join("moves.bin")).map_err(|e| e.to_string())?;
    let moves = if f.metadata().map_err(|e| e.to_string())?.len() > 0 { Some(unsafe { Mmap::map(&f) }.map_err(|e| e.to_string())?) } else { None };
    // Games that start from their own position: few, so their start boards are read up front.
    let mut setups = FxHashMap::default();
    let conn = store::open_ro(dir).map_err(|e| e.to_string())?;
    let mut st = conn.prepare("select game from setups").map_err(|e| e.to_string())?;
    let ids: Vec<i64> = st.query_map([], |r| r.get(0)).map_err(|e| e.to_string())?.filter_map(|r| r.ok()).collect();
    for id in ids {
        let (pos, _) = crate::search::game_start(&conn, id, true);
        if let Some(b) = Board::from_position(&pos) {
            setups.insert((id - 1) as u32, b);
        }
    }
    Ok(Db { sigs, moves, setups, include_duplicates })
}

impl Db {
    #[inline]
    fn check(&self, target: &Target, i: usize, start: &Board) -> Option<Hit> {
        let g = self.sigs.get(i);
        if (!self.include_duplicates && g.flags & sig::DUPLICATE != 0) || target.skip(&g) {
            return None;
        }
        let moves = self.moves.as_ref()?;
        let bytes = &moves[g.moves_at as usize..g.moves_at as usize + g.bytes as usize];
        let from = if g.flags & sig::SETUP != 0 { self.setups.get(&(i as u32))? } else { start };
        let (ply, next) = test(target, from, bytes, g.flags & sig::PROMOTION != 0)?;
        Some(Hit { idx: i as u32, ply, next, result: g.result, elo: g.avg_elo, year: g.year })
    }
}

fn stale(gen: u64) -> bool {
    gen != 0 && GENERATION.load(Ordering::Relaxed) != gen
}

/// Every game that matches.
pub fn scan_all(dir: &Path, target: &Target, include_duplicates: bool, gen: u64) -> Result<ScanOut, String> {
    let db = open(dir, include_duplicates)?;
    let n = db.sigs.len();
    let next = AtomicUsize::new(0);
    let start = Board::start();
    let threads = crate::import::workers();
    let hits: Vec<Hit> = std::thread::scope(|s| {
        let hs: Vec<_> = (0..threads)
            .map(|_| {
                let (db, next, start) = (&db, &next, &start);
                s.spawn(move || {
                    let mut out = Vec::new();
                    loop {
                        let lo = next.fetch_add(CHUNK, Ordering::Relaxed);
                        if lo >= n || stale(gen) {
                            break;
                        }
                        for i in lo..(lo + CHUNK).min(n) {
                            if let Some(h) = db.check(target, i, start) {
                                out.push(h);
                            }
                        }
                    }
                    out
                })
            })
            .collect();
        hs.into_iter().flat_map(|h| h.join().unwrap_or_default()).collect()
    });
    if stale(gen) {
        return Err("superseded".into());
    }
    Ok(ScanOut { hits, complete: true })
}

/// Builds by_elo.bin at the end of an import, so the first search doesn't have to.
pub fn build_by_elo(dir: &Path) -> Result<(), String> {
    let sigs = Sigs::open(dir).map_err(|e| e.to_string())?;
    if sigs.len() > 0 {
        by_elo(dir, &sigs)?;
    }
    Ok(())
}

/// Game indexes from the highest average rating down, built once per database and kept in by_elo.bin.
fn by_elo(dir: &Path, sigs: &Sigs) -> Result<Mmap, String> {
    let path = dir.join("by_elo.bin");
    let want = sigs.len() * 4;
    if std::fs::metadata(&path).map(|m| m.len() as usize).ok() != Some(want) {
        let mut idx: Vec<u32> = (0..sigs.len() as u32).collect();
        let elo: Vec<u16> = (0..sigs.len()).map(|i| sigs.get(i).avg_elo).collect();
        idx.sort_by_key(|&i| std::cmp::Reverse(elo[i as usize]));
        let bytes: Vec<u8> = idx.iter().flat_map(|i| i.to_le_bytes()).collect();
        let tmp = dir.join("by_elo.bin.tmp");
        std::fs::write(&tmp, bytes).map_err(|e| e.to_string())?;
        std::fs::rename(&tmp, &path).map_err(|e| e.to_string())?;
    }
    let f = File::open(&path).map_err(|e| e.to_string())?;
    if want == 0 {
        return Err("empty".into());
    }
    unsafe { Mmap::map(&f) }.map_err(|e| e.to_string())
}

/// The strongest `limit` matching games (by average rating), visiting games in that order a wave at a time.
pub fn scan_strongest(dir: &Path, target: &Target, limit: usize, include_duplicates: bool, gen: u64) -> Result<ScanOut, String> {
    let db = open(dir, include_duplicates)?;
    let n = db.sigs.len();
    if n == 0 {
        return Ok(ScanOut { hits: vec![], complete: true });
    }
    let order = by_elo(dir, &db.sigs)?;
    let at = |k: usize| u32::from_le_bytes(order[k * 4..k * 4 + 4].try_into().unwrap()) as usize;
    let threads = crate::import::workers();
    let wave = threads * CHUNK;
    let start = Board::start();
    let mut found: Vec<(usize, Hit)> = Vec::new();
    let mut pos = 0usize;
    while pos < n {
        let end = (pos + wave).min(n);
        let next = AtomicUsize::new(pos);
        let mut got: Vec<(usize, Hit)> = std::thread::scope(|s| {
            let hs: Vec<_> = (0..threads)
                .map(|_| {
                    let (db, next, start, at) = (&db, &next, &start, &at);
                    s.spawn(move || {
                        let mut out = Vec::new();
                        loop {
                            let lo = next.fetch_add(CHUNK / 4, Ordering::Relaxed);
                            if lo >= end || stale(gen) {
                                break;
                            }
                            for k in lo..(lo + CHUNK / 4).min(end) {
                                if let Some(h) = db.check(target, at(k), start) {
                                    out.push((k, h));
                                }
                            }
                        }
                        out
                    })
                })
                .collect();
            hs.into_iter().flat_map(|h| h.join().unwrap_or_default()).collect()
        });
        if stale(gen) {
            return Err("superseded".into());
        }
        found.append(&mut got);
        pos = end;
        if found.len() >= limit {
            break;
        }
    }
    found.sort_by_key(|(k, _)| *k);
    let complete = pos >= n;
    Ok(ScanOut { hits: found.into_iter().map(|(_, h)| h).take(if complete { usize::MAX } else { limit }).collect(), complete })
}

/// Games whose average rating is within `lo..=hi`, found through by_elo.bin (highest first): a binary search finds the
/// band, and only those games are checked. Stops once `cap` matches are found (a sample big enough for move
/// statistics); `complete` says whether the whole band was searched. Unrated games (rating 0) never match.
pub fn scan_rated(dir: &Path, target: &Target, lo: u16, hi: u16, cap: usize, include_duplicates: bool, gen: u64) -> Result<ScanOut, String> {
    let db = open(dir, include_duplicates)?;
    let n = db.sigs.len();
    if n == 0 || hi < lo.max(1) {
        return Ok(ScanOut { hits: vec![], complete: true });
    }
    let order = by_elo(dir, &db.sigs)?;
    let at = |k: usize| u32::from_le_bytes(order[k * 4..k * 4 + 4].try_into().unwrap()) as usize;
    let elo = |k: usize| db.sigs.get(at(k)).avg_elo;
    // by_elo runs from the highest rating down: the band starts at the first game at or below `hi`
    // and ends before the first game below `lo` (or rated 0).
    let first_at_most = |limit: u16| {
        let (mut a, mut b) = (0usize, n);
        while a < b {
            let m = (a + b) / 2;
            if elo(m) > limit {
                a = m + 1;
            } else {
                b = m;
            }
        }
        a
    };
    let begin = first_at_most(hi);
    let end = first_at_most(lo.max(1) - 1);
    let threads = crate::import::workers();
    let wave = threads * CHUNK;
    let start = Board::start();
    let mut found: Vec<Hit> = Vec::new();
    let mut pos = begin;
    while pos < end {
        let stop = (pos + wave).min(end);
        let next = AtomicUsize::new(pos);
        let mut got: Vec<Hit> = std::thread::scope(|s| {
            let hs: Vec<_> = (0..threads)
                .map(|_| {
                    let (db, next, start, at) = (&db, &next, &start, &at);
                    s.spawn(move || {
                        let mut out = Vec::new();
                        loop {
                            let k0 = next.fetch_add(CHUNK / 4, Ordering::Relaxed);
                            if k0 >= stop || stale(gen) {
                                break;
                            }
                            for k in k0..(k0 + CHUNK / 4).min(stop) {
                                if let Some(h) = db.check(target, at(k), start) {
                                    out.push(h);
                                }
                            }
                        }
                        out
                    })
                })
                .collect();
            hs.into_iter().flat_map(|h| h.join().unwrap_or_default()).collect()
        });
        if stale(gen) {
            return Err("superseded".into());
        }
        found.append(&mut got);
        pos = stop;
        if found.len() >= cap {
            break;
        }
    }
    Ok(ScanOut { hits: found, complete: pos >= end })
}

#[cfg(test)]
mod tests {
    use super::*;
    use shakmaty::san::San;
    use shakmaty::{Chess, Position};

    fn encode(sans: &[&str]) -> (Vec<u8>, Sig, Vec<Board>) {
        let mut pos = Chess::default();
        let mut b = Board::start();
        let mut bytes = Vec::new();
        let mut deps = sig::Departures::default();
        let mut boards = vec![b.clone()];
        let mut promo = false;
        for s in sans {
            let m = s.parse::<San>().unwrap().to_move(&pos).unwrap();
            let mv = board::from_shakmaty(&m);
            promo |= mv.promo != 0;
            b.encode(mv, &mut bytes);
            pos.play_unchecked(&m);
            deps.update(b.departed());
            boards.push(b.clone());
        }
        let g = Sig { plies: sans.len() as u16, departures: deps.order, dep_count: deps.count, material: b.material(), flags: if promo { sig::PROMOTION } else { 0 }, bytes: bytes.len() as u16, ..Default::default() };
        (bytes, g, boards)
    }

    #[test]
    fn finds_an_exact_position_and_skips_by_signature() {
        let sicilian = ["e4", "c5", "Nf3", "d6", "d4", "cxd4", "Nxd4", "Nf6", "Nc3", "a6", "Be2", "e5"];
        let (bytes, g, boards) = encode(&sicilian);
        // The Najdorf position after 5...a6.
        let t = Target::exact(boards[10].clone());
        assert!(!t.skip(&g));
        assert_eq!(test(&t, &Board::start(), &bytes, false).map(|x| x.0), Some(10));
        // A game that went 1.d4: ruled out by its home-pawn order without decoding.
        let (_, other, _) = encode(&["d4", "d5", "c4", "e6", "Nc3", "Nf6"]);
        assert!(t.skip(&other));
        // A transposition: 1.Nf3 c5 2.e4 d6 3.d4 cxd4 4.Nxd4 Nf6 5.Nc3 a6 reaches the same position.
        let (tb, tg, _) = encode(&["Nf3", "c5", "e4", "d6", "d4", "cxd4", "Nxd4", "Nf6", "Nc3", "a6"]);
        assert!(!t.skip(&tg));
        assert_eq!(test(&t, &Board::start(), &tb, false).map(|x| x.0), Some(10));
    }

    #[test]
    fn finds_a_material_balance_that_lasts() {
        // Queens come off on move 4 and stay off.
        let (bytes, g, _) = encode(&["e4", "e5", "Qh5", "Qh4", "Qxh4", "Nc6", "Qxh7", "Rxh7", "Nf3", "Nf6"]);
        let mut m = Material { hi: [8, 2, 2, 2, 0, 8, 2, 2, 2, 0], min_plies: 2, ..Default::default() };
        assert!(!Target::Material(m.clone()).skip(&g));
        assert_eq!(test(&Target::Material(m.clone()), &Board::start(), &bytes, false).map(|x| x.0), Some(8));
        m.min_plies = 10;
        assert_eq!(test(&Target::Material(m), &Board::start(), &bytes, false), None);
    }

    #[test]
    fn finds_a_partial_position() {
        let (bytes, _, _) = encode(&["e4", "c5", "Nf3", "d6", "d4", "cxd4", "Nxd4", "Nf6", "Nc3", "a6"]);
        // A white knight on d4 and a black knight on f6.
        let t = Target::partial(vec![(27, board::N), (45, board::N | BLACK)], None, None);
        assert_eq!(test(&t, &Board::start(), &bytes, false).map(|x| x.0), Some(8));
    }
}

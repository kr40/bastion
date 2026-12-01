//! The opening tree: for every position in the first TREE_PLIES half-moves of
//! every game, which moves were played, how they scored, the players' average
//! rating and the last year each was played. Built after the import by
//! replaying the stored moves on every core into sorted runs, then merged into
//! tree.bin: fixed 40-byte records sorted by position key, so a lookup is a
//! binary search on a memory-mapped file.
//!
//! On large databases moves played in only one game are left out (the tree
//! would otherwise be several times larger); position search finds those.

use crate::board::{self, Board};
use crate::sig::{self, Sigs};
use memmap2::Mmap;
use shakmaty::san::San;
use shakmaty::Chess;
use std::cmp::Reverse;
use std::collections::BinaryHeap;
use std::fs::File;
use std::io::{BufReader, BufWriter, Read, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};

pub const TREE_PLIES: usize = 30;
const REC: usize = 40;
const RUN_RECORDS: usize = 3 << 20;
/// Below this many games every move is kept, however rare.
const KEEP_ALL_BELOW: usize = 500_000;

#[derive(Clone, Copy)]
pub struct Agg {
    pub key: u64,
    pub mv: u16,
    pub w: u32,
    pub d: u32,
    pub b: u32,
    pub year: u16,
    pub rated: u32,
    pub elo_sum: u64,
}

impl Agg {
    fn write(&self, out: &mut impl Write) -> std::io::Result<()> {
        let mut buf = [0u8; REC];
        buf[0..8].copy_from_slice(&self.key.to_le_bytes());
        buf[8..12].copy_from_slice(&self.w.to_le_bytes());
        buf[12..16].copy_from_slice(&self.d.to_le_bytes());
        buf[16..20].copy_from_slice(&self.b.to_le_bytes());
        buf[20..22].copy_from_slice(&self.mv.to_le_bytes());
        buf[22..24].copy_from_slice(&self.year.to_le_bytes());
        buf[24..28].copy_from_slice(&self.rated.to_le_bytes());
        buf[28..36].copy_from_slice(&self.elo_sum.to_le_bytes());
        out.write_all(&buf)
    }
    fn read(buf: &[u8]) -> Agg {
        Agg {
            key: u64::from_le_bytes(buf[0..8].try_into().unwrap()),
            w: u32::from_le_bytes(buf[8..12].try_into().unwrap()),
            d: u32::from_le_bytes(buf[12..16].try_into().unwrap()),
            b: u32::from_le_bytes(buf[16..20].try_into().unwrap()),
            mv: u16::from_le_bytes([buf[20], buf[21]]),
            year: u16::from_le_bytes([buf[22], buf[23]]),
            rated: u32::from_le_bytes(buf[24..28].try_into().unwrap()),
            elo_sum: u64::from_le_bytes(buf[28..36].try_into().unwrap()),
        }
    }
    pub fn total(&self) -> u64 {
        self.w as u64 + self.d as u64 + self.b as u64
    }
    fn add(&mut self, o: &Agg) {
        self.w += o.w;
        self.d += o.d;
        self.b += o.b;
        self.year = self.year.max(o.year);
        self.rated += o.rated;
        self.elo_sum += o.elo_sum;
    }
}

/// One raw entry: position, move, and the game's result, rating and year.
#[derive(Clone, Copy)]
struct Raw {
    key: u64,
    mv: u16,
    result: u8,
    year: u16,
    elo: u16,
}

fn flush_run(buf: &mut Vec<Raw>, path: &Path) -> std::io::Result<()> {
    buf.sort_unstable_by_key(|x| (x.key, x.mv));
    let mut out = BufWriter::with_capacity(1 << 20, File::create(path)?);
    let mut cur: Option<Agg> = None;
    for r in buf.iter() {
        let one = Agg {
            key: r.key,
            mv: r.mv,
            w: (r.result == 1) as u32,
            d: (r.result == 2) as u32,
            b: (r.result == 3) as u32,
            year: r.year,
            rated: (r.elo > 0) as u32,
            elo_sum: r.elo as u64,
        };
        match cur {
            Some(ref mut a) if a.key == r.key && a.mv == r.mv => a.add(&one),
            _ => {
                if let Some(a) = cur.take() {
                    a.write(&mut out)?;
                }
                cur = Some(one);
            }
        }
    }
    if let Some(a) = cur {
        a.write(&mut out)?;
    }
    out.flush()?;
    buf.clear();
    Ok(())
}

pub fn build(dir: &Path, cancel: &AtomicBool, progress: &(dyn Fn(f64) + Sync)) -> Result<(), Box<dyn std::error::Error>> {
    let runs_dir = dir.join("tree-runs");
    let _ = std::fs::remove_dir_all(&runs_dir);
    std::fs::create_dir_all(&runs_dir)?;
    let sigs = Sigs::open(dir)?;
    let n = sigs.len();
    let moves_file = File::open(dir.join("moves.bin"))?;
    let moves = if moves_file.metadata()?.len() > 0 { Some(unsafe { Mmap::map(&moves_file)? }) } else { None };

    let threads = crate::import::workers().min(16);
    let done = AtomicU64::new(0);
    let per = n.div_ceil(threads.max(1)).max(1);
    let runs: Vec<PathBuf> = std::thread::scope(|s| {
        let mut hs = Vec::new();
        for t in 0..threads {
            let (lo, hi) = (t * per, ((t + 1) * per).min(n));
            if lo >= hi {
                continue;
            }
            let (moves, runs_dir, done, sigs) = (moves.as_deref(), &runs_dir, &done, &sigs);
            hs.push(s.spawn(move || -> std::io::Result<Vec<PathBuf>> {
                let mut out = Vec::new();
                let mut buf: Vec<Raw> = Vec::with_capacity(RUN_RECORDS);
                let Some(moves) = moves else { return Ok(out) };
                for i in lo..hi {
                    if (i - lo) % 8192 == 0 {
                        if cancel.load(Ordering::Relaxed) {
                            return Ok(out);
                        }
                        done.fetch_add(8192.min(hi - i) as u64, Ordering::Relaxed);
                    }
                    let g = sigs.get(i);
                    if g.flags & (sig::SETUP | sig::DUPLICATE) != 0 {
                        continue;
                    }
                    let mut b = Board::start();
                    let bytes = &moves[g.moves_at as usize..g.moves_at as usize + g.bytes as usize];
                    let mut at = 0;
                    for _ in 0..(g.plies as usize).min(TREE_PLIES) {
                        let key = b.key;
                        let Some((mv, used)) = b.decode(&bytes[at..]) else { break };
                        at += used;
                        buf.push(Raw { key, mv: board::pack(mv), result: g.result, year: g.year, elo: g.avg_elo });
                    }
                    if buf.len() >= RUN_RECORDS {
                        let p = runs_dir.join(format!("run-{t}-{}.bin", out.len()));
                        flush_run(&mut buf, &p)?;
                        out.push(p);
                    }
                }
                if !buf.is_empty() {
                    let p = runs_dir.join(format!("run-{t}-{}.bin", out.len()));
                    flush_run(&mut buf, &p)?;
                    out.push(p);
                }
                Ok(out)
            }));
        }
        let total = n.max(1) as f64;
        while hs.iter().any(|h| !h.is_finished()) {
            std::thread::sleep(std::time::Duration::from_millis(300));
            progress(0.7 * done.load(Ordering::Relaxed) as f64 / total);
        }
        let mut all = Vec::new();
        for h in hs {
            all.extend(h.join().expect("tree thread panicked")?);
        }
        Ok::<_, std::io::Error>(all)
    })?;
    if cancel.load(Ordering::Relaxed) {
        return Ok(());
    }

    // Merge the runs.
    let keep_all = n < KEEP_ALL_BELOW;
    let run_records: u64 = runs.iter().filter_map(|p| std::fs::metadata(p).ok()).map(|m| m.len() / REC as u64).sum();
    let mut readers: Vec<BufReader<File>> = runs.iter().map(|p| File::open(p).map(|f| BufReader::with_capacity(1 << 18, f))).collect::<Result<_, _>>()?;
    let next = |r: &mut BufReader<File>| -> std::io::Result<Option<Agg>> {
        let mut buf = [0u8; REC];
        match r.read_exact(&mut buf) {
            Ok(()) => Ok(Some(Agg::read(&buf))),
            Err(e) if e.kind() == std::io::ErrorKind::UnexpectedEof => Ok(None),
            Err(e) => Err(e),
        }
    };
    // Each reader's current record waits in `heads`; the heap orders readers by it.
    let mut heads: Vec<Option<Agg>> = Vec::with_capacity(readers.len());
    let mut heap = BinaryHeap::new();
    for (i, r) in readers.iter_mut().enumerate() {
        let a = next(r)?;
        if let Some(a) = a {
            heap.push(Reverse((a.key, a.mv, i)));
        }
        heads.push(a);
    }
    let tmp = dir.join("tree.bin.tmp");
    let mut out = BufWriter::with_capacity(4 << 20, File::create(&tmp)?);
    let mut cur: Option<Agg> = None;
    let mut merged = 0u64;
    let emit = |a: Agg, out: &mut BufWriter<File>| -> std::io::Result<()> {
        if keep_all || a.total() >= 2 {
            a.write(out)?;
        }
        Ok(())
    };
    while let Some(Reverse((_, _, i))) = heap.pop() {
        let a = heads[i].take().expect("head present");
        merged += 1;
        if merged % 1_000_000 == 0 {
            if cancel.load(Ordering::Relaxed) {
                return Ok(());
            }
            progress(0.7 + 0.3 * (merged as f64 / run_records.max(1) as f64).min(1.0));
        }
        match cur {
            Some(ref mut c) if c.key == a.key && c.mv == a.mv => c.add(&a),
            _ => {
                if let Some(c) = cur.take() {
                    emit(c, &mut out)?;
                }
                cur = Some(a);
            }
        }
        if let Some(n) = next(&mut readers[i])? {
            heap.push(Reverse((n.key, n.mv, i)));
            heads[i] = Some(n);
        }
    }
    if let Some(c) = cur {
        emit(c, &mut out)?;
    }
    out.flush()?;
    drop(out);
    std::fs::rename(&tmp, dir.join("tree.bin"))?;
    drop(readers);
    let _ = std::fs::remove_dir_all(&runs_dir);
    progress(1.0);
    Ok(())
}

pub struct TreeMove {
    pub uci: String,
    pub san: String,
    pub white: u64,
    pub draws: u64,
    pub black: u64,
    pub year: u16,
    pub rated: u64,
    pub elo_sum: u64,
}

/// The moves stored for a position in one database's tree, added into `acc`.
pub fn lookup(dir: &Path, pos: &Chess, acc: &mut Vec<TreeMove>) -> std::io::Result<()> {
    let Some(b) = Board::from_position(pos) else { return Ok(()) };
    let Ok(f) = File::open(dir.join("tree.bin")) else { return Ok(()) };
    if f.metadata()?.len() < REC as u64 {
        return Ok(());
    }
    let map = unsafe { Mmap::map(&f)? };
    let n = map.len() / REC;
    let key = b.key;
    let at = |i: usize| u64::from_le_bytes(map[i * REC..i * REC + 8].try_into().unwrap());
    let (mut lo, mut hi) = (0usize, n);
    while lo < hi {
        let mid = (lo + hi) / 2;
        if at(mid) < key {
            lo = mid + 1;
        } else {
            hi = mid;
        }
    }
    let mut i = lo;
    while i < n && at(i) == key {
        let a = Agg::read(&map[i * REC..(i + 1) * REC]);
        i += 1;
        let mv = board::unpack(a.mv);
        let Some(m) = board::to_shakmaty(pos, mv) else { continue };
        let uci = m.to_uci(shakmaty::CastlingMode::Standard).to_string();
        if let Some(t) = acc.iter_mut().find(|t| t.uci == uci) {
            t.white += a.w as u64;
            t.draws += a.d as u64;
            t.black += a.b as u64;
            t.year = t.year.max(a.year);
            t.rated += a.rated as u64;
            t.elo_sum += a.elo_sum;
        } else {
            acc.push(TreeMove { uci, san: San::from_move(pos, &m).to_string(), white: a.w as u64, draws: a.d as u64, black: a.b as u64, year: a.year, rated: a.rated as u64, elo_sum: a.elo_sum });
        }
    }
    Ok(())
}

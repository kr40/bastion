//! Benchmark helpers. `gen` writes a synthetic PGN shaped like a master
//! database: a few hundred thousand players, realistic ratings, dates and
//! events, openings that share their first moves the way real games do, then
//! legal but arbitrary middlegames. `bench` imports files and times searches.

use crate::catalog::{Catalog, Shared};
use crate::search::{self, Query};
use crate::store;
use shakmaty::san::SanPlus;
use shakmaty::{Chess, Position};
use std::io::{BufWriter, Write};
use std::path::Path;
use std::sync::atomic::AtomicBool;
use std::sync::{Arc, Mutex};
use std::time::Instant;

struct Rng(u64);

impl Rng {
    fn next(&mut self) -> u64 {
        self.0 ^= self.0 >> 12;
        self.0 ^= self.0 << 25;
        self.0 ^= self.0 >> 27;
        self.0.wrapping_mul(0x2545_f491_4f6c_dd1d)
    }
    fn below(&mut self, n: u64) -> u64 {
        self.next() % n.max(1)
    }
    /// Skewed towards 0: the first choices are much likelier, like popular moves.
    fn skewed(&mut self, n: u64) -> u64 {
        let a = self.below(n);
        let b = self.below(n);
        let c = self.below(n);
        a.min(b).min(c)
    }
}

const SURNAMES: &[&str] = &[
    "Smith", "Petrov", "Kovacs", "Novak", "Garcia", "Muller", "Rossi", "Ivanov", "Kumar", "Nakamura", "Silva", "Jensen", "Nowak", "Popescu", "Horvat", "Larsen", "Dubois", "Moreau", "Wagner", "Becker", "Schmidt", "Fischer", "Lopez", "Martinez", "Andersson", "Nielsen", "Kowalski", "Volkov", "Sokolov", "Lebedev",
    "Kozlov", "Morozov", "Pavlov", "Romanov", "Fedorov", "Mikhailov", "Popov", "Vasquez", "Torres", "Ramirez", "Chen", "Wang", "Li", "Zhang", "Liu", "Yang", "Huang", "Zhao", "Wu", "Zhou", "Sharma", "Gupta", "Singh", "Patel", "Reddy", "Iyer", "Nair", "Rao", "Das", "Bose",
];

fn name(r: &mut Rng, i: u64) -> String {
    let s = SURNAMES[(i % SURNAMES.len() as u64) as usize];
    let a = (b'A' + (i / 60 % 26) as u8) as char;
    let b = (b'A' + (i / 1560 % 26) as u8) as char;
    let _ = r;
    format!("{s}{}, {a}{b}", if i >= 40_560 { format!("{}", i / 40_560) } else { String::new() })
}

pub fn write(out: &Path, games: u64, seed: u64) -> std::io::Result<()> {
    let mut r = Rng(seed.wrapping_mul(0x9e37_79b9_7f4a_7c15) | 1);
    let mut w = BufWriter::with_capacity(8 << 20, std::fs::File::create(out)?);
    let players = (games / 30).clamp(1000, 400_000);
    let events = (games / 200).clamp(50, 60_000);
    let mut moves_text = String::with_capacity(2048);
    for g in 0..games {
        let wi = r.skewed(players);
        let mut bi = r.skewed(players);
        if bi == wi {
            bi = (bi + 1) % players;
        }
        let year = 1960 + r.skewed(67) as u32;
        let year = 2026 - (year - 1960);
        let ev = r.below(events);
        let welo = 1900 + r.below(900) as i64;
        let belo = (welo + r.below(300) as i64 - 150).clamp(1600, 2880);
        let mut pos = Chess::default();
        let len = 30 + r.below(110) as usize;
        moves_text.clear();
        let mut plies = 0;
        while plies < len {
            let mut legal = pos.legal_moves();
            if legal.is_empty() {
                break;
            }
            legal.sort_unstable_by_key(crate::encode::move_key);
            // Openings: popular moves first, by a fixed preference so games share lines.
            let pick = if plies < 12 {
                let mut order: Vec<usize> = (0..legal.len()).collect();
                order.sort_by_key(|&i| (crate::encode::move_key(&legal[i]) as u64).wrapping_mul(0x9e37_79b9_7f4a_7c15) >> 40);
                order[r.skewed(legal.len().min(6) as u64) as usize]
            } else {
                r.below(legal.len() as u64) as usize
            };
            let m = legal[pick].clone();
            if plies % 2 == 0 {
                moves_text.push_str(&format!("{}. ", plies / 2 + 1));
            }
            let san = SanPlus::from_move_and_play_unchecked(&mut pos, &m);
            moves_text.push_str(&san.to_string());
            moves_text.push(' ');
            plies += 1;
        }
        let result = match r.below(10) {
            0..=3 => "1-0",
            4..=6 => "1/2-1/2",
            _ => "0-1",
        };
        let eco = format!("{}{:02}", (b'A' + r.below(5) as u8) as char, r.below(100));
        writeln!(
            w,
            "[Event \"Synthetic Open {ev}\"]\n[Site \"City {}\"]\n[Date \"{year}.{:02}.{:02}\"]\n[Round \"{}\"]\n[White \"{}\"]\n[Black \"{}\"]\n[Result \"{result}\"]\n[WhiteElo \"{welo}\"]\n[BlackElo \"{belo}\"]\n[ECO \"{eco}\"]\n\n{moves_text}{result}\n",
            ev % 500,
            1 + r.below(12),
            1 + r.below(28),
            1 + r.below(11),
            name(&mut r, wi),
            name(&mut r, bi),
        )?;
        if g % 1_000_000 == 0 && g > 0 {
            eprintln!("{g} games written");
        }
    }
    w.flush()
}

fn time<T>(label: &str, f: impl FnOnce() -> T) -> (T, serde_json::Value) {
    let t = Instant::now();
    let v = f();
    let ms = t.elapsed().as_secs_f64() * 1000.0;
    eprintln!("{label}: {ms:.1} ms");
    (v, serde_json::json!({ "query": label, "ms": (ms * 10.0).round() / 10.0 }))
}

pub fn bench(dir: &Path, files: &[String]) {
    let _ = std::fs::remove_dir_all(dir);
    let cat: Shared = Arc::new(Mutex::new(Catalog::load(dir)));
    let total: u64 = files.iter().filter_map(|f| std::fs::metadata(f).ok()).map(|m| m.len()).sum();
    let id = cat.lock().unwrap().add("bench".into(), files.to_vec(), total);
    let t = Instant::now();
    crate::import::run(cat.clone(), id, Arc::new(AtomicBool::new(false)));
    let import_secs = t.elapsed().as_secs_f64();
    let info = cat.lock().unwrap().get(id).cloned().unwrap();
    eprintln!("import: {} games in {import_secs:.1} s, status {}", info.games, info.status);
    let ready = vec![id];
    let q = |f: &dyn Fn(&mut Query)| {
        let mut q = Query::default();
        f(&mut q);
        q
    };
    let mut results = Vec::new();
    let queries: Vec<(&str, Query)> = vec![
        ("newest games, no filter", q(&|_| {})),
        ("page 200, no filter", q(&|q| q.page = Some(200))),
        ("player starts with 'Kumar'", q(&|q| q.player = Some("Kumar".into()))),
        ("player contains 'ova'", q(&|q| {
            q.player = Some("ova".into());
            q.name_mode = Some("contains".into())
        })),
        ("white 'Smith, AA' vs black 'Petrov'", q(&|q| {
            q.white = Some("Smith, AA".into());
            q.black = Some("Petrov".into())
        })),
        ("ECO B90-B99, newest", q(&|q| q.eco_from = Some("B9".into()))),
        ("both 2600+, 2000-2010, by average rating", q(&|q| {
            q.elo_from = Some(2600);
            q.year_from = Some(2000);
            q.year_to = Some(2010);
            q.sort = Some("avgElo".into())
        })),
        ("event contains 'Open 12', decisive, 40+ moves", q(&|q| {
            q.event = Some("Open 12".into());
            q.result = Some("decisive".into());
            q.moves_from = Some(40)
        })),
        ("sort by white rating, no filter", q(&|q| q.sort = Some("whiteElo".into()))),
    ];
    for (label, query) in &queries {
        let (r, mut v) = time(label, || search::search(dir, &ready, query));
        if let Ok(r) = &r {
            v["rows"] = serde_json::json!(r["games"].as_array().map(|a| a.len()).unwrap_or(0));
        }
        results.push(v);
    }
    let (n, mut v) = time("count, ECO B9x", || search::count(dir, &ready, &queries[5].1));
    v["count"] = serde_json::json!(n.unwrap_or(0));
    results.push(v);
    let positions = [
        ("tree: start position", "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"),
        ("tree: after 1.e4", "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1"),
    ];
    for (label, fen) in positions {
        let pos: Chess = fen.parse::<shakmaty::fen::Fen>().unwrap().into_position(shakmaty::CastlingMode::Standard).unwrap();
        let (moves, mut v) = time(label, || {
            let mut acc = Vec::new();
            crate::tree::lookup(&store::db_dir(dir, id), &pos, &mut acc).unwrap();
            acc.len()
        });
        v["moves"] = serde_json::json!(moves);
        results.push(v);
    }
    // Position, partial-position and material searches.
    let fen_at = |game: i64, ply: usize| -> Option<String> {
        let g = search::game(dir, id, game).ok()?;
        let mut pos = Chess::default();
        for san in g["moves"].as_array()?.iter().take(ply) {
            let m = san.as_str()?.parse::<shakmaty::san::San>().ok()?.to_move(&pos).ok()?;
            pos.play_unchecked(&m);
        }
        Some(shakmaty::fen::Fen::from_position(pos, shakmaty::EnPassantMode::Legal).to_string())
    };
    let deep = fen_at(4_321, 40).unwrap_or_default();
    let middle = fen_at(98_765, 12).unwrap_or_default();
    let early = fen_at(5, 4).unwrap_or_default();
    let ready_ids = vec![id];
    let scans: Vec<(&str, &str, serde_json::Value)> = vec![
        ("position: start (strongest 50)", "position", serde_json::json!({ "fen": "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1" })),
        ("position: after 2 moves (strongest 50)", "position", serde_json::json!({ "fen": early })),
        ("position: move 6 of a game", "position", serde_json::json!({ "fen": middle })),
        ("position: move 20 of a game (full scan)", "position", serde_json::json!({ "fen": deep })),
        ("material: rook endings, 4+ moves", "pattern", serde_json::json!({ "material": { "lo": [0,0,0,1,0,0,0,0,1,0], "hi": [8,0,0,1,0,8,0,0,1,0], "minMoves": 4 } })),
        ("material: queens off for 10+ moves", "pattern", serde_json::json!({ "material": { "hi": [8,2,2,2,0,8,2,2,2,0], "minMoves": 10 } })),
        ("material: bishop vs knight, either side", "pattern", serde_json::json!({ "material": { "lo": [0,0,1,0,0,0,1,0,0,0], "hi": [8,0,1,0,0,8,1,0,0,0], "either": true, "minMoves": 2 } })),
        ("partial: white knight d4, black knight f6", "pattern", serde_json::json!({ "pieces": [{ "square": "d4", "piece": "wN" }, { "square": "f6", "piece": "bN" }] })),
        ("report: after 2 moves", "report", serde_json::json!({ "fen": early })),
    ];
    for (label, op, req) in scans {
        let (r, mut v) = time(label, || match op {
            "position" => crate::reference::position_req(dir, &ready_ids, &req),
            "report" => crate::reference::report_req(dir, &ready_ids, &req),
            _ => crate::reference::pattern_req(dir, &ready_ids, &req),
        });
        match r {
            Ok(r) => v["matches"] = r["total"].clone(),
            Err(e) => v["error"] = serde_json::json!(e),
        }
        results.push(v);
    }

    let report = serde_json::json!({
        "games": info.games,
        "skipped": info.skipped,
        "pgnBytes": total,
        "diskBytes": info.disk_bytes,
        "importSeconds": (import_secs * 10.0).round() / 10.0,
        "gamesPerSecond": (info.games as f64 / import_secs).round(),
        "stageSeconds": info.timings,
        "workers": crate::import::workers(),
        "queries": results,
    });
    println!("{}", serde_json::to_string_pretty(&report).unwrap());
}

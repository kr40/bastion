//! Requests built on the scanner: the reference panel for a position, partial
//! position and material searches, and the opening report.

use crate::board::{self, Board};
use crate::scan::{self, Hit, Material, Target};
use crate::search::{self, Row};
use crate::store;
use crate::tree::{self, TreeMove};
use rustc_hash::FxHashMap;
use serde::Deserialize;
use serde_json::{json, Value};
use shakmaty::fen::Fen;
use shakmaty::san::San;
use shakmaty::{CastlingMode, Chess, Position};
use std::path::Path;
use std::sync::atomic::Ordering;
use std::time::Instant;

/// Above this many games in the tree, the reference panel lists the strongest games without reading every match.
const COMMON: u64 = 200;

fn position(fen: &str) -> Result<Chess, String> {
    Fen::from_ascii(fen.trim().as_bytes()).map_err(|e| e.to_string())?.into_position(CastlingMode::Standard).map_err(|e| e.to_string())
}

fn generation(req: &Value) -> u64 {
    if req.get("supersede").and_then(|v| v.as_bool()) == Some(true) {
        scan::GENERATION.fetch_add(1, Ordering::Relaxed) + 1
    } else {
        0
    }
}

fn dbs_of(req: &Value, ready: &[u32]) -> Vec<u32> {
    match req.get("dbs").and_then(|v| v.as_array()) {
        Some(list) if !list.is_empty() => list.iter().filter_map(|v| v.as_u64()).map(|n| n as u32).filter(|d| ready.contains(d)).collect(),
        _ => ready.to_vec(),
    }
}

/// Moves played next in the matching games, as tree entries.
fn moves_from_hits(pos: &Chess, hits: &[Hit], acc: &mut Vec<TreeMove>) {
    let mut by: FxHashMap<u16, (u64, u64, u64, u16, u64, u64)> = FxHashMap::default();
    for h in hits.iter().filter(|h| h.next != 0) {
        let e = by.entry(h.next).or_default();
        match h.result {
            1 => e.0 += 1,
            2 => e.1 += 1,
            3 => e.2 += 1,
            _ => {}
        }
        e.3 = e.3.max(h.year);
        if h.elo > 0 {
            e.4 += 1;
            e.5 += h.elo as u64;
        }
    }
    for (mv, (w, d, b, year, rated, elo_sum)) in by {
        let Some(m) = board::to_shakmaty(pos, board::unpack(mv)) else { continue };
        let uci = m.to_uci(CastlingMode::Standard).to_string();
        if let Some(t) = acc.iter_mut().find(|t| t.uci == uci) {
            t.white += w;
            t.draws += d;
            t.black += b;
            t.year = t.year.max(year);
            t.rated += rated;
            t.elo_sum += elo_sum;
        } else {
            acc.push(TreeMove { uci, san: San::from_move(pos, &m).to_string(), white: w, draws: d, black: b, year, rated, elo_sum });
        }
    }
}

/// Header rows for hits, with the half-move where the match happens.
fn rows(root: &Path, picked: &[(u32, Hit)]) -> Result<Vec<Value>, String> {
    let refs: Vec<(u32, i64)> = picked.iter().map(|(db, h)| (*db, h.idx as i64 + 1)).collect();
    let rows: Vec<Row> = search::headers(root, &refs)?;
    Ok(rows
        .into_iter()
        .zip(picked.iter())
        .map(|(r, (_, h))| {
            let mut v = serde_json::to_value(r).unwrap_or(Value::Null);
            v["ply"] = json!(h.ply);
            v
        })
        .collect())
}

/// The reference panel: what was played from a position, and the strongest games that reached it.
/// Matches counted per database in a rating band before stopping: plenty for move statistics, and quick.
const RATED_SAMPLE: usize = 5_000;

pub fn position_req(root: &Path, ready: &[u32], req: &Value) -> Result<Value, String> {
    let started = Instant::now();
    let pos = position(req.get("fen").and_then(|v| v.as_str()).ok_or("Missing fen")?)?;
    let target_board = Board::from_position(&pos).ok_or("That position has too many pieces.")?;
    let limit = req.get("limit").and_then(|v| v.as_u64()).unwrap_or(50).clamp(1, 500) as usize;
    let dups = req.get("includeDuplicates").and_then(|v| v.as_bool()).unwrap_or(false);
    let gen = generation(req);
    let target = Target::exact(target_board);
    let mut moves: Vec<TreeMove> = Vec::new();
    let mut picked: Vec<(u32, Hit)> = Vec::new();
    let mut total = 0u64;
    let mut complete = true;
    // A rating band ("club level"): only games whose players average within it, sampled from the rating index.
    let band = match (req.get("minElo").and_then(|v| v.as_u64()), req.get("maxElo").and_then(|v| v.as_u64())) {
        (None, None) => None,
        (lo, hi) => Some((lo.unwrap_or(1).min(4000) as u16, hi.unwrap_or(4000).min(4000) as u16)),
    };
    if let Some((lo, hi)) = band {
        for db in dbs_of(req, ready) {
            let out = scan::scan_rated(&store::db_dir(root, db), &target, lo, hi, RATED_SAMPLE, dups, gen)?;
            complete &= out.complete;
            total += out.hits.len() as u64;
            moves_from_hits(&pos, &out.hits, &mut moves);
            picked.extend(out.hits.into_iter().map(|h| (db, h)));
        }
        moves.sort_by_key(|m| std::cmp::Reverse(m.white + m.draws + m.black));
        picked.sort_by_key(|(_, h)| std::cmp::Reverse(h.elo));
        picked.truncate(limit);
        return Ok(json!({
            "total": total,
            "exact": complete,
            "band": [lo, hi],
            "moves": moves.iter().map(crate::tree_json).collect::<Vec<_>>(),
            "games": rows(root, &picked)?,
            "ms": started.elapsed().as_secs_f64() * 1000.0,
        }));
    }
    for db in dbs_of(req, ready) {
        let dir = store::db_dir(root, db);
        let mut in_tree = Vec::new();
        tree::lookup(&dir, &pos, &mut in_tree).map_err(|e| e.to_string())?;
        let tree_total: u64 = in_tree.iter().map(|m| m.white + m.draws + m.black).sum();
        if tree_total >= COMMON {
            let out = scan::scan_strongest(&dir, &target, limit, dups, gen)?;
            complete &= out.complete;
            total += if out.complete { out.hits.len() as u64 } else { tree_total };
            if out.complete {
                moves_from_hits(&pos, &out.hits, &mut moves);
            } else {
                merge(&mut moves, in_tree);
            }
            picked.extend(out.hits.into_iter().map(|h| (db, h)));
        } else {
            let out = scan::scan_all(&dir, &target, dups, gen)?;
            total += out.hits.len() as u64;
            moves_from_hits(&pos, &out.hits, &mut moves);
            picked.extend(out.hits.into_iter().map(|h| (db, h)));
        }
    }
    moves.sort_by_key(|m| std::cmp::Reverse(m.white + m.draws + m.black));
    picked.sort_by_key(|(_, h)| std::cmp::Reverse(h.elo));
    picked.truncate(limit);
    Ok(json!({
        "total": total,
        "exact": complete,
        "moves": moves.iter().map(crate::tree_json).collect::<Vec<_>>(),
        "games": rows(root, &picked)?,
        "ms": started.elapsed().as_secs_f64() * 1000.0,
    }))
}

fn merge(acc: &mut Vec<TreeMove>, more: Vec<TreeMove>) {
    for m in more {
        if let Some(t) = acc.iter_mut().find(|t| t.uci == m.uci) {
            t.white += m.white;
            t.draws += m.draws;
            t.black += m.black;
            t.year = t.year.max(m.year);
            t.rated += m.rated;
            t.elo_sum += m.elo_sum;
        } else {
            acc.push(m);
        }
    }
}

#[derive(Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
struct MaterialReq {
    /// [white P N B R Q, black P N B R Q]
    lo: Option<[u8; 10]>,
    hi: Option<[u8; 10]>,
    pawn_diff: Option<(i8, i8)>,
    either: bool,
    min_moves: Option<u16>,
}

#[derive(Deserialize)]
struct PieceReq {
    /// "d5"
    square: String,
    /// "wP", "bN" ...
    piece: String,
}

fn parse_square(s: &str) -> Option<u8> {
    let b = s.trim().as_bytes();
    if b.len() != 2 || !(b'a'..=b'h').contains(&b[0]) || !(b'1'..=b'8').contains(&b[1]) {
        return None;
    }
    Some((b[1] - b'1') * 8 + (b[0] - b'a'))
}

fn parse_piece(s: &str) -> Option<u8> {
    let b = s.as_bytes();
    if b.len() != 2 {
        return None;
    }
    let colour = match b[0] {
        b'w' => 0,
        b'b' => board::BLACK,
        _ => return None,
    };
    let role = match b[1].to_ascii_uppercase() {
        b'P' => board::P,
        b'N' => board::N,
        b'B' => board::B,
        b'R' => board::R,
        b'Q' => board::Q,
        b'K' => board::K,
        _ => return None,
    };
    Some(role | colour)
}

fn material_of(v: Option<&Value>) -> Result<Option<Material>, String> {
    let Some(v) = v.filter(|v| !v.is_null()) else { return Ok(None) };
    let m: MaterialReq = serde_json::from_value(v.clone()).map_err(|e| format!("Bad material: {e}"))?;
    Ok(Some(Material {
        lo: m.lo.unwrap_or([0; 10]),
        hi: m.hi.unwrap_or([8, 10, 10, 10, 9, 8, 10, 10, 10, 9]),
        pawn_diff: m.pawn_diff,
        either: m.either,
        min_plies: m.min_moves.unwrap_or(0) * 2,
    }))
}

/// Partial-position and material searches: every matching game, strongest first, a page at a time.
pub fn pattern_req(root: &Path, ready: &[u32], req: &Value) -> Result<Value, String> {
    let started = Instant::now();
    let material = material_of(req.get("material"))?;
    let pieces: Vec<PieceReq> = req.get("pieces").and_then(|v| serde_json::from_value(v.clone()).ok()).unwrap_or_default();
    let mut need = Vec::new();
    for p in &pieces {
        need.push((parse_square(&p.square).ok_or(format!("Bad square {}", p.square))?, parse_piece(&p.piece).ok_or(format!("Bad piece {}", p.piece))?));
    }
    let turn = match req.get("turn").and_then(|v| v.as_str()) {
        Some("w") => Some(0),
        Some("b") => Some(1),
        _ => None,
    };
    let target = if !need.is_empty() || turn.is_some() {
        Target::partial(need, turn, material)
    } else if let Some(m) = material {
        Target::Material(m)
    } else {
        return Err("Set at least one piece or a material balance.".into());
    };
    let limit = req.get("limit").and_then(|v| v.as_u64()).unwrap_or(50).clamp(1, 500) as usize;
    let offset = req.get("offset").and_then(|v| v.as_u64()).unwrap_or(0) as usize;
    let dups = req.get("includeDuplicates").and_then(|v| v.as_bool()).unwrap_or(false);
    let gen = generation(req);
    let mut all: Vec<(u32, Hit)> = Vec::new();
    for db in dbs_of(req, ready) {
        let out = scan::scan_all(&store::db_dir(root, db), &target, dups, gen)?;
        all.extend(out.hits.into_iter().map(|h| (db, h)));
    }
    let total = all.len();
    let (mut w, mut d, mut b) = (0u64, 0u64, 0u64);
    for (_, h) in &all {
        match h.result {
            1 => w += 1,
            2 => d += 1,
            3 => b += 1,
            _ => {}
        }
    }
    all.sort_by_key(|(_, h)| std::cmp::Reverse(h.elo));
    let page: Vec<(u32, Hit)> = all.into_iter().skip(offset).take(limit).collect();
    Ok(json!({
        "total": total,
        "white": w,
        "draws": d,
        "black": b,
        "games": rows(root, &page)?,
        "more": offset + page.len() < total,
        "ms": started.elapsed().as_secs_f64() * 1000.0,
    }))
}

/// The opening report: main lines, results by year and rating, who plays it.
/// Games counted per database for the endings breakdown: the strongest first, which is plenty for shares.
const ENDINGS_SAMPLE: usize = 20_000;

/// The kind of endgame a final material count is, or None when it isn't an endgame (more than a rook and a minor
/// piece each, in total) or is too rare to name. Material is white P N B R Q, then black P N B R Q.
pub fn ending_kind(m: &[u8; 10]) -> Option<&'static str> {
    let pieces = |c: usize| (m[c + 1] as u32 + m[c + 2] as u32) * 3 + m[c + 3] as u32 * 5 + m[c + 4] as u32 * 9;
    if pieces(0) + pieces(5) > 26 {
        return None;
    }
    let side = |c: usize| (m[c + 1], m[c + 2], m[c + 3], m[c + 4]);
    let (w, b) = (side(0), side(5));
    let minors = |s: (u8, u8, u8, u8)| s.0 + s.1;
    Some(match (w, b) {
        ((0, 0, 0, 0), (0, 0, 0, 0)) => "pawn",
        (s, t) if s.3 > 0 || t.3 > 0 => "queen",
        ((0, 0, r1, 0), (0, 0, r2, 0)) if r1 > 0 && r2 > 0 => "rook",
        (s, t) if s.2 > 0 && t.2 > 0 && minors(s) + minors(t) > 0 => "rookMinor",
        (s, t) if (s.2 > 0 && t.2 == 0 && minors(t) > 0) || (t.2 > 0 && s.2 == 0 && minors(s) > 0) => "rookVsMinor",
        ((1, 0, 0, 0), (0, 1, 0, 0)) | ((0, 1, 0, 0), (1, 0, 0, 0)) => "knightVsBishop",
        ((0, 1, 0, 0), (0, 1, 0, 0)) => "bishops",
        ((1, 0, 0, 0), (1, 0, 0, 0)) => "knights",
        (s, t) if s.2 == 0 && t.2 == 0 && minors(s) + minors(t) > 0 => "minor",
        _ => "other",
    })
}

/// Which endgames the games through a position end in (PLAN-3 phase 24), classified by the material on the board
/// when each game ended, among the games that ended in an endgame.
pub fn endings_req(root: &Path, ready: &[u32], req: &Value) -> Result<Value, String> {
    let started = Instant::now();
    let pos = position(req.get("fen").and_then(|v| v.as_str()).ok_or("Missing fen")?)?;
    let target = Target::exact(Board::from_position(&pos).ok_or("That position has too many pieces.")?);
    let mut kinds: FxHashMap<&'static str, u64> = FxHashMap::default();
    // The strongest few games of each kind, as model endings.
    let mut examples: FxHashMap<&'static str, Vec<(u32, Hit)>> = FxHashMap::default();
    let (mut games, mut endgames) = (0u64, 0u64);
    let mut complete = true;
    for db in dbs_of(req, ready) {
        let dir = store::db_dir(root, db);
        let out = scan::scan_strongest(&dir, &target, ENDINGS_SAMPLE, false, 0)?;
        complete &= out.complete;
        let sigs = crate::sig::Sigs::open(&dir).map_err(|e| e.to_string())?;
        for h in &out.hits {
            games += 1;
            if let Some(k) = ending_kind(&sigs.get(h.idx as usize).material) {
                endgames += 1;
                *kinds.entry(k).or_default() += 1;
                let ex = examples.entry(k).or_default();
                if ex.len() < 5 {
                    ex.push((db, *h));
                }
            }
        }
    }
    let mut list: Vec<(&str, u64)> = kinds.into_iter().collect();
    list.sort_by_key(|(_, n)| std::cmp::Reverse(*n));
    Ok(json!({
        "games": games,
        "endgames": endgames,
        "exact": complete,
        "kinds": list
            .iter()
            .map(|(k, n)| Ok(json!({ "kind": k, "games": n, "examples": rows(root, examples.get(k).map(|v| v.as_slice()).unwrap_or(&[]))? })))
            .collect::<Result<Vec<_>, String>>()?,
        "ms": started.elapsed().as_secs_f64() * 1000.0,
    }))
}

#[cfg(test)]
mod ending_tests {
    use super::ending_kind;
    #[test]
    fn names_the_common_endgames() {
        // white P N B R Q, black P N B R Q
        assert_eq!(ending_kind(&[5, 0, 0, 1, 0, 4, 0, 0, 1, 0]), Some("rook"));
        assert_eq!(ending_kind(&[3, 0, 0, 0, 0, 3, 0, 0, 0, 0]), Some("pawn"));
        assert_eq!(ending_kind(&[4, 1, 0, 0, 0, 4, 0, 1, 0, 0]), Some("knightVsBishop"));
        assert_eq!(ending_kind(&[4, 0, 1, 0, 0, 4, 0, 1, 0, 0]), Some("bishops"));
        assert_eq!(ending_kind(&[2, 0, 0, 1, 0, 2, 1, 0, 0, 0]), Some("rookVsMinor"));
        assert_eq!(ending_kind(&[2, 0, 0, 0, 1, 2, 0, 0, 0, 1]), Some("queen"));
        // Still a middlegame: two rooks and a queen each.
        assert_eq!(ending_kind(&[6, 1, 1, 2, 1, 6, 1, 1, 2, 1]), None);
    }
}

/// Candidates checked per database for a mismatch: games in the rating band, before their headers are read.
const MISMATCH_SAMPLE: usize = 20_000;

/// Master against club player (PLAN-3 phase 26): decisive games through a position, of a given length, where the
/// winner is rated at least `minWinner` and at least `minGap` above the loser. Ratings come from the headers, so
/// games are first narrowed by their signature (result and length) and by average rating.
pub fn mismatches_req(root: &Path, ready: &[u32], req: &Value) -> Result<Value, String> {
    let started = Instant::now();
    let pos = position(req.get("fen").and_then(|v| v.as_str()).ok_or("Missing fen")?)?;
    let target = Target::exact(Board::from_position(&pos).ok_or("That position has too many pieces.")?);
    let min_winner = req.get("minWinner").and_then(|v| v.as_i64()).unwrap_or(2300);
    let min_gap = req.get("minGap").and_then(|v| v.as_i64()).unwrap_or(300);
    let min_plies = req.get("minMoves").and_then(|v| v.as_i64()).unwrap_or(20) * 2 - 1;
    let max_plies = req.get("maxMoves").and_then(|v| v.as_i64()).unwrap_or(50) * 2;
    let limit = req.get("limit").and_then(|v| v.as_u64()).unwrap_or(20).clamp(1, 100) as usize;
    // The average of a 2300 winner and a loser 300 or more below sits between these.
    let lo = ((min_winner - min_gap - 900) / 2 + min_winner / 2).max(1) as u16;
    // Capping the average keeps the loser a club player: a 2300 winner and an average of 2250 at most means a loser of
    // 2200 or less.
    let hi = req.get("maxAvg").and_then(|v| v.as_i64()).unwrap_or(2250).max(lo as i64) as u16;
    let mut found: Vec<Value> = Vec::new();
    let mut checked = 0usize;
    for db in dbs_of(req, ready) {
        let dir = store::db_dir(root, db);
        let out = scan::scan_rated(&dir, &target, lo, hi, MISMATCH_SAMPLE, false, 0)?;
        let sigs = crate::sig::Sigs::open(&dir).map_err(|e| e.to_string())?;
        let picked: Vec<(u32, Hit)> = out
            .hits
            .into_iter()
            .filter(|h| {
                let g = sigs.get(h.idx as usize);
                (g.result == store::RESULT_WHITE || g.result == store::RESULT_BLACK) && (g.plies as i64) >= min_plies && (g.plies as i64) <= max_plies
            })
            .map(|h| (db, h))
            .collect();
        checked += picked.len();
        for chunk in picked.chunks(2_000) {
            for row in rows(root, chunk)? {
                let (w, b) = (row.get("whiteElo").and_then(|v| v.as_i64()), row.get("blackElo").and_then(|v| v.as_i64()));
                let res = row.get("result").and_then(|v| v.as_str()).unwrap_or("");
                let (Some(w), Some(b)) = (w, b) else { continue };
                let (winner, loser) = if res == "1-0" { (w, b) } else if res == "0-1" { (b, w) } else { continue };
                if winner >= min_winner && winner - loser >= min_gap {
                    found.push(row);
                }
            }
            if found.len() >= limit * 2 {
                break;
            }
        }
    }
    // The weakest losers first: these show how club mistakes are punished.
    let lose_elo = |r: &Value| {
        let res = r.get("result").and_then(|v| v.as_str()).unwrap_or("");
        r.get(if res == "1-0" { "blackElo" } else { "whiteElo" }).and_then(|v| v.as_i64()).unwrap_or(0)
    };
    found.sort_by_key(lose_elo);
    found.truncate(limit);
    Ok(json!({ "games": found, "checked": checked, "ms": started.elapsed().as_secs_f64() * 1000.0 }))
}

pub fn report_req(root: &Path, ready: &[u32], req: &Value) -> Result<Value, String> {
    let started = Instant::now();
    let pos = position(req.get("fen").and_then(|v| v.as_str()).ok_or("Missing fen")?)?;
    let target = Target::exact(Board::from_position(&pos).ok_or("That position has too many pieces.")?);
    let dbs = dbs_of(req, ready);
    let mut hits: Vec<(u32, Hit)> = Vec::new();
    for db in &dbs {
        let out = scan::scan_all(&store::db_dir(root, *db), &target, false, 0)?;
        hits.extend(out.hits.into_iter().map(|h| (*db, h)));
    }
    let mut years: std::collections::BTreeMap<u16, [u64; 4]> = Default::default();
    let mut bands: std::collections::BTreeMap<u16, [u64; 4]> = Default::default();
    let mut score = [0u64; 3];
    for (_, h) in &hits {
        let r = match h.result {
            1 => 1,
            2 => 2,
            3 => 3,
            _ => 0,
        };
        if r > 0 {
            score[r - 1] += 1;
        }
        if h.year > 0 {
            let y = years.entry(h.year).or_default();
            y[0] += 1;
            if r > 0 {
                y[r] += 1;
            }
        }
        if h.elo > 0 {
            let band = (h.elo / 200 * 200).clamp(1200, 2600);
            let e = bands.entry(band).or_default();
            e[0] += 1;
            if r > 0 {
                e[r] += 1;
            }
        }
    }
    let mut moves = Vec::new();
    moves_from_hits(&pos, &hits.iter().map(|(_, h)| *h).collect::<Vec<_>>(), &mut moves);
    moves.sort_by_key(|m| std::cmp::Reverse(m.white + m.draws + m.black));

    // Who plays it: among the strongest 50,000 games that reach it.
    hits.sort_by_key(|(_, h)| std::cmp::Reverse(h.elo));
    let mut players: FxHashMap<(u32, i64), (String, u64, f64, u64)> = FxHashMap::default();
    let sample = hits.len().min(50_000);
    for db in &dbs {
        let ids: Vec<i64> = hits[..sample].iter().filter(|(d, _)| d == db).map(|(_, h)| h.idx as i64 + 1).collect();
        if ids.is_empty() {
            continue;
        }
        let conn = store::open_ro(&store::db_dir(root, *db)).map_err(|e| e.to_string())?;
        conn.execute_batch("create temp table if not exists picked (id integer primary key); delete from picked;").map_err(|e| e.to_string())?;
        {
            let mut st = conn.prepare("insert or ignore into picked (id) values (?)").map_err(|e| e.to_string())?;
            for id in &ids {
                st.execute([id]).map_err(|e| e.to_string())?;
            }
        }
        let mut st = conn
            .prepare("select g.white, pw.name, g.black, pb.name, g.result, coalesce(g.white_elo, 0), coalesce(g.black_elo, 0) from picked k join games g on g.id = k.id join players pw on pw.id = g.white join players pb on pb.id = g.black")
            .map_err(|e| e.to_string())?;
        let rows = st
            .query_map([], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, String>(1)?, r.get::<_, i64>(2)?, r.get::<_, String>(3)?, r.get::<_, i64>(4)?, r.get::<_, i64>(5)?, r.get::<_, i64>(6)?)))
            .map_err(|e| e.to_string())?;
        for row in rows {
            let (w, wn, b, bn, res, we, be) = row.map_err(|e| e.to_string())?;
            let (ws, bs) = match res {
                1 => (1.0, 0.0),
                2 => (0.5, 0.5),
                3 => (0.0, 1.0),
                _ => (0.0, 0.0),
            };
            for (id, name, pts, elo) in [(w, wn, ws, we), (b, bn, bs, be)] {
                if name == "?" {
                    continue;
                }
                let e = players.entry((*db, id)).or_insert((name, 0, 0.0, 0));
                e.1 += 1;
                e.2 += pts;
                e.3 = e.3.max(elo as u64);
            }
        }
    }
    let mut top: Vec<_> = players.into_values().collect();
    top.sort_by(|a, b| b.1.cmp(&a.1).then(b.3.cmp(&a.3)));
    top.truncate(15);

    // Main lines: the most played moves here, each followed down its most played continuation.
    let mut lines = Vec::new();
    for first in moves.iter().take(4) {
        let mut p = pos.clone();
        let Ok(m) = shakmaty::uci::UciMove::from_ascii(first.uci.as_bytes()).map_err(|_| ()).and_then(|u| u.to_move(&p).map_err(|_| ())) else { continue };
        let mut sans = vec![San::from_move(&p, &m).to_string()];
        p.play_unchecked(&m);
        for _ in 0..7 {
            let mut here = Vec::new();
            for db in &dbs {
                tree::lookup(&store::db_dir(root, *db), &p, &mut here).map_err(|e| e.to_string())?;
            }
            let Some(best) = here.into_iter().max_by_key(|t| t.white + t.draws + t.black) else { break };
            if best.white + best.draws + best.black < 3 {
                break;
            }
            let Ok(m) = shakmaty::uci::UciMove::from_ascii(best.uci.as_bytes()).map_err(|_| ()).and_then(|u| u.to_move(&p).map_err(|_| ())) else { break };
            sans.push(best.san.clone());
            p.play_unchecked(&m);
        }
        lines.push(json!({ "first": crate::tree_json(first), "moves": sans }));
    }

    Ok(json!({
        "total": hits.len(),
        "white": score[0],
        "draws": score[1],
        "black": score[2],
        "moves": moves.iter().map(crate::tree_json).collect::<Vec<_>>(),
        "lines": lines,
        "byYear": years.into_iter().map(|(y, v)| json!({ "year": y, "games": v[0], "white": v[1], "draws": v[2], "black": v[3] })).collect::<Vec<_>>(),
        "byRating": bands.into_iter().map(|(b, v)| json!({ "from": b, "games": v[0], "white": v[1], "draws": v[2], "black": v[3] })).collect::<Vec<_>>(),
        "players": top.into_iter().map(|(name, games, pts, peak)| json!({ "name": name, "games": games, "score": if games > 0 { (pts / games as f64 * 1000.0).round() / 10.0 } else { 0.0 }, "rating": if peak > 0 { Some(peak) } else { None } })).collect::<Vec<_>>(),
        "sample": sample,
        "ms": started.elapsed().as_secs_f64() * 1000.0,
    }))
}

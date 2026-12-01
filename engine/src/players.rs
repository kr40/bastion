//! The player explorer: every player in the reference databases, and one
//! player's page (results, rating history, openings, opponents, best wins),
//! plus head-to-head between two players. A player is a name (or several
//! spellings of one), matched without case across all databases.

use crate::board::{self, Board};
use crate::search;
use crate::sig::{self, Sigs};
use crate::store;
use memmap2::Mmap;
use rusqlite::types::Value;
use rusqlite::Connection;
use rustc_hash::FxHashMap;
use serde_json::{json, Value as Json};
use shakmaty::fen::Fen;
use shakmaty::san::San;
use shakmaty::{Chess, EnPassantMode, Position};
use std::collections::BTreeMap;
use std::fs::File;
use std::path::Path;
use std::time::Instant;

fn dbs_of(req: &Json, ready: &[u32]) -> Vec<u32> {
    match req.get("dbs").and_then(|v| v.as_array()) {
        Some(list) if !list.is_empty() => list.iter().filter_map(|v| v.as_u64()).map(|n| n as u32).filter(|d| ready.contains(d)).collect(),
        _ => ready.to_vec(),
    }
}

fn names_of(req: &Json, key: &str) -> Vec<String> {
    match req.get(key) {
        Some(Json::String(s)) => vec![s.trim().to_string()],
        Some(Json::Array(a)) => a.iter().filter_map(|v| v.as_str()).map(|s| s.trim().to_string()).filter(|s| !s.is_empty()).collect(),
        _ => vec![],
    }
}

/// Player ids in one database for a set of names (any case).
fn ids_for(conn: &Connection, names: &[String]) -> rusqlite::Result<Vec<i64>> {
    let mut out = Vec::new();
    let mut st = conn.prepare("select id from players where name = ? collate nocase")?;
    for n in names {
        for id in st.query_map([n], |r| r.get::<_, i64>(0))? {
            out.push(id?);
        }
    }
    out.sort_unstable();
    out.dedup();
    Ok(out)
}

fn id_list(ids: &[i64]) -> String {
    ids.iter().map(|i| i.to_string()).collect::<Vec<_>>().join(",")
}

/// The explorer: players matching a name, with their games, rating and years, merged across databases.
pub fn list(root: &Path, ready: &[u32], req: &Json) -> Result<Json, String> {
    let started = Instant::now();
    let q = req.get("query").and_then(|v| v.as_str()).unwrap_or("").trim().replace(['%', '_'], "");
    let contains = req.get("nameMode").and_then(|v| v.as_str()) == Some("contains");
    let min_games = req.get("minGames").and_then(|v| v.as_i64()).unwrap_or(1).max(1);
    let title = req.get("title").and_then(|v| v.as_str()).filter(|s| !s.is_empty()).map(|s| s.to_uppercase());
    let rating_from = req.get("ratingFrom").and_then(|v| v.as_i64());
    let rating_to = req.get("ratingTo").and_then(|v| v.as_i64());
    let sort = match req.get("sort").and_then(|v| v.as_str()) {
        Some("rating") => "s.peak",
        Some("name") => "p.name collate nocase",
        Some("recent") => "s.last_date",
        _ => "s.games",
    };
    let asc = sort == "p.name collate nocase";
    let limit = req.get("limit").and_then(|v| v.as_u64()).unwrap_or(50).clamp(1, 500) as usize;
    let offset = req.get("offset").and_then(|v| v.as_u64()).unwrap_or(0) as usize;
    let mut merged: FxHashMap<String, Json> = FxHashMap::default();
    let mut order: Vec<String> = Vec::new();
    for db in dbs_of(req, ready) {
        let conn = store::open_ro(&store::db_dir(root, db)).map_err(|e| e.to_string())?;
        let mut w = vec!["s.games >= ?".to_string()];
        let mut v: Vec<Value> = vec![Value::Integer(min_games)];
        if !q.is_empty() {
            w.push("p.name like ?".into());
            v.push(Value::Text(if contains { format!("%{q}%") } else { format!("{q}%") }));
        }
        if let Some(t) = &title {
            w.push("s.title = ?".into());
            v.push(Value::Text(t.clone()));
        }
        if let Some(r) = rating_from {
            w.push("s.peak >= ?".into());
            v.push(Value::Integer(r));
        }
        if let Some(r) = rating_to {
            w.push("s.peak <= ?".into());
            v.push(Value::Integer(r));
        }
        let mut non_person_filter = "p.name != '?'";
        if q.is_empty() && title.as_deref().map(|t| !t.eq_ignore_ascii_case("BOT")).unwrap_or(true) {
            non_person_filter = "upper(p.name) not in ('?', '', 'NN', 'N.N.', 'UNKNOWN', 'ANONYMOUS') and (s.title is null or upper(s.title) != 'BOT') and upper(p.name) not like 'BOT%' and upper(p.name) not like '% BOT'";
        }
        let sql = format!(
            "select p.name, s.games, s.wins, s.draws, s.losses, s.peak, s.peak_date, s.last_rating, s.last_date, s.first_year, s.last_year, s.title, s.fide
             from player_stats s join players p on p.id = s.id where {} and {non_person_filter} order by {sort} {}, s.id limit {}",
            w.join(" and "),
            if asc { "asc" } else { "desc" },
            offset + limit + 1
        );
        let mut st = conn.prepare(&sql).map_err(|e| format!("{e} (this database needs re-importing for the player explorer)"))?;
        let rows = st
            .query_map(rusqlite::params_from_iter(v.iter()), |r| {
                Ok((
                    r.get::<_, String>(0)?,
                    [r.get::<_, i64>(1)?, r.get::<_, i64>(2)?, r.get::<_, i64>(3)?, r.get::<_, i64>(4)?],
                    r.get::<_, Option<i64>>(5)?,
                    r.get::<_, Option<i64>>(7)?,
                    r.get::<_, Option<i64>>(8)?,
                    r.get::<_, Option<i64>>(9)?,
                    r.get::<_, Option<i64>>(10)?,
                    r.get::<_, Option<String>>(11)?,
                    r.get::<_, Option<i64>>(12)?,
                ))
            })
            .map_err(|e| e.to_string())?;
        for row in rows {
            let (name, n, peak, last, last_date, first, lastyear, title, fide) = row.map_err(|e| e.to_string())?;
            let key = name.to_lowercase();
            let e = merged.entry(key.clone()).or_insert_with(|| {
                order.push(key.clone());
                json!({ "name": name, "games": 0, "wins": 0, "draws": 0, "losses": 0, "peak": null, "rating": null, "ratingDate": 0, "firstYear": null, "lastYear": null, "title": null, "fide": null })
            });
            for (k, x) in [("games", n[0]), ("wins", n[1]), ("draws", n[2]), ("losses", n[3])] {
                e[k] = json!(e[k].as_i64().unwrap_or(0) + x);
            }
            if peak > e["peak"].as_i64() {
                e["peak"] = json!(peak);
            }
            if last_date.unwrap_or(0) >= e["ratingDate"].as_i64().unwrap_or(0) && last.is_some() {
                e["rating"] = json!(last);
                e["ratingDate"] = json!(last_date);
            }
            if first.is_some() && (e["firstYear"].is_null() || first < e["firstYear"].as_i64()) {
                e["firstYear"] = json!(first);
            }
            if lastyear > e["lastYear"].as_i64() {
                e["lastYear"] = json!(lastyear);
            }
            if title.is_some() {
                e["title"] = json!(title);
            }
            if fide.is_some() {
                e["fide"] = json!(fide);
            }
        }
    }
    let mut all: Vec<Json> = order.into_iter().filter_map(|k| merged.remove(&k)).collect();
    let key = |p: &Json| -> i64 {
        match sort {
            "s.peak" => p["peak"].as_i64().unwrap_or(0),
            "s.last_date" => p["ratingDate"].as_i64().unwrap_or(0),
            _ => p["games"].as_i64().unwrap_or(0),
        }
    };
    if asc {
        all.sort_by(|a, b| a["name"].as_str().unwrap_or("").to_lowercase().cmp(&b["name"].as_str().unwrap_or("").to_lowercase()));
    } else {
        all.sort_by_key(|p| std::cmp::Reverse(key(p)));
    }
    let more = all.len() > offset + limit;
    let page: Vec<Json> = all.into_iter().skip(offset).take(limit).collect();
    Ok(json!({ "players": page, "more": more, "ms": started.elapsed().as_secs_f64() * 1000.0 }))
}

struct Acc {
    games: i64,
    w: i64,
    d: i64,
    l: i64,
}

impl Acc {
    fn new() -> Acc {
        Acc { games: 0, w: 0, d: 0, l: 0 }
    }
    fn add(&mut self, score: f64) {
        self.games += 1;
        if score == 1.0 {
            self.w += 1;
        } else if score == 0.5 {
            self.d += 1;
        } else if score == 0.0 {
            self.l += 1;
        }
    }
    fn json(&self) -> Json {
        let decided = self.w + self.d + self.l;
        json!({ "games": self.games, "wins": self.w, "draws": self.d, "losses": self.l, "score": if decided > 0 { ((self.w as f64 + self.d as f64 / 2.0) / decided as f64 * 1000.0).round() / 10.0 } else { 0.0 } })
    }
}

/// The first `n` half-moves of a game, as packed moves.
fn opening_of(sigs: &Sigs, moves: &Mmap, idx: usize, n: usize) -> Vec<u16> {
    let g = sigs.get(idx);
    if g.flags & sig::SETUP != 0 {
        return vec![];
    }
    let bytes = &moves[g.moves_at as usize..g.moves_at as usize + g.bytes as usize];
    let mut b = Board::start();
    let mut out = Vec::with_capacity(n);
    let mut at = 0;
    while out.len() < n && at < bytes.len() {
        let Some((mv, used)) = b.decode(&bytes[at..]) else { break };
        at += used;
        out.push(board::pack(mv));
    }
    out
}

/// SAN and the resulting position for a list of packed moves from the start.
fn line_san(line: &[u16]) -> (Vec<String>, String) {
    let mut pos = Chess::default();
    let mut sans = Vec::new();
    for &p in line {
        let Some(m) = board::to_shakmaty(&pos, board::unpack(p)) else { break };
        sans.push(San::from_move(&pos, &m).to_string());
        pos.play_unchecked(&m);
    }
    (sans, Fen::from_position(pos, EnPassantMode::Legal).to_string())
}

/// One player's page.
pub fn page(root: &Path, ready: &[u32], req: &Json) -> Result<Json, String> {
    let started = Instant::now();
    let names = names_of(req, "names");
    if names.is_empty() {
        return Err("Missing names".into());
    }
    let depth = 6;
    let mut total = [Acc::new(), Acc::new()];
    let mut by_year: BTreeMap<i64, Acc> = BTreeMap::new();
    let mut history: BTreeMap<i64, (i64, i64)> = BTreeMap::new();
    let mut lines: [FxHashMap<Vec<u16>, Acc>; 2] = [FxHashMap::default(), FxHashMap::default()];
    let mut ecos: [BTreeMap<i64, Acc>; 2] = [BTreeMap::new(), BTreeMap::new()];
    let mut opponents: FxHashMap<String, (Acc, i64)> = FxHashMap::default();
    let mut wins: Vec<(i64, u32, i64)> = Vec::new();
    let mut title: Option<String> = None;
    let mut fide: Option<i64> = None;
    let mut top: Vec<(i64, i64)> = Vec::new();
    let mut found_name: Option<String> = None;
    for db in dbs_of(req, ready) {
        let dir = store::db_dir(root, db);
        let conn = store::open_ro(&dir).map_err(|e| e.to_string())?;
        let ids = ids_for(&conn, &names).map_err(|e| e.to_string())?;
        if ids.is_empty() {
            continue;
        }
        if found_name.is_none() {
            found_name = conn.query_row(&format!("select name from players where id = {}", ids[0]), [], |r| r.get(0)).ok();
        }
        let list = id_list(&ids);
        let sigs = Sigs::open(&dir).map_err(|e| e.to_string())?;
        let mf = File::open(dir.join("moves.bin")).map_err(|e| e.to_string())?;
        let moves = unsafe { Mmap::map(&mf) }.map_err(|e| e.to_string())?;
        let sql = format!(
            "select g.id, 0, g.result, g.white_elo, g.black_elo, g.date, g.year, g.eco, pb.name, g.white_title, g.white_fide, not {quick} from games g join players pb on pb.id = g.black join events e on e.id = g.event join sites s on s.id = g.site where g.white in ({list}) and g.flags & {dup} = 0
             union all
             select g.id, 1, g.result, g.black_elo, g.white_elo, g.date, g.year, g.eco, pw.name, g.black_title, g.black_fide, not {quick} from games g join players pw on pw.id = g.white join events e on e.id = g.event join sites s on s.id = g.site where g.black in ({list}) and g.flags & {dup} = 0",
            dup = store::FLAG_DUPLICATE,
            quick = store::NOT_CLASSICAL
        );
        let mut st = conn.prepare(&sql).map_err(|e| e.to_string())?;
        let rows = st
            .query_map([], |r| {
                Ok((
                    r.get::<_, i64>(0)?,
                    r.get::<_, i64>(1)? as usize,
                    r.get::<_, i64>(2)?,
                    r.get::<_, Option<i64>>(3)?,
                    r.get::<_, Option<i64>>(4)?,
                    r.get::<_, i64>(5)?,
                    r.get::<_, i64>(6)?,
                    r.get::<_, Option<i64>>(7)?,
                    r.get::<_, String>(8)?,
                    r.get::<_, Option<String>>(9)?,
                    r.get::<_, Option<i64>>(10)?,
                    r.get::<_, bool>(11)?,
                ))
            })
            .map_err(|e| e.to_string())?;
        for row in rows {
            let (id, colour, result, elo, opp_elo, date, year, eco, opp, t, f, classical) = row.map_err(|e| e.to_string())?;
            let score = match (result, colour) {
                (1, 0) | (3, 1) => 1.0,
                (2, _) => 0.5,
                (1, 1) | (3, 0) => 0.0,
                _ => -1.0,
            };
            total[colour].add(score);
            if year > 0 {
                by_year.entry(year).or_insert_with(Acc::new).add(score);
            }
            if let Some(e) = elo {
                if date > 0 {
                    let h = history.entry(date / 100).or_insert((0, 0));
                    h.0 += e;
                    h.1 += 1;
                }
                // The peak counts classical games only; the three highest are kept and the third is the peak.
                if classical && date > 0 {
                    top.push((e, date));
                    top.sort_by(|a, b| b.0.cmp(&a.0).then(a.1.cmp(&b.1)));
                    top.truncate(3);
                }
            }
            if let Some(e) = eco {
                ecos[colour].entry(e).or_insert_with(Acc::new).add(score);
            }
            let line = opening_of(&sigs, &moves, (id - 1) as usize, depth);
            if line.len() == depth {
                lines[colour].entry(line).or_insert_with(Acc::new).add(score);
            }
            let o = opponents.entry(opp.clone()).or_insert((Acc::new(), 0));
            o.0.add(score);
            o.1 = o.1.max(opp_elo.unwrap_or(0));
            if score == 1.0 {
                wins.push((opp_elo.unwrap_or(0), db, id));
            }
            if t.is_some() {
                title = t;
            }
            if f.is_some() {
                fide = f;
            }
        }
    }
    let Some(name) = found_name else {
        return Ok(json!({ "found": false }));
    };
    let top_lines = |m: &FxHashMap<Vec<u16>, Acc>| -> Vec<Json> {
        let mut v: Vec<(&Vec<u16>, &Acc)> = m.iter().collect();
        v.sort_by_key(|(_, a)| std::cmp::Reverse(a.games));
        v.into_iter()
            .take(12)
            .map(|(line, a)| {
                let (sans, fen) = line_san(line);
                let mut j = a.json();
                j["moves"] = json!(sans);
                j["fen"] = json!(fen);
                j
            })
            .collect()
    };
    let top_ecos = |m: &BTreeMap<i64, Acc>| -> Vec<Json> {
        let mut v: Vec<(&i64, &Acc)> = m.iter().collect();
        v.sort_by_key(|(_, a)| std::cmp::Reverse(a.games));
        v.into_iter()
            .take(12)
            .map(|(e, a)| {
                let mut j = a.json();
                j["eco"] = json!(store::format_eco(*e));
                j
            })
            .collect()
    };
    let mut opp: Vec<(String, (Acc, i64))> = opponents.into_iter().filter(|(n, _)| n != "?").collect();
    opp.sort_by_key(|(_, (a, _))| std::cmp::Reverse(a.games));
    wins.sort_by_key(|w| std::cmp::Reverse(w.0));
    let best: Vec<(u32, i64)> = wins.iter().take(10).map(|w| (w.1, w.2)).collect();
    let mut all = Acc::new();
    for t in &total {
        all.games += t.games;
        all.w += t.w;
        all.d += t.d;
        all.l += t.l;
    }
    Ok(json!({
        "found": true,
        "name": name,
        "title": title,
        "fide": fide,
        "total": all.json(),
        "white": total[0].json(),
        "black": total[1].json(),
        "peak": top.last().filter(|_| name.contains(',')).map(|p| json!({ "rating": p.0, "date": store::format_date(p.1) })),
        "firstYear": by_year.keys().next(),
        "lastYear": by_year.keys().next_back(),
        "byYear": by_year.iter().map(|(y, a)| { let mut j = a.json(); j["year"] = json!(y); j }).collect::<Vec<_>>(),
        "ratingHistory": history.iter().map(|(m, (sum, n))| json!({ "month": format!("{}-{:02}", m / 100, (m % 100).max(1)), "rating": sum / n })).collect::<Vec<_>>(),
        "openings": { "white": top_lines(&lines[0]), "black": top_lines(&lines[1]) },
        "ecos": { "white": top_ecos(&ecos[0]), "black": top_ecos(&ecos[1]) },
        "opponents": opp.iter().take(15).map(|(n, (a, r))| { let mut j = a.json(); j["name"] = json!(n); j["rating"] = json!(if *r > 0 { Some(*r) } else { None }); j }).collect::<Vec<_>>(),
        "bestWins": search::headers(root, &best)?,
        "ms": started.elapsed().as_secs_f64() * 1000.0,
    }))
}

/// Games between two players and the score.
pub fn head_to_head(root: &Path, ready: &[u32], req: &Json) -> Result<Json, String> {
    let a = names_of(req, "a");
    let b = names_of(req, "b");
    if a.is_empty() || b.is_empty() {
        return Err("Missing players".into());
    }
    let mut refs: Vec<(u32, i64)> = Vec::new();
    let mut score = Acc::new();
    for db in dbs_of(req, ready) {
        let conn = store::open_ro(&store::db_dir(root, db)).map_err(|e| e.to_string())?;
        let (ia, ib) = (ids_for(&conn, &a).map_err(|e| e.to_string())?, ids_for(&conn, &b).map_err(|e| e.to_string())?);
        if ia.is_empty() || ib.is_empty() {
            continue;
        }
        let (la, lb) = (id_list(&ia), id_list(&ib));
        let sql = format!(
            "select id, result, white in ({la}) from games where ((white in ({la}) and black in ({lb})) or (white in ({lb}) and black in ({la}))) and flags & {} = 0 order by date desc",
            store::FLAG_DUPLICATE
        );
        let mut st = conn.prepare(&sql).map_err(|e| e.to_string())?;
        let rows = st.query_map([], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, i64>(1)?, r.get::<_, bool>(2)?))).map_err(|e| e.to_string())?;
        for row in rows {
            let (id, result, a_white) = row.map_err(|e| e.to_string())?;
            score.add(match (result, a_white) {
                (1, true) | (3, false) => 1.0,
                (2, _) => 0.5,
                (1, false) | (3, true) => 0.0,
                _ => -1.0,
            });
            refs.push((db, id));
        }
    }
    let shown: Vec<(u32, i64)> = refs.iter().take(200).copied().collect();
    Ok(json!({ "score": score.json(), "games": search::headers(root, &shown)? }))
}

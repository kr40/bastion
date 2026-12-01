//! Header search, single games, and duplicate marking.

use crate::board::{self, Board};
use crate::sig::{self, Sigs};
use crate::store::{self, *};
use memmap2::Mmap;
use rusqlite::types::Value;
use rusqlite::Connection;
use rustc_hash::FxHashSet;
use serde::{Deserialize, Serialize};
use serde_json::json;
use shakmaty::fen::Fen;
use shakmaty::san::San;
use shakmaty::{CastlingMode, Chess, Position};
use std::cmp::Ordering;
use std::fs::File;
use std::path::Path;

#[derive(Deserialize, Default, Clone)]
#[serde(rename_all = "camelCase", default)]
pub struct Query {
    pub dbs: Option<Vec<u32>>,
    /// Either colour.
    pub player: Option<String>,
    pub white: Option<String>,
    pub black: Option<String>,
    /// "starts" (default) or "contains".
    pub name_mode: Option<String>,
    /// Together with `player`: "white" or "black" restricts which side they played.
    pub player_color: Option<String>,
    pub event: Option<String>,
    pub site: Option<String>,
    pub year_from: Option<i64>,
    pub year_to: Option<i64>,
    /// Both players at least / at most.
    pub elo_from: Option<i64>,
    pub elo_to: Option<i64>,
    pub avg_from: Option<i64>,
    pub avg_to: Option<i64>,
    pub eco_from: Option<String>,
    pub eco_to: Option<String>,
    /// "1-0", "0-1", "1/2-1/2", or "decisive".
    pub result: Option<String>,
    pub moves_from: Option<i64>,
    pub moves_to: Option<i64>,
    /// GM, IM ... either player.
    pub title: Option<String>,
    pub annotated: Option<bool>,
    pub include_duplicates: Option<bool>,
    /// date | white | black | whiteElo | blackElo | avgElo | eco | moves | result | event
    pub sort: Option<String>,
    /// asc | desc
    pub dir: Option<String>,
    pub page: Option<u64>,
    pub page_size: Option<u64>,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct Row {
    pub db: u32,
    pub id: i64,
    pub white: String,
    pub black: String,
    pub white_elo: Option<i64>,
    pub black_elo: Option<i64>,
    pub avg_elo: Option<i64>,
    pub white_title: Option<String>,
    pub black_title: Option<String>,
    pub result: String,
    pub date: String,
    #[serde(skip)]
    pub date_num: i64,
    pub year: Option<i64>,
    pub event: String,
    pub site: String,
    pub round: Option<String>,
    pub eco: Option<String>,
    #[serde(skip)]
    pub eco_num: Option<i64>,
    pub plies: i64,
    pub flags: i64,
}

fn like_value(s: &str, contains: bool) -> String {
    let t = s.trim().replace(['%', '_'], "");
    // "=Carlsen, Magnus" asks for exactly that name.
    if let Some(exact) = t.strip_prefix('=') {
        return exact.trim().to_string();
    }
    if contains {
        format!("%{t}%")
    } else {
        format!("{t}%")
    }
}

fn sort_column(sort: &str) -> &'static str {
    match sort {
        "white" => "(select name from players where id = g.white)",
        "black" => "(select name from players where id = g.black)",
        "whiteElo" => "g.white_elo",
        "blackElo" => "g.black_elo",
        "avgElo" => "g.avg_elo",
        "eco" => "g.eco",
        "moves" => "g.plies",
        "result" => "g.result",
        "event" => "(select name from events where id = g.event)",
        _ => "g.date",
    }
}

/// What a filter is, for estimating how many games it lets through.
#[derive(Clone)]
enum Est {
    /// Players matching a name pattern; `either` counts both colours.
    Players { pattern: String, share: f64 },
    Events(String),
    EcoRange(i64, i64),
    DateRange(i64, i64),
    /// Rating band of one side ("white", "black", "avg"), at least (`true`) or at most a value.
    Elo(&'static str, bool, i64),
    Plies(bool, i64),
    /// No index and no statistics: a fixed guess.
    Fixed(f64),
}

/// One condition of a search, written twice: as is, and with its column's index switched
/// off (a unary + in front of the column), so the query planner can be steered.
#[derive(Clone)]
struct Term {
    on: String,
    off: String,
    values: Vec<Value>,
    est: Est,
    indexed: bool,
}

fn term(on: String, off: String, values: Vec<Value>, est: Est, indexed: bool) -> Term {
    Term { on, off, values, est, indexed }
}

/// Every condition of a query (the same for every database).
fn terms(q: &Query) -> Vec<Term> {
    let mut t: Vec<Term> = Vec::new();
    let contains = q.name_mode.as_deref() == Some("contains");
    let exact = q.name_mode.as_deref() == Some("exact");
    let like_value = |p: &str, contains: bool| if exact { like_value(&format!("={p}"), false) } else { like_value(p, contains) };
    let sub = "(select id from players where name like ?)";
    let players = |col: &str, p: &str, share: f64| -> Term {
        let pat = like_value(p, contains);
        term(format!("g.{col} in {sub}"), format!("+g.{col} in {sub}"), vec![Value::Text(pat.clone())], Est::Players { pattern: pat, share }, true)
    };
    if let Some(p) = q.player.as_deref().filter(|s| !s.trim().is_empty()) {
        match q.player_color.as_deref() {
            Some("white") => t.push(players("white", p, 0.5)),
            Some("black") => t.push(players("black", p, 0.5)),
            _ => {
                let pat = like_value(p, contains);
                t.push(term(
                    format!("(g.white in {sub} or g.black in {sub})"),
                    format!("(+g.white in {sub} or +g.black in {sub})"),
                    vec![Value::Text(pat.clone()), Value::Text(pat.clone())],
                    Est::Players { pattern: pat, share: 1.0 },
                    true,
                ));
            }
        }
    }
    if let Some(p) = q.white.as_deref().filter(|s| !s.trim().is_empty()) {
        t.push(players("white", p, 0.5));
    }
    if let Some(p) = q.black.as_deref().filter(|s| !s.trim().is_empty()) {
        t.push(players("black", p, 0.5));
    }
    if let Some(e) = q.event.as_deref().filter(|s| !s.trim().is_empty()) {
        let pat = like_value(e, true);
        let sq = "(select id from events where name like ?)";
        t.push(term(format!("g.event in {sq}"), format!("+g.event in {sq}"), vec![Value::Text(pat.clone())], Est::Events(pat), true));
    }
    if let Some(e) = q.site.as_deref().filter(|s| !s.trim().is_empty()) {
        let sq = "g.site in (select id from sites where name like ?)".to_string();
        t.push(term(sq.clone(), sq, vec![Value::Text(like_value(e, true))], Est::Fixed(0.2), false));
    }
    if q.year_from.is_some() || q.year_to.is_some() {
        let lo = q.year_from.map(|y| y * 10000).unwrap_or(1);
        let hi = q.year_to.map(|y| y * 10000 + 9999).unwrap_or(99_999_999);
        t.push(term("g.date between ? and ?".into(), "+g.date between ? and ?".into(), vec![Value::Integer(lo), Value::Integer(hi)], Est::DateRange(lo / 10000, hi / 10000), true));
    }
    let elo = |t: &mut Vec<Term>, col: &'static str, side: &'static str, at_least: bool, v: i64| {
        let op = if at_least { ">=" } else { "<=" };
        t.push(term(format!("g.{col} {op} ?"), format!("+g.{col} {op} ?"), vec![Value::Integer(v)], Est::Elo(side, at_least, v), true));
    };
    if let Some(e) = q.elo_from {
        elo(&mut t, "white_elo", "white", true, e);
        elo(&mut t, "black_elo", "black", true, e);
    }
    if let Some(e) = q.elo_to {
        elo(&mut t, "white_elo", "white", false, e);
        elo(&mut t, "black_elo", "black", false, e);
    }
    if let Some(e) = q.avg_from {
        elo(&mut t, "avg_elo", "avg", true, e);
    }
    if let Some(e) = q.avg_to {
        elo(&mut t, "avg_elo", "avg", false, e);
    }
    let eco_from = q.eco_from.as_deref().and_then(parse_eco_loose);
    let eco_to = q.eco_to.as_deref().and_then(|s| parse_eco_loose(s).map(|e| e + span_of(s)));
    let eco = match (eco_from, eco_to) {
        (Some(a), None) => Some((a, a + span_of(q.eco_from.as_deref().unwrap_or("")))),
        (a, Some(b)) => Some((a.unwrap_or(0), b)),
        _ => None,
    };
    if let Some((a, b)) = eco {
        t.push(term("g.eco between ? and ?".into(), "+g.eco between ? and ?".into(), vec![Value::Integer(a), Value::Integer(b)], Est::EcoRange(a, b), true));
    }
    let fixed = |t: &mut Vec<Term>, sql: String, f: f64| t.push(term(sql.clone(), sql, vec![], Est::Fixed(f), false));
    match q.result.as_deref() {
        Some("1-0") => fixed(&mut t, format!("g.result = {RESULT_WHITE}"), 0.38),
        Some("0-1") => fixed(&mut t, format!("g.result = {RESULT_BLACK}"), 0.3),
        Some("1/2-1/2") => fixed(&mut t, format!("g.result = {RESULT_DRAW}"), 0.32),
        Some("decisive") => fixed(&mut t, format!("g.result in ({RESULT_WHITE}, {RESULT_BLACK})"), 0.68),
        _ => {}
    }
    if let Some(m) = q.moves_from {
        t.push(term("g.plies >= ?".into(), "+g.plies >= ?".into(), vec![Value::Integer(m * 2 - 1)], Est::Plies(true, m * 2 - 1), true));
    }
    if let Some(m) = q.moves_to {
        t.push(term("g.plies <= ?".into(), "+g.plies <= ?".into(), vec![Value::Integer(m * 2)], Est::Plies(false, m * 2), true));
    }
    if let Some(ti) = q.title.as_deref().filter(|s| !s.trim().is_empty()) {
        let u = ti.trim().to_uppercase();
        t.push(term("(g.white_title = ? or g.black_title = ?)".into(), "(g.white_title = ? or g.black_title = ?)".into(), vec![Value::Text(u.clone()), Value::Text(u)], Est::Fixed(0.05), false));
    }
    if q.annotated == Some(true) {
        fixed(&mut t, format!("g.flags & {} != 0", FLAG_COMMENTS | FLAG_VARIATIONS), 0.05);
    }
    if q.include_duplicates != Some(true) {
        fixed(&mut t, format!("g.flags & {FLAG_DUPLICATE} = 0"), 0.98);
    }
    t
}

/// "B" covers B00-B99, "B9" covers B90-B99, "B90" just B90.
fn span_of(s: &str) -> i64 {
    match s.trim().len() {
        1 => 99,
        2 => 9,
        _ => 0,
    }
}

/// The share of the database's games a condition lets through, from the counts stored at import.
fn fraction(conn: &Connection, total: f64, est: &Est) -> f64 {
    let q = |sql: &str, params: &[Value]| -> Option<f64> { conn.query_row(sql, rusqlite::params_from_iter(params.iter()), |r| r.get::<_, Option<f64>>(0)).ok().flatten() };
    let n = match est {
        Est::Players { pattern, share } => q("select coalesce(sum(s.games), 0) from stat_players s where s.id in (select id from players where name like ?)", &[Value::Text(pattern.clone())]).map(|x| x * share),
        Est::Events(pattern) => q("select coalesce(sum(s.games), 0) from stat_events s where s.id in (select id from events where name like ?)", &[Value::Text(pattern.clone())]),
        Est::EcoRange(a, b) => q("select coalesce(sum(games), 0) from stat_eco where eco between ? and ?", &[Value::Integer(*a), Value::Integer(*b)]),
        Est::DateRange(a, b) => q("select coalesce(sum(games), 0) from stat_year where year between ? and ?", &[Value::Integer(*a), Value::Integer(*b)]),
        Est::Elo(side, at_least, v) => {
            let col = match *side {
                "white" => "white",
                "black" => "black",
                _ => "avg",
            };
            let op = if *at_least { ">=" } else { "<=" };
            q(&format!("select coalesce(sum({col}), 0) from stat_elo where bucket {op} ?"), &[Value::Integer(v / 100)])
        }
        Est::Plies(at_least, v) => {
            let op = if *at_least { ">=" } else { "<=" };
            q(&format!("select coalesce(sum(games), 0) from stat_plies where bucket {op} ?"), &[Value::Integer(v / 10)])
        }
        Est::Fixed(f) => return *f,
    };
    match n {
        Some(n) => (n / total.max(1.0)).clamp(0.0, 1.0),
        // No statistics tables (an older database): a middling guess. No match at all counts as zero, so the filter drives.
        None => 0.1,
    }
}

/// The index that gives rows already in the order asked for, if there is one.
fn sort_index(sort: &str) -> Option<&'static str> {
    match sort {
        "date" => Some("games_date"),
        "whiteElo" => Some("games_welo"),
        "blackElo" => Some("games_belo"),
        "avgElo" => Some("games_avg"),
        "eco" => Some("games_eco"),
        "moves" => Some("games_plies"),
        _ => None,
    }
}

/// Above this many expected matches it's quicker to walk the sort order and test each game
/// (the first page turns up early) than to collect every match and sort them.
const WALK_ABOVE: f64 = 20_000.0;

struct Plan {
    from: String,
    clause: String,
    values: Vec<Value>,
    expected: f64,
}

/// Chooses how to run a query on one database: either walk the index of the sort column, or
/// start from the most selective filter's index and switch the others off.
fn plan(conn: &Connection, ts: &[Term], sort: &str) -> Plan {
    let total = store::meta_get(conn, "games").max(1) as f64;
    let fr: Vec<f64> = ts.iter().map(|t| fraction(conn, total, &t.est)).collect();
    let expected = total * fr.iter().product::<f64>();
    let driver = ts.iter().enumerate().filter(|(_, t)| t.indexed).min_by(|a, b| fr[a.0].partial_cmp(&fr[b.0]).unwrap_or(std::cmp::Ordering::Equal)).map(|(i, _)| i);
    let walk = sort_index(sort).filter(|_| expected > WALK_ABOVE || driver.is_none());
    let mut parts = Vec::new();
    let mut values = Vec::new();
    for (i, t) in ts.iter().enumerate() {
        parts.push(if walk.is_some() || Some(i) == driver { t.on.clone() } else { t.off.clone() });
        values.extend(t.values.iter().cloned());
    }
    Plan {
        from: match walk {
            Some(ix) => format!("games g indexed by {ix}"),
            None => "games g".into(),
        },
        clause: if parts.is_empty() { String::new() } else { format!("where {}", parts.join(" and ")) },
        values,
        expected,
    }
}

/// "B9" -> 190, "b90" -> 190, "C" -> 200.
fn parse_eco_loose(s: &str) -> Option<i64> {
    let t = s.trim().to_uppercase();
    match t.len() {
        1 => parse_eco(&format!("{t}00")),
        2 => parse_eco(&format!("{t}0")),
        _ => parse_eco(&t),
    }
}

pub const SELECT: &str = "select g.id, pw.name, pb.name, g.white_elo, g.black_elo, g.avg_elo, g.white_title, g.black_title, g.result, g.date, g.year, e.name, s.name, g.round, g.eco, g.plies, g.flags
  from games g join players pw on pw.id = g.white join players pb on pb.id = g.black join events e on e.id = g.event join sites s on s.id = g.site";

pub fn read_row(db: u32, r: &rusqlite::Row) -> rusqlite::Result<Row> {
    let date: i64 = r.get(9)?;
    let eco: Option<i64> = r.get(14)?;
    let year: i64 = r.get(10)?;
    Ok(Row {
        db,
        id: r.get(0)?,
        white: r.get(1)?,
        black: r.get(2)?,
        white_elo: r.get(3)?,
        black_elo: r.get(4)?,
        avg_elo: r.get(5)?,
        white_title: r.get(6)?,
        black_title: r.get(7)?,
        result: format_result(r.get(8)?).into(),
        date: format_date(date),
        date_num: date,
        year: if year > 0 { Some(year) } else { None },
        event: r.get(11)?,
        site: r.get(12)?,
        round: r.get(13)?,
        eco: eco.map(format_eco),
        eco_num: eco,
        plies: r.get(15)?,
        flags: r.get(16)?,
    })
}

fn compare(a: &Row, b: &Row, sort: &str) -> Ordering {
    let o = |x: Option<i64>, y: Option<i64>| x.cmp(&y);
    match sort {
        "white" => a.white.to_lowercase().cmp(&b.white.to_lowercase()),
        "black" => a.black.to_lowercase().cmp(&b.black.to_lowercase()),
        "whiteElo" => o(a.white_elo, b.white_elo),
        "blackElo" => o(a.black_elo, b.black_elo),
        "avgElo" => o(a.avg_elo, b.avg_elo),
        "eco" => o(a.eco_num, b.eco_num),
        "moves" => a.plies.cmp(&b.plies),
        "result" => a.result.cmp(&b.result),
        "event" => a.event.to_lowercase().cmp(&b.event.to_lowercase()),
        _ => a.date_num.cmp(&b.date_num),
    }
}

pub fn search(root: &Path, ready: &[u32], q: &Query) -> Result<serde_json::Value, String> {
    let dbs: Vec<u32> = match &q.dbs {
        Some(list) if !list.is_empty() => list.iter().copied().filter(|d| ready.contains(d)).collect(),
        _ => ready.to_vec(),
    };
    let size = q.page_size.unwrap_or(50).clamp(1, 500);
    let page = q.page.unwrap_or(0);
    let sort = q.sort.clone().unwrap_or_else(|| "date".into());
    let desc = q.dir.as_deref() != Some("asc");
    let ts = terms(q);
    let col = sort_column(&sort);
    let dir = if desc { "desc" } else { "asc" };
    // Each database gives its first (page + 1) pages; they're merged and the asked-for page cut out.
    let want = (page + 1) * size + 1;
    let started = std::time::Instant::now();
    let mut rows: Vec<Row> = Vec::new();
    for db in &dbs {
        let conn = store::open_ro(&store::db_dir(root, *db)).map_err(|e| e.to_string())?;
        let p = plan(&conn, &ts, &sort);
        if sort_index(&sort).is_none() && p.expected > 200_000.0 {
            return Err("Too many games match to sort by name or event. Narrow the search, or sort by another column.".into());
        }
        let sql = format!("{SELECT} where g.id in (select g.id from {} {} order by {col} {dir}, g.id {dir} limit {want}) order by {col} {dir}, g.id {dir}", p.from, p.clause);
        let mut st = conn.prepare(&sql).map_err(|e| e.to_string())?;
        let found = st.query_map(rusqlite::params_from_iter(p.values.iter()), |r| read_row(*db, r)).map_err(|e| e.to_string())?;
        for r in found {
            rows.push(r.map_err(|e| e.to_string())?);
        }
    }
    rows.sort_by(|a, b| {
        let o = compare(a, b, &sort).then(a.id.cmp(&b.id)).then(a.db.cmp(&b.db));
        if desc {
            o.reverse()
        } else {
            o
        }
    });
    let start = (page * size) as usize;
    let more = rows.len() > start + size as usize;
    let page_rows: Vec<Row> = rows.into_iter().skip(start).take(size as usize).collect();
    Ok(json!({ "games": page_rows, "more": more, "ms": started.elapsed().as_secs_f64() * 1000.0 }))
}

/// How many games match, for the result line. Kept separate since it reads every match.
pub fn count(root: &Path, ready: &[u32], q: &Query) -> Result<u64, String> {
    let dbs: Vec<u32> = match &q.dbs {
        Some(list) if !list.is_empty() => list.iter().copied().filter(|d| ready.contains(d)).collect(),
        _ => ready.to_vec(),
    };
    let ts = terms(q);
    let mut n = 0u64;
    for db in dbs {
        let conn = store::open_ro(&store::db_dir(root, db)).map_err(|e| e.to_string())?;
        if ts.iter().all(|t| matches!(t.est, Est::Fixed(f) if f > 0.9)) {
            n += store::meta_get(&conn, "games") as u64;
            continue;
        }
        let p = plan(&conn, &ts, "");
        let c: i64 = conn.query_row(&format!("select count(*) from {} {}", p.from, p.clause), rusqlite::params_from_iter(p.values.iter()), |r| r.get(0)).map_err(|e| e.to_string())?;
        n += c as u64;
    }
    Ok(n)
}

/// Statistics for every game a search matches: results, ratings, years and
/// length. Reads at most `cap` games (the result says when it stopped short).
pub fn stats(root: &Path, ready: &[u32], q: &Query, cap: u64) -> Result<serde_json::Value, String> {
    let dbs: Vec<u32> = match &q.dbs {
        Some(list) if !list.is_empty() => list.iter().copied().filter(|d| ready.contains(d)).collect(),
        _ => ready.to_vec(),
    };
    let started = std::time::Instant::now();
    let ts = terms(q);
    let (mut games, mut white, mut draws, mut black, mut unknown) = (0u64, 0u64, 0u64, 0u64, 0u64);
    let mut years: std::collections::BTreeMap<i64, u64> = Default::default();
    let mut ratings: std::collections::BTreeMap<i64, u64> = Default::default();
    let mut lengths: std::collections::BTreeMap<i64, u64> = Default::default();
    let (mut rated, mut rating_sum, mut plies_sum, mut decisive_plies, mut decisive) = (0u64, 0i64, 0i64, 0i64, 0u64);
    let mut capped = false;
    'outer: for db in dbs {
        let conn = store::open_ro(&store::db_dir(root, db)).map_err(|e| e.to_string())?;
        let p = plan(&conn, &ts, "");
        let sql = format!("select g.result, g.year, g.avg_elo, g.plies from {} {}", p.from, p.clause);
        let mut st = conn.prepare(&sql).map_err(|e| e.to_string())?;
        let mut rows = st.query(rusqlite::params_from_iter(p.values.iter())).map_err(|e| e.to_string())?;
        while let Some(r) = rows.next().map_err(|e| e.to_string())? {
            if games >= cap {
                capped = true;
                break 'outer;
            }
            games += 1;
            let result: i64 = r.get(0).unwrap_or(0);
            let year: i64 = r.get(1).unwrap_or(0);
            let elo: Option<i64> = r.get(2).unwrap_or(None);
            let plies: i64 = r.get(3).unwrap_or(0);
            match result {
                1 => white += 1,
                2 => draws += 1,
                3 => black += 1,
                _ => unknown += 1,
            }
            if year > 0 {
                *years.entry(year).or_default() += 1;
            }
            if let Some(e) = elo.filter(|e| *e > 0) {
                rated += 1;
                rating_sum += e;
                *ratings.entry(e / 100 * 100).or_default() += 1;
            }
            plies_sum += plies;
            if result == 1 || result == 3 {
                decisive += 1;
                decisive_plies += plies;
            }
            *lengths.entry(((plies + 1) / 2 / 10 * 10).min(150)).or_default() += 1;
        }
    }
    let pairs = |m: &std::collections::BTreeMap<i64, u64>| m.iter().map(|(k, v)| json!([k, v])).collect::<Vec<_>>();
    Ok(json!({
        "games": games,
        "capped": capped,
        "results": { "white": white, "draws": draws, "black": black, "unknown": unknown },
        "years": pairs(&years),
        "ratings": pairs(&ratings),
        "lengths": pairs(&lengths),
        "avgRating": if rated > 0 { Some(rating_sum / rated as i64) } else { None },
        "avgMoves": if games > 0 { Some((plies_sum as f64 / games as f64 / 2.0 * 10.0).round() / 10.0) } else { None },
        "avgDecisiveMoves": if decisive > 0 { Some((decisive_plies as f64 / decisive as f64 / 2.0 * 10.0).round() / 10.0) } else { None },
        "ms": started.elapsed().as_millis() as u64,
    }))
}

/// Games per ECO code across databases (from the stored counts, so instant).
pub fn ecos(root: &Path, ready: &[u32]) -> Result<serde_json::Value, String> {
    let mut by: std::collections::BTreeMap<i64, i64> = Default::default();
    for db in ready {
        let conn = store::open_ro(&store::db_dir(root, *db)).map_err(|e| e.to_string())?;
        let mut st = conn.prepare("select eco, games from stat_eco").map_err(|e| e.to_string())?;
        let rows = st.query_map([], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, i64>(1)?))).map_err(|e| e.to_string())?;
        for r in rows {
            let (eco, n) = r.map_err(|e| e.to_string())?;
            *by.entry(eco).or_default() += n;
        }
    }
    let list: Vec<serde_json::Value> = by.iter().map(|(eco, n)| {
        let letter = (b'A' + (*eco / 100) as u8) as char;
        json!({ "eco": format!("{letter}{:02}", eco % 100), "games": n })
    }).collect();
    Ok(json!({ "ecos": list }))
}

/// Header rows for a list of (database, game) pairs, in the order given.
pub fn headers(root: &Path, refs: &[(u32, i64)]) -> Result<Vec<Row>, String> {
    let mut out = Vec::new();
    for &(db, id) in refs {
        let dir = store::db_dir(root, db);
        let Ok(conn) = store::open_ro(&dir) else { continue };
        if let Ok(r) = conn.query_row(&format!("{SELECT} where g.id = ?"), [id], |r| read_row(db, r)) {
            out.push(r);
        }
    }
    Ok(out)
}

fn start_position(conn: &Connection, id: i64, flags: i64) -> (Chess, Option<String>) {
    if flags & FLAG_SETUP != 0 {
        if let Ok(fen) = conn.query_row("select fen from setups where game = ?", [id], |r| r.get::<_, String>(0)) {
            if let Some(p) = Fen::from_ascii(fen.as_bytes()).ok().and_then(|f| f.into_position::<Chess>(CastlingMode::Standard).ok()) {
                return (p, Some(fen));
            }
        }
    }
    (Chess::default(), None)
}

/// A game's moves as shakmaty moves, from its stored bytes.
pub fn replay(start: &Chess, bytes: &[u8]) -> Vec<shakmaty::Move> {
    let mut pos = start.clone();
    let Some(mut b) = Board::from_position(&pos) else { return Vec::new() };
    let mut out = Vec::new();
    let mut at = 0;
    while at < bytes.len() {
        let Some((mv, used)) = b.decode(&bytes[at..]) else { break };
        at += used;
        let Some(m) = board::to_shakmaty(&pos, mv) else { break };
        pos.play_unchecked(&m);
        out.push(m);
    }
    out
}

/// The start position of game `id` (1-based) and its FEN if it isn't the usual one.
pub fn game_start(conn: &Connection, id: i64, setup: bool) -> (Chess, Option<String>) {
    start_position(conn, id, if setup { FLAG_SETUP } else { 0 })
}

/// One game: its headers, its moves in SAN, and its start position if not the usual one.
pub fn game(root: &Path, db: u32, id: i64) -> Result<serde_json::Value, String> {
    let dir = store::db_dir(root, db);
    let conn = store::open_ro(&dir).map_err(|e| e.to_string())?;
    let row = conn.query_row(&format!("{SELECT} where g.id = ?"), [id], |r| read_row(db, r)).map_err(|_| "Game not found".to_string())?;
    let sigs = Sigs::open(&dir).map_err(|e| e.to_string())?;
    if id < 1 || id as usize > sigs.len() {
        return Err("Game not found".into());
    }
    let sg = sigs.get(id as usize - 1);
    let f = File::open(dir.join("moves.bin")).map_err(|e| e.to_string())?;
    let map = unsafe { Mmap::map(&f) }.map_err(|e| e.to_string())?;
    let bytes = &map[sg.moves_at as usize..sg.moves_at as usize + sg.bytes as usize];
    let (start, fen) = start_position(&conn, id, row.flags);
    let mut pos = start.clone();
    let mut sans = Vec::with_capacity(sg.plies as usize);
    for m in replay(&start, bytes) {
        sans.push(San::from_move(&pos, &m).to_string());
        pos.play_unchecked(&m);
    }
    Ok(json!({ "headers": row, "moves": sans, "fen": fen }))
}

/// The part of a name that survives every way of writing it: the surname, without case, spaces or
/// punctuation. "Vachier-Lagrave, Maxime", "Vachier Lagrave, M" and "Maxime Vachier-Lagrave" all give
/// a key ending in "lagrave"; the first two give the same key.
pub fn surname_key(name: &str) -> String {
    let surname = match name.split_once(',') {
        Some((s, _)) => s,
        None => name.split_whitespace().last().unwrap_or(name),
    };
    let k = crate::names::loose(surname);
    if k.is_empty() {
        crate::names::loose(name)
    } else {
        k
    }
}

/// Games shorter than this are only duplicates when the full names match too: short draws and
/// forfeits between different people can have the same few moves.
const LOOSE_MIN_PLIES: u16 = 20;

/// A key for "the same game, however the names are spelt": both surnames, the year, the result and every move.
fn loose_key(white: u64, black: u64, year: u16, result: u8, moves: &[u8]) -> u64 {
    let mut h = crate::encode::Fnv::new();
    h.bytes(&white.to_le_bytes()).bytes(&black.to_le_bytes()).bytes(&year.to_le_bytes()).bytes(&[result]).bytes(moves);
    h.finish()
}

/// One database opened for finding duplicates: each player's surname key (hashed), the game records and the moves.
struct DedupeDb {
    conn: Connection,
    surnames: Vec<u64>,
    sigs: Sigs,
    moves: Option<Mmap>,
}

impl DedupeDb {
    fn open(dir: &Path, write: bool) -> Result<DedupeDb, String> {
        let conn = if write { store::open_rw(dir) } else { store::open_ro(dir) }.map_err(|e| e.to_string())?;
        let mut surnames: Vec<u64> = Vec::new();
        {
            let mut st = conn.prepare("select id, name from players").map_err(|e| e.to_string())?;
            let rows = st.query_map([], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, String>(1)?))).map_err(|e| e.to_string())?;
            for r in rows {
                let (id, name) = r.map_err(|e| e.to_string())?;
                let id = id as usize;
                if surnames.len() <= id {
                    surnames.resize(id + 1, 0);
                }
                let mut h = crate::encode::Fnv::new();
                h.bytes(surname_key(&name).as_bytes());
                surnames[id] = h.finish();
            }
        }
        let sigs = Sigs::open(dir).map_err(|e| e.to_string())?;
        let f = File::open(dir.join("moves.bin")).map_err(|e| e.to_string())?;
        let moves = if f.metadata().map_err(|e| e.to_string())?.len() > 0 { Some(unsafe { Mmap::map(&f) }.map_err(|e| e.to_string())?) } else { None };
        Ok(DedupeDb { conn, surnames, sigs, moves })
    }

    /// Calls `f(id, exact hash, loose key if the game has one, has a rating)` for every game, in id order.
    fn each(&self, only_kept: bool, mut f: impl FnMut(i64, i64, Option<u64>, bool)) -> Result<(), String> {
        let sql = if only_kept { format!("select id, white, black, hash from games where flags & {FLAG_DUPLICATE} = 0 order by id") } else { "select id, white, black, hash from games order by id".to_string() };
        let mut st = self.conn.prepare(&sql).map_err(|e| e.to_string())?;
        let rows = st.query_map([], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, i64>(1)?, r.get::<_, i64>(2)?, r.get::<_, i64>(3)?))).map_err(|e| e.to_string())?;
        let n = self.sigs.len();
        for r in rows {
            let (id, white, black, hash) = r.map_err(|e| e.to_string())?;
            let i = (id - 1) as usize;
            if id < 1 || i >= n {
                f(id, hash, None, false);
                continue;
            }
            let g = self.sigs.get(i);
            let loose = match &self.moves {
                Some(m) if g.plies >= LOOSE_MIN_PLIES && g.flags & sig::SETUP == 0 => {
                    let (a, b) = (g.moves_at as usize, g.moves_at as usize + g.bytes as usize);
                    let w = self.surnames.get(white as usize).copied().unwrap_or(0);
                    let bl = self.surnames.get(black as usize).copied().unwrap_or(0);
                    if b <= m.len() && w != 0 && bl != 0 {
                        Some(loose_key(w, bl, g.year, g.result, &m[a..b]))
                    } else {
                        None
                    }
                }
                _ => None,
            };
            f(id, hash, loose, g.avg_elo > 0);
        }
        Ok(())
    }
}

/// Marks games that also appear in an earlier database (or earlier in this one) as duplicates.
/// They stay in the file but are left out of searches unless asked for.
///
/// Two games are the same game when the players, year, result and every move match. The players match
/// when their full names do (case, spaces and punctuation aside) or, for games of 20 half-moves or
/// more, when their surnames do: so "Vachier Lagrave, M" against "Carlsen, Magnus" and
/// "Vachier-Lagrave, Maxime" against "Carlsen, M" with the same moves in the same year are one game.
/// Within a database, the copy that has ratings is the one kept.
pub fn dedupe(root: &Path, db: u32, earlier: &[u32]) -> Result<u64, String> {
    let mut exact: FxHashSet<i64> = FxHashSet::default();
    let mut loose: FxHashSet<u64> = FxHashSet::default();
    for other in earlier {
        let d = DedupeDb::open(&store::db_dir(root, *other), false)?;
        d.each(true, |_, h, l, _| {
            exact.insert(h);
            if let Some(l) = l {
                loose.insert(l);
            }
        })?;
    }
    let dir = store::db_dir(root, db);
    let mut d = DedupeDb::open(&dir, true)?;
    let mut dupes: Vec<i64> = Vec::new();
    // Rated games first, so that of two copies the one with ratings is kept.
    for rated_pass in [true, false] {
        d.each(false, |id, h, l, rated| {
            if rated != rated_pass {
                return;
            }
            let seen_exact = !exact.insert(h);
            let seen_loose = match l {
                Some(l) => !loose.insert(l),
                None => false,
            };
            if seen_exact || seen_loose {
                dupes.push(id);
            }
        })?;
    }
    dupes.sort_unstable();
    let tx = d.conn.transaction().map_err(|e| e.to_string())?;
    tx.execute(&format!("update games set flags = flags & ~{FLAG_DUPLICATE}"), []).map_err(|e| e.to_string())?;
    {
        let mut st = tx.prepare(&format!("update games set flags = flags | {FLAG_DUPLICATE} where id = ?")).map_err(|e| e.to_string())?;
        for id in &dupes {
            st.execute([id]).map_err(|e| e.to_string())?;
        }
    }
    tx.commit().map_err(|e| e.to_string())?;
    // Scans read the duplicate mark from sig.bin.
    sig::set_duplicates(&dir, &dupes).map_err(|e| e.to_string())?;
    Ok(dupes.len() as u64)
}

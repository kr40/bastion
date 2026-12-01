//! Tournaments: finding events, and every game of one event for its
//! cross-table and standings (worked out by the app). An event is its name
//! plus its year, since many events (Olympiads, championships) reuse a name.

use crate::search::{self, SELECT};
use crate::store::{self, FLAG_DUPLICATE};
use rusqlite::types::Value;
use serde_json::{json, Value as Json};
use std::path::Path;
use std::time::Instant;

fn dbs_of(req: &Json, ready: &[u32]) -> Vec<u32> {
    match req.get("dbs").and_then(|v| v.as_array()) {
        Some(list) if !list.is_empty() => list.iter().filter_map(|v| v.as_u64()).map(|n| n as u32).filter(|d| ready.contains(d)).collect(),
        _ => ready.to_vec(),
    }
}

/// Events matching a name (start of the name, or anywhere with nameMode "contains"),
/// optionally in one year. With neither, the most recent events.
pub fn list(root: &Path, ready: &[u32], req: &Json) -> Result<Json, String> {
    let started = Instant::now();
    let q = req.get("query").and_then(|v| v.as_str()).unwrap_or("").trim().replace(['%', '_'], "");
    let contains = req.get("nameMode").and_then(|v| v.as_str()) == Some("contains");
    let year = req.get("year").and_then(|v| v.as_i64()).filter(|y| *y > 0);
    let limit = req.get("limit").and_then(|v| v.as_u64()).unwrap_or(60).clamp(1, 300) as i64;
    let mut out: Vec<Json> = Vec::new();
    for db in dbs_of(req, ready) {
        let dir = store::db_dir(root, db);
        store::ensure_event_years(&dir).map_err(|e| e.to_string())?;
        let conn = store::open_ro(&dir).map_err(|e| e.to_string())?;
        let mut w: Vec<String> = Vec::new();
        let mut v: Vec<Value> = Vec::new();
        if !q.is_empty() {
            w.push("e.name like ?".into());
            v.push(Value::Text(if contains { format!("%{q}%") } else { format!("{q}%") }));
        }
        if let Some(y) = year {
            w.push("s.year = ?".into());
            v.push(Value::Integer(y));
        }
        let sql = format!(
            "select e.name, s.year, s.games, s.d0, s.d1, s.elo, (select name from sites where id = s.site)
             from stat_event_years s join events e on e.id = s.event
             {} order by s.d1 desc limit ?",
            if w.is_empty() { String::new() } else { format!("where {}", w.join(" and ")) }
        );
        v.push(Value::Integer(limit));
        let mut st = conn.prepare(&sql).map_err(|e| e.to_string())?;
        let rows = st
            .query_map(rusqlite::params_from_iter(v.iter()), |r| {
                Ok(json!({
                    "db": db,
                    "name": r.get::<_, String>(0)?,
                    "year": r.get::<_, i64>(1)?,
                    "games": r.get::<_, i64>(2)?,
                    "from": r.get::<_, i64>(3)?,
                    "to": r.get::<_, i64>(4)?,
                    "avgElo": r.get::<_, Option<f64>>(5)?.map(|x| x.round() as i64),
                    "site": r.get::<_, Option<String>>(6)?,
                }))
            })
            .map_err(|e| e.to_string())?;
        for r in rows {
            out.push(r.map_err(|e| e.to_string())?);
        }
    }
    out.sort_by(|a, b| b["to"].as_i64().cmp(&a["to"].as_i64()));
    out.truncate(limit as usize);
    Ok(json!({ "events": out, "ms": started.elapsed().as_millis() as u64 }))
}

/// Every game of one event (name and year) in one database, oldest first.
pub fn event(root: &Path, ready: &[u32], req: &Json) -> Result<Json, String> {
    let started = Instant::now();
    let db = req.get("db").and_then(|v| v.as_u64()).map(|n| n as u32).filter(|d| ready.contains(d)).ok_or("Unknown database")?;
    let name = req.get("name").and_then(|v| v.as_str()).ok_or("Missing event name")?;
    let year = req.get("year").and_then(|v| v.as_i64()).unwrap_or(0);
    let conn = store::open_ro(&store::db_dir(root, db)).map_err(|e| e.to_string())?;
    let sql = format!("{SELECT} where g.event = (select id from events where name = ?1) and g.year = ?2 and (g.flags & {FLAG_DUPLICATE}) = 0 order by g.date, g.id limit 5001");
    let mut st = conn.prepare(&sql).map_err(|e| e.to_string())?;
    let mut games: Vec<search::Row> = st
        .query_map(rusqlite::params![name, year], |r| search::read_row(db, r))
        .map_err(|e| e.to_string())?
        .collect::<Result<_, _>>()
        .map_err(|e| e.to_string())?;
    let truncated = games.len() > 5000;
    games.truncate(5000);
    Ok(json!({ "games": games, "truncated": truncated, "ms": started.elapsed().as_millis() as u64 }))
}

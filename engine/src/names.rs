//! Name tools: spellings that are probably one player, and merging them
//! across a whole database.

use crate::store;
use rusqlite::Connection;
use rustc_hash::FxHashMap;
use serde_json::{json, Value as Json};
use std::path::Path;

/// "Carlsen,  Magnus." → "carlsenmagnus": case, spaces and punctuation ignored.
pub fn loose(name: &str) -> String {
    name.chars().filter(|c| c.is_alphanumeric()).flat_map(|c| c.to_lowercase()).collect()
}

/// "Carlsen, M." and "Carlsen, Magnus" → Some(("carlsen", 'm', is_initial)).
fn surname_initial(name: &str) -> Option<(String, char, bool)> {
    let (surname, rest) = name.split_once(',')?;
    let rest: String = rest.chars().map(|c| if c.is_alphanumeric() { c } else { ' ' }).collect();
    let rest = rest.trim();
    let first = rest.chars().next()?.to_lowercase().next()?;
    let initial = rest.split_whitespace().all(|w| w.chars().count() == 1);
    let s = loose(surname);
    if s.is_empty() {
        return None;
    }
    Some((s, first, initial))
}

/// Groups of spellings across databases, biggest first: names that differ only in case, spacing or
/// punctuation ("spelling"), the same name written first name first ("order"), and initials that
/// stand for one full first name ("initial"). Each group's first name is the one a merge keeps.
pub fn suggestions(root: &Path, ready: &[u32], req: &Json) -> Result<Json, String> {
    let q = req.get("query").and_then(|v| v.as_str()).map(loose).unwrap_or_default();
    let limit = req.get("limit").and_then(|v| v.as_u64()).unwrap_or(100).clamp(1, 500) as usize;
    let games = all_names(root, ready)?;
    let wanted = |g: &Vec<String>| q.is_empty() || g.iter().any(|n| loose(n).contains(&q));
    let mut groups: Vec<(i64, Json)> = Vec::new();
    for (kind, list) in [("spelling", spelling_groups(&games)), ("order", flipped_groups(&games)), ("initial", initial_groups(&games))] {
        for g in list.iter().filter(|g| wanted(g)) {
            let total: i64 = g.iter().map(|n| games[n]).sum();
            groups.push((total, json!({ "kind": kind, "keep": g[0], "names": g.iter().map(|n| json!({ "name": n, "games": games[n] })).collect::<Vec<_>>() })));
        }
    }
    groups.sort_by(|a, b| b.0.cmp(&a.0));
    // The list is cut to `limit`; the totals say how many groups there are in all, by which button merges them.
    let count = |kind: &str| groups.iter().filter(|g| g.1["kind"] == kind).count();
    let (spellings, initials) = (count("spelling") + count("order"), count("initial"));
    groups.truncate(limit);
    Ok(json!({ "groups": groups.into_iter().map(|g| g.1).collect::<Vec<_>>(), "spellings": spellings, "initials": initials }))
}

/// Every player name across databases with its games.
fn all_names(root: &Path, ready: &[u32]) -> Result<FxHashMap<String, i64>, String> {
    let mut games: FxHashMap<String, i64> = FxHashMap::default();
    for db in ready {
        let conn = store::open_ro(&store::db_dir(root, *db)).map_err(|e| e.to_string())?;
        let mut st = conn.prepare("select p.name, s.games from players p join player_stats s on s.id = p.id").map_err(|e| e.to_string())?;
        let rows = st.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, i64>(1)?))).map_err(|e| e.to_string())?;
        for r in rows {
            let (name, n) = r.map_err(|e| e.to_string())?;
            *games.entry(name).or_default() += n;
        }
    }
    Ok(games)
}

/// Groups of names that differ only in case, spacing or punctuation, each
/// ordered so the most-used spelling (the one kept) comes first.
pub fn spelling_groups(games: &FxHashMap<String, i64>) -> Vec<Vec<String>> {
    let mut by_loose: FxHashMap<String, Vec<String>> = FxHashMap::default();
    for name in games.keys() {
        let l = loose(name);
        if l.len() >= 3 {
            by_loose.entry(l).or_default().push(name.clone());
        }
    }
    let mut out: Vec<Vec<String>> = by_loose
        .into_values()
        .filter(|v| v.len() > 1)
        .map(|mut v| {
            // Most games first; on a tie, the spelling with a comma and space ("Surname, First"), then alphabetical.
            v.sort_by(|a, b| games[b].cmp(&games[a]).then(b.contains(", ").cmp(&a.contains(", "))).then(a.cmp(b)));
            v
        })
        .collect();
    out.sort();
    out
}

/// Of the full first names an initial could stand for, one must have at least this share of their games.
const DOMINANT: f64 = 0.95;

/// Groups of an initial and the full first name it stands for: "Bacrot, E" with "Bacrot, Etienne".
/// When a surname and initial fit several full first names, the initial joins one of them only if that
/// name has at least 95% of their games: "Vachier Lagrave, M" joins Maxime although a few games are
/// filed under the misspelling "Mexime", but "Polgar, S" (Susan or Sofia) is left alone.
/// The full name (the one kept) comes first, then the initials.
pub fn initial_groups(games: &FxHashMap<String, i64>) -> Vec<Vec<String>> {
    let mut by_initial: FxHashMap<(String, char), (Vec<String>, Vec<String>)> = FxHashMap::default();
    for name in games.keys() {
        if loose(name).len() < 3 {
            continue;
        }
        if let Some((s, c, initial)) = surname_initial(name) {
            let e = by_initial.entry((s, c)).or_default();
            if initial {
                e.0.push(name.clone());
            } else {
                e.1.push(name.clone());
            }
        }
    }
    let mut out: Vec<Vec<String>> = Vec::new();
    for (mut initials, full) in by_initial.into_values() {
        if initials.is_empty() || full.is_empty() {
            continue;
        }
        // Full names that differ only in spelling count as one person.
        let mut people: FxHashMap<String, i64> = FxHashMap::default();
        for n in &full {
            *people.entry(loose(n)).or_default() += games[n];
        }
        let total: i64 = people.values().sum();
        let (top, top_games) = people.iter().max_by(|a, b| a.1.cmp(b.1).then(b.0.cmp(a.0))).map(|(k, v)| (k.clone(), *v)).unwrap();
        if people.len() > 1 && (top_games as f64) < DOMINANT * total as f64 {
            continue;
        }
        // The kept spelling: the most-used way of writing that person, then "Surname, First", then alphabetical.
        let mut spellings: Vec<&String> = full.iter().filter(|n| loose(n) == top).collect();
        spellings.sort_by(|a, b| games[*b].cmp(&games[*a]).then(b.contains(", ").cmp(&a.contains(", "))).then(a.cmp(b)));
        initials.sort();
        let mut g = vec![spellings[0].clone()];
        g.extend(initials);
        out.push(g);
    }
    out.sort();
    out
}

/// A name as its words in the order "first names, surname", lower case: both "Vachier-Lagrave, Maxime"
/// and "Maxime Vachier-Lagrave" give ["maxime", "vachier", "lagrave"].
fn words(s: &str) -> Vec<String> {
    s.split(|c: char| !c.is_alphanumeric()).filter(|w| !w.is_empty()).map(|w| w.to_lowercase()).collect()
}

/// Groups of a "Surname, First" name and the same name written first name first with no comma:
/// "Vachier-Lagrave, Maxime" with "Maxime Vachier-Lagrave". The comma form (the one kept) comes first.
/// A comma-less name that also reads as some other "Surname, First" name the plain way round
/// ("Li Chao" beside "Li, Chao") is left to the spelling rule: it could be either.
pub fn flipped_groups(games: &FxHashMap<String, i64>) -> Vec<Vec<String>> {
    let mut with_comma: FxHashMap<Vec<String>, Vec<String>> = FxHashMap::default();
    let mut plain_reading: rustc_hash::FxHashSet<String> = rustc_hash::FxHashSet::default();
    for name in games.keys() {
        if let Some((surname, rest)) = name.split_once(',') {
            let (first, last) = (words(rest), words(surname));
            if first.is_empty() || last.is_empty() {
                continue;
            }
            plain_reading.insert(loose(name));
            let mut key = first;
            key.extend(last);
            with_comma.entry(key).or_default().push(name.clone());
        }
    }
    let mut found: FxHashMap<Vec<String>, Vec<String>> = FxHashMap::default();
    for name in games.keys() {
        // A space is required: "manuel-abarca" is a username on a chess site, not a name written the other way round.
        if name.contains(',') || !name.trim().contains(' ') || loose(name).len() < 5 || plain_reading.contains(&loose(name)) {
            continue;
        }
        let key = words(name);
        if key.len() >= 2 && with_comma.contains_key(&key) {
            found.entry(key).or_default().push(name.clone());
        }
    }
    let mut out: Vec<Vec<String>> = Vec::new();
    for (key, mut flipped) in found {
        let mut kept = with_comma[&key].clone();
        kept.sort_by(|a, b| games[b].cmp(&games[a]).then(a.cmp(b)));
        flipped.sort();
        let mut g = vec![kept[0].clone()];
        g.extend(flipped);
        out.push(g);
    }
    out.sort();
    out
}

/// Merges every group of spellings that differ only in case, spacing or
/// punctuation into its most-used spelling, in every database.
///
/// Then the same name written first name first ("Maxime Vachier-Lagrave") joins its "Surname, First" form.
pub fn merge_obvious(root: &Path, ready: &[u32]) -> Result<Json, String> {
    let a = merge_groups(root, ready, &spelling_groups(&all_names(root, ready)?))?;
    // Looked up again: the first merge may have removed the spelling a flipped name pointed at.
    let b = merge_groups(root, ready, &flipped_groups(&all_names(root, ready)?))?;
    let sum = |k: &str| a[k].as_u64().unwrap_or(0) + b[k].as_u64().unwrap_or(0);
    Ok(json!({ "groups": sum("groups"), "spellingsRemoved": sum("spellingsRemoved"), "games": sum("games"), "ms": sum("ms") }))
}

/// Merges every initial that can stand for only one full first name into that name, in every database.
pub fn merge_initials(root: &Path, ready: &[u32]) -> Result<Json, String> {
    let groups = initial_groups(&all_names(root, ready)?);
    merge_groups(root, ready, &groups)
}

/// Moves the games of every spelling after the first in each group to the first, in every database.
fn merge_groups(root: &Path, ready: &[u32], groups: &[Vec<String>]) -> Result<Json, String> {
    let started = std::time::Instant::now();
    let mut changed = 0usize;
    let mut removed = 0usize;
    for db in ready {
        let mut c = store::open_rw(&store::db_dir(root, *db)).map_err(|e| e.to_string())?;
        let ids: FxHashMap<String, i64> = {
            let mut st = c.prepare("select name, id from players").map_err(|e| e.to_string())?;
            let rows = st.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, i64>(1)?))).map_err(|e| e.to_string())?;
            rows.collect::<Result<_, _>>().map_err(|e| e.to_string())?
        };
        let tx = c.transaction().map_err(|e| e.to_string())?;
        for g in groups {
            let others: Vec<i64> = g[1..].iter().filter_map(|n| ids.get(n).copied()).collect();
            if others.is_empty() {
                continue;
            }
            let keep = match ids.get(&g[0]) {
                Some(id) => *id,
                None => {
                    tx.execute("insert into players (name) values (?)", [&g[0]]).map_err(|e| e.to_string())?;
                    tx.last_insert_rowid()
                }
            };
            for id in others {
                changed += tx.execute("update games set white = ?1 where white = ?2", [keep, id]).map_err(|e| e.to_string())?;
                changed += tx.execute("update games set black = ?1 where black = ?2", [keep, id]).map_err(|e| e.to_string())?;
                tx.execute("delete from player_stats where id = ?", [id]).map_err(|e| e.to_string())?;
                tx.execute("delete from stat_players where id = ?", [id]).map_err(|e| e.to_string())?;
                tx.execute("delete from players where id = ?", [id]).map_err(|e| e.to_string())?;
                removed += 1;
            }
            restat(&tx, keep).map_err(|e| e.to_string())?;
        }
        tx.commit().map_err(|e| e.to_string())?;
    }
    Ok(json!({ "groups": groups.len(), "spellingsRemoved": removed, "games": changed, "ms": started.elapsed().as_millis() as u64 }))
}

/// Recomputes one player's row in player_stats and stat_players from their games.
fn restat(c: &Connection, id: i64) -> rusqlite::Result<()> {
    c.execute("delete from player_stats where id = ?1", [id])?;
    c.execute(
        "insert into player_stats (id, games, white, black, wins, draws, losses, peak, last_date, first_year, last_year, title, fide)
         select ?1, count(*), sum(colour = 0), sum(colour = 1), sum(w), sum(d), sum(l), max(elo), max(date), min(nullif(year, 0)), max(year), max(title), max(fide)
         from (select 0 as colour, white_elo as elo, date, year, white_title as title, white_fide as fide, result = 1 as w, result = 2 as d, result = 3 as l from games where white = ?1
               union all
               select 1, black_elo, date, year, black_title, black_fide, result = 3, result = 2, result = 1 from games where black = ?1)
         having count(*) > 0",
        [id],
    )?;
    c.execute(
        "update player_stats set
           last_rating = (select elo from (select white_elo as elo, date from games where white = ?1 and white_elo is not null union all select black_elo, date from games where black = ?1 and black_elo is not null) order by date desc limit 1),
           peak_date = (select date from (select white_elo as elo, date from games where white = ?1 and white_elo is not null union all select black_elo, date from games where black = ?1 and black_elo is not null) order by elo desc, date limit 1)
         where id = ?1",
        [id],
    )?;
    // The peak is from classical games only (see store::classical_peak), as when the table is first built.
    let peak = crate::store::classical_peak(c, id)?;
    c.execute("update player_stats set peak = ?2, peak_date = ?3 where id = ?1", rusqlite::params![id, peak.map(|p| p.0), peak.map(|p| p.1)])?;
    c.execute("insert or replace into stat_players (id, games) select id, games from player_stats where id = ?1", [id])?;
    Ok(())
}

/// Merges spellings into one name in every database: their games move to the
/// kept name and the other spellings disappear. Returns games changed.
pub fn merge(root: &Path, ready: &[u32], req: &Json) -> Result<Json, String> {
    let to = req.get("to").and_then(|v| v.as_str()).map(str::trim).filter(|s| !s.is_empty()).ok_or("Missing the name to keep")?;
    let from: Vec<String> = req
        .get("from")
        .and_then(|v| v.as_array())
        .ok_or("Missing the names to merge")?
        .iter()
        .filter_map(|v| v.as_str())
        .map(|s| s.to_string())
        .filter(|s| s != to)
        .collect();
    if from.is_empty() {
        return Ok(json!({ "games": 0 }));
    }
    let mut changed = 0usize;
    for db in ready {
        let mut c = store::open_rw(&store::db_dir(root, *db)).map_err(|e| e.to_string())?;
        let tx = c.transaction().map_err(|e| e.to_string())?;
        let mut ids: Vec<i64> = Vec::new();
        for n in &from {
            if let Ok(id) = tx.query_row("select id from players where name = ?", [n], |r| r.get::<_, i64>(0)) {
                ids.push(id);
            }
        }
        if ids.is_empty() {
            continue;
        }
        tx.execute("insert into players (name) values (?) on conflict (name) do nothing", [to]).map_err(|e| e.to_string())?;
        let keep: i64 = tx.query_row("select id from players where name = ?", [to], |r| r.get(0)).map_err(|e| e.to_string())?;
        for id in &ids {
            changed += tx.execute("update games set white = ?1 where white = ?2", [keep, *id]).map_err(|e| e.to_string())?;
            changed += tx.execute("update games set black = ?1 where black = ?2", [keep, *id]).map_err(|e| e.to_string())?;
            tx.execute("delete from player_stats where id = ?", [*id]).map_err(|e| e.to_string())?;
            tx.execute("delete from stat_players where id = ?", [*id]).map_err(|e| e.to_string())?;
            tx.execute("delete from players where id = ?", [*id]).map_err(|e| e.to_string())?;
        }
        restat(&tx, keep).map_err(|e| e.to_string())?;
        tx.commit().map_err(|e| e.to_string())?;
    }
    Ok(json!({ "games": changed }))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn loose_and_initials() {
        assert_eq!(loose("Carlsen,  Magnus."), "carlsenmagnus");
        assert_eq!(loose("carlsen,magnus"), "carlsenmagnus");
        assert_eq!(surname_initial("Carlsen, M."), Some(("carlsen".into(), 'm', true)));
        assert_eq!(surname_initial("Carlsen, Magnus"), Some(("carlsen".into(), 'm', false)));
        assert_eq!(surname_initial("Polgar, J.Z."), Some(("polgar".into(), 'j', true)));
        assert_eq!(surname_initial("Magnus"), None);
    }

    #[test]
    fn initials_join_the_one_full_name_they_fit() {
        let mut g: FxHashMap<String, i64> = FxHashMap::default();
        for (n, c) in [("Bacrot, Etienne", 4769), ("Bacrot, E", 276), ("Bacrot, E.", 3), ("Polgar, Susan", 900), ("Polgar, Sofia", 400), ("Polgar, S", 20), ("Carlsen, Magnus", 500), ("Li, C", 4), ("Vachier-Lagrave, Maxime", 3000), ("Vachier Lagrave, M", 40)] {
            g.insert(n.to_string(), c);
        }
        assert_eq!(
            initial_groups(&g),
            vec![
                // Both ways of writing the initial go to the full name.
                vec!["Bacrot, Etienne".to_string(), "Bacrot, E".to_string(), "Bacrot, E.".to_string()],
                // A hyphen in the surname doesn't keep them apart.
                vec!["Vachier-Lagrave, Maxime".to_string(), "Vachier Lagrave, M".to_string()],
            ]
        );
        // "Polgar, S" fits two sisters, so it is left alone; "Li, C" has no full name to join.

        // A rare misspelling of the full name doesn't stop the initial joining the real one.
        g.insert("Vachier Lagrave, Mexime".to_string(), 7);
        assert!(initial_groups(&g).contains(&vec!["Vachier-Lagrave, Maxime".to_string(), "Vachier Lagrave, M".to_string()]));
        // Two real people with enough games each: left alone.
        g.insert("Vachier Lagrave, Marc".to_string(), 400);
        assert!(!initial_groups(&g).iter().any(|x| x.contains(&"Vachier Lagrave, M".to_string())));
    }

    #[test]
    fn first_name_first_joins_the_comma_form() {
        let mut g: FxHashMap<String, i64> = FxHashMap::default();
        for (n, c) in [("Vachier-Lagrave, Maxime", 4534), ("Maxime Vachier-Lagrave", 315), ("Maxime Vachier Lagrave", 2), ("Li, Chao", 40), ("Li Chao", 4), ("Chao, Li", 9), ("Carlsen, Magnus", 500), ("Magnus", 3), ("Abarca, Manuel", 30), ("manuel-abarca", 11917)] {
            g.insert(n.to_string(), c);
        }
        assert_eq!(flipped_groups(&g), vec![vec!["Vachier-Lagrave, Maxime".to_string(), "Maxime Vachier Lagrave".to_string(), "Maxime Vachier-Lagrave".to_string()]]);
        // "Li Chao" reads as "Li, Chao" the plain way round, so it is not also flipped into "Chao, Li";
        // "manuel-abarca" has no space, so it is taken for a username and left alone.
    }

    #[test]
    fn spelling_groups_keep_the_most_used() {
        let mut g: FxHashMap<String, i64> = FxHashMap::default();
        for (n, c) in [("Carlsen, Magnus", 500), ("Carlsen Magnus", 30), ("carlsen,magnus", 2), ("Li, Chao", 4), ("Li Chao", 4), ("Kasparov, Garry", 9), ("NN", 50), ("N.N.", 40)] {
            g.insert(n.to_string(), c);
        }
        let groups = spelling_groups(&g);
        assert_eq!(
            groups,
            vec![
                vec!["Carlsen, Magnus".to_string(), "Carlsen Magnus".to_string(), "carlsen,magnus".to_string()],
                vec!["Li, Chao".to_string(), "Li Chao".to_string()],
            ]
        );
    }
}

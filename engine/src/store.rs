//! One folder per reference database:
//!   games.sqlite  headers (one row per game), player, event and site names, import progress
//!   moves.bin     every game's moves, one byte each (see encode.rs), games back to back
//!   tree.bin      the opening tree (see tree.rs), written once the import finishes

use rusqlite::{params, Connection, OpenFlags};
use std::path::{Path, PathBuf};

pub const FLAG_COMMENTS: i64 = 1;
pub const FLAG_VARIATIONS: i64 = 2;
pub const FLAG_SETUP: i64 = 4;
pub const FLAG_DUPLICATE: i64 = 8;
pub const FLAG_TRUNCATED: i64 = 16;

pub const RESULT_UNKNOWN: u8 = 0;
pub const RESULT_WHITE: u8 = 1;
pub const RESULT_DRAW: u8 = 2;
pub const RESULT_BLACK: u8 = 3;

const SCHEMA: &str = "
create table if not exists players (id integer primary key, name text not null unique);
create table if not exists events (id integer primary key, name text not null unique);
create table if not exists sites (id integer primary key, name text not null unique);
create table if not exists games (
  id integer primary key,
  white integer not null,
  black integer not null,
  event integer not null,
  site integer not null,
  round text,
  white_elo integer,
  black_elo integer,
  avg_elo integer,
  date integer not null,      -- yyyymmdd, 0 for unknown parts
  year integer not null,      -- 0 when unknown
  eco integer,                -- A00 = 0 ... E99 = 499
  result integer not null,    -- 0 unknown, 1 white won, 2 draw, 3 black won
  plies integer not null,
  white_title text,
  black_title text,
  white_fide integer,
  black_fide integer,
  flags integer not null,
  moves_at integer not null,  -- byte offset in moves.bin
  hash integer not null
);
create table if not exists setups (game integer primary key, fen text not null);
create table if not exists meta (key text primary key, value integer not null);
";

/// Indexes are built once, after the rows are in: much faster than keeping them up to date during the import.
pub const INDEXES: &[&str] = &[
    "create index if not exists games_white on games(white)",
    "create index if not exists games_black on games(black)",
    "create index if not exists games_event on games(event)",
    "create index if not exists games_date on games(date)",
    "create index if not exists games_eco on games(eco)",
    "create index if not exists games_avg on games(avg_elo)",
    "create index if not exists games_welo on games(white_elo)",
    "create index if not exists games_belo on games(black_elo)",
    "create index if not exists games_plies on games(plies)",
    "create index if not exists games_hash on games(hash)",
    "create index if not exists players_nocase on players(name collate nocase)",
    "create index if not exists events_nocase on events(name collate nocase)",
];

pub fn db_dir(root: &Path, id: u32) -> PathBuf {
    root.join(format!("db-{id}"))
}

pub fn open_rw(dir: &Path) -> rusqlite::Result<Connection> {
    let c = Connection::open(dir.join("games.sqlite"))?;
    c.execute_batch("pragma busy_timeout = 15000; pragma journal_mode = wal; pragma synchronous = normal; pragma temp_store = memory; pragma cache_size = -262144;")?;
    c.execute_batch(SCHEMA)?;
    // The on-disk format, so a later version can tell an older database apart and offer to re-import it.
    c.execute("insert into meta (key, value) values ('format', ?) on conflict (key) do nothing", [FORMAT])?;
    Ok(c)
}

/// Bumped when moves.bin, tree.bin or the tables change in a way older files can't be read.
pub const FORMAT: i64 = 2;

pub fn open_ro(dir: &Path) -> rusqlite::Result<Connection> {
    let c = Connection::open_with_flags(dir.join("games.sqlite"), OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_NO_MUTEX)?;
    c.execute_batch("pragma busy_timeout = 15000; pragma cache_size = -131072; pragma mmap_size = 1073741824; pragma temp_store = memory;")?;
    Ok(c)
}

pub fn meta_get(c: &Connection, key: &str) -> i64 {
    c.query_row("select value from meta where key = ?", [key], |r| r.get(0)).unwrap_or(0)
}

pub fn meta_set(c: &Connection, key: &str, value: i64) -> rusqlite::Result<()> {
    c.execute("insert into meta (key, value) values (?, ?) on conflict (key) do update set value = excluded.value", params![key, value])?;
    Ok(())
}

/// "2019.07.??" -> 20190700; anything unreadable -> 0.
pub fn parse_date(s: &str) -> (u32, u32) {
    let mut parts = s.split(['.', '-', '/']);
    let num = |p: Option<&str>, max: u32| -> u32 { p.and_then(|x| x.trim().parse::<u32>().ok()).filter(|n| *n <= max).unwrap_or(0) };
    let y = num(parts.next(), 2999);
    let m = num(parts.next(), 12);
    let d = num(parts.next(), 31);
    if y < 1000 {
        return (0, 0);
    }
    (y * 10000 + m * 100 + d, y)
}

pub fn format_date(d: i64) -> String {
    if d <= 0 {
        return "????.??.??".into();
    }
    let (y, m, dd) = (d / 10000, (d / 100) % 100, d % 100);
    let two = |n: i64| if n == 0 { "??".to_string() } else { format!("{n:02}") };
    format!("{y}.{}.{}", two(m), two(dd))
}

/// "B90" -> 190.
pub fn parse_eco(s: &str) -> Option<i64> {
    let b = s.trim().as_bytes();
    if b.len() < 3 || !(b'A'..=b'E').contains(&b[0].to_ascii_uppercase()) || !b[1].is_ascii_digit() || !b[2].is_ascii_digit() {
        return None;
    }
    Some(((b[0].to_ascii_uppercase() - b'A') as i64) * 100 + ((b[1] - b'0') as i64) * 10 + (b[2] - b'0') as i64)
}

pub fn format_eco(e: i64) -> String {
    format!("{}{:02}", (b'A' + (e / 100) as u8) as char, e % 100)
}

pub fn parse_result(s: &str) -> u8 {
    match s.trim() {
        "1-0" => RESULT_WHITE,
        "0-1" => RESULT_BLACK,
        "1/2-1/2" | "½-½" => RESULT_DRAW,
        _ => RESULT_UNKNOWN,
    }
}

pub fn format_result(r: i64) -> &'static str {
    match r as u8 {
        RESULT_WHITE => "1-0",
        RESULT_BLACK => "0-1",
        RESULT_DRAW => "1/2-1/2",
        _ => "*",
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn dates_and_ecos() {
        assert_eq!(parse_date("2019.07.??"), (20190700, 2019));
        assert_eq!(parse_date("????.??.??"), (0, 0));
        assert_eq!(format_date(20190700), "2019.07.??");
        assert_eq!(parse_eco("B90"), Some(190));
        assert_eq!(format_eco(190), "B90");
        assert_eq!(format_eco(5), "A05");
        assert_eq!(parse_eco("?"), None);
    }
}

/// Counts the search planner uses to guess how many games a filter lets through.
/// One row per event and year, for the events list (built on first use for databases imported before it existed).
pub fn ensure_event_years(dir: &Path) -> rusqlite::Result<()> {
    let ro = open_ro(dir)?;
    let have: i64 = ro.query_row("select count(*) from sqlite_master where name = 'stat_event_years'", [], |r| r.get(0))?;
    drop(ro);
    if have > 0 {
        return Ok(());
    }
    let c = open_rw(dir)?;
    c.execute_batch(
        "create table if not exists stat_event_years as
           select event, year, count(*) as games, min(date) as d0, max(date) as d1, avg(avg_elo) as elo, min(site) as site
           from games where (flags & 8) = 0 group by event, year;
         create index if not exists stat_event_years_d1 on stat_event_years(d1);
         create index if not exists stat_event_years_event on stat_event_years(event);",
    )
}

pub fn build_stats(c: &Connection) -> rusqlite::Result<()> {
    build_player_stats(c)?;
    c.execute_batch(
        "
        drop table if exists stat_players;
        create table stat_players (id integer primary key, games integer not null);
        insert into stat_players select id, sum(n) from (select white as id, count(*) as n from games group by white union all select black, count(*) from games group by black) group by id;
        drop table if exists stat_events;
        create table stat_events (id integer primary key, games integer not null);
        insert into stat_events select event, count(*) from games group by event;
        drop table if exists stat_event_years;
        create table stat_event_years as
          select event, year, count(*) as games, min(date) as d0, max(date) as d1, avg(avg_elo) as elo, min(site) as site
          from games where (flags & 8) = 0 group by event, year;
        create index stat_event_years_d1 on stat_event_years(d1);
        create index stat_event_years_event on stat_event_years(event);
        drop table if exists stat_eco;
        create table stat_eco (eco integer primary key, games integer not null);
        insert into stat_eco select eco, count(*) from games where eco is not null group by eco;
        drop table if exists stat_year;
        create table stat_year (year integer primary key, games integer not null);
        insert into stat_year select date / 10000, count(*) from games group by date / 10000;
        drop table if exists stat_elo;
        create table stat_elo (bucket integer primary key, white integer not null, black integer not null, avg integer not null);
        insert into stat_elo select b, sum(w), sum(bl), sum(a) from (
          select white_elo / 100 as b, count(*) as w, 0 as bl, 0 as a from games where white_elo is not null group by white_elo / 100
          union all select black_elo / 100, 0, count(*), 0 from games where black_elo is not null group by black_elo / 100
          union all select avg_elo / 100, 0, 0, count(*) from games where avg_elo is not null group by avg_elo / 100
        ) group by b;
        drop table if exists stat_plies;
        create table stat_plies (bucket integer primary key, games integer not null);
        insert into stat_plies select plies / 10, count(*) from games group by plies / 10;
        ",
    )
}

/// True for a game whose ratings are not over-the-board classical ones: blitz, rapid and bullet events, and
/// games played on the internet (by the event's name or the site's; FIDE writes the internet as the country
/// "INT"). Such ratings run hundreds of points above a player's classical rating, and collections cap them
/// at 2900, so they are kept out of a player's peak, and so are games with no date and youth events, where
/// collections carry many wrong ratings. Uses the aliases `e` (events) and `s` (sites).
pub const NOT_CLASSICAL: &str = "(lower(e.name) like '%blitz%' or lower(e.name) like '%rapid%' or lower(e.name) like '%bullet%' or lower(e.name) like '%online%' or lower(e.name) like '%internet%' or lower(e.name) like '%titled tue%' or lower(e.name) like '%speed chess%' or lower(e.name) like '%cct20%' or lower(e.name) like '%champions chess tour%' or lower(e.name) like '%chessable%' or lower(e.name) like '%meltwater%' or lower(e.name) like '%armageddon%' or lower(e.name) like '%chess.com%' or lower(e.name) like '%lichess%' or lower(e.name) like '%chess24%' or lower(e.name) like '%960%' or lower(e.name) like '%fischer random%' or lower(e.name) like '%freestyle%' or lower(e.name) like '%simul%' or lower(e.name) like '%blindfold%' or lower(e.name) like '%computer%' or lower(e.name) like '%engine%' or lower(e.name) like '% net %' or lower(s.name) like '%lichess%' or lower(s.name) like '%chess.com%' or lower(s.name) like '%chess24%' or lower(s.name) like '%internet%' or lower(s.name) like '%online%' or lower(s.name) like '%chessbase%' or s.name like '% INT' or s.name = 'ICC' or lower(e.name) like 'rated %' or lower(e.name) like '%casual%' or lower(e.name) = 'classical' or lower(e.name) like '%youth%' or lower(e.name) like '%u08%' or lower(e.name) like '%u10%' or lower(e.name) like '%u12%' or lower(e.name) like '%invitational%' or lower(e.name) like '%clutch%' or lower(e.name) like '%levitov%' or lower(e.name) like '%airthings%' or lower(e.name) like '%skilling%' or lower(e.name) like '%aimchess%' or lower(e.name) like '%goldmoney%' or lower(e.name) like '%ftx %' or lower(e.name) like '%legends of chess%' or lower(e.name) like '%tour final%' or lower(e.name) like '%julius baer%' or lower(e.name) like '%new in chess classic%' or lower(e.name) like '%opera euro%' or lower(e.name) like '%lindores%' or lower(e.name) like '%banter%' or lower(e.name) like '%arena%')";

/// A player's peak from their classical games: the third highest rating a game of theirs carries, or the
/// highest when there are fewer than three. A rating stays the same through a tournament, so a real peak
/// is on many games, and a single wrong header (a 1900 player given 2900 in one file) is on one or two.
pub fn classical_peak(c: &Connection, id: i64) -> rusqlite::Result<Option<(i64, i64)>> {
    let sql = format!(
        "select elo, date from (
           select g.white_elo as elo, g.date as date from games g join events e on e.id = g.event join sites s on s.id = g.site where g.white = ?1 and g.white_elo is not null and g.date > 0 and not {n}
           union all
           select g.black_elo, g.date from games g join events e on e.id = g.event join sites s on s.id = g.site where g.black = ?1 and g.black_elo is not null and g.date > 0 and not {n}
         ) order by elo desc, date limit 3",
        n = NOT_CLASSICAL
    );
    // A name with no comma is not "Surname, First": an internet handle, an engine or a team has no classical peak.
    let named: bool = c.query_row("select name like '%,%' from players where id = ?1", [id], |r| r.get(0)).unwrap_or(false);
    if !named {
        return Ok(None);
    }
    let mut st = c.prepare(&sql)?;
    let top: Vec<(i64, i64)> = st.query_map([id], |r| Ok((r.get(0)?, r.get(1)?)))?.collect::<rusqlite::Result<_>>()?;
    Ok(top.last().copied())
}

/// One row per player for the player explorer: games, results, rating peak and latest, years, title, FIDE id.
pub fn build_player_stats(c: &Connection) -> rusqlite::Result<()> {
    c.execute_batch(&format!(
        "
        drop table if exists player_stats;
        create table player_stats (
          id integer primary key, games integer not null, white integer not null, black integer not null,
          wins integer not null, draws integer not null, losses integer not null,
          peak integer, peak_date integer, last_rating integer, last_date integer,
          first_year integer, last_year integer, title text, fide integer
        );
        create temp view sides as
          select white as id, 0 as colour, white_elo as elo, date, year, white_title as title, white_fide as fide, result = 1 as w, result = 2 as d, result = 3 as l, event, site from games
          union all
          select black, 1, black_elo, date, year, black_title, black_fide, result = 3, result = 2, result = 1, event, site from games;
        insert into player_stats (id, games, white, black, wins, draws, losses, peak, last_date, first_year, last_year, title, fide)
          select id, count(*), sum(colour = 0), sum(colour = 1), sum(w), sum(d), sum(l), max(elo), max(date), min(nullif(year, 0)), max(year), max(title), max(fide)
          from sides group by id;
        -- The rating in each player's most recent rated game, and when their peak was (SQLite takes bare columns from the max() row).
        create temp table latest as select id, elo, max(date) as date from sides where elo is not null group by id;
        -- The peak: from classical games only, and the third highest rating (see classical_peak).
        create temp table peaks as
          select id, elo, date from (
            select x.id, x.elo, x.date, row_number() over (partition by x.id order by x.elo desc, x.date) as n, count(*) over (partition by x.id) as c
            from sides x join events e on e.id = x.event join sites s on s.id = x.site join players pl on pl.id = x.id
            -- A name with no comma is not surname-then-first-name: an internet handle, an engine or a team.
            where x.elo is not null and x.date > 0 and pl.name like '%,%' and not {NOT_CLASSICAL}
          ) where n = min(3, c);
        -- Indexed, or filling in a million players below is a million scans of a million rows.
        create index temp.latest_id on latest(id);
        create index temp.peaks_id on peaks(id);
        update player_stats set last_rating = (select elo from latest where latest.id = player_stats.id), peak = (select elo from peaks where peaks.id = player_stats.id), peak_date = (select date from peaks where peaks.id = player_stats.id);
        drop table latest;
        drop table peaks;
        drop view sides;
        create index player_stats_games on player_stats(games);
        create index player_stats_peak on player_stats(peak);
        "
    ))
}

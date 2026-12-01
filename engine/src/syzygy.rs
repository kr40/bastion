//! Endgame tablebases read from disk (Syzygy files), for positions the files cover.
//!
//! The reply has the shape the app already uses for the online tablebase: the verdict for the side to
//! move, and for every legal move the verdict of the position it leads to (for the side to move there).

use serde_json::{json, Value};
use shakmaty::fen::Fen;
use shakmaty::san::SanPlus;
use shakmaty::uci::UciMove;
use shakmaty::{CastlingMode, Chess, Position};
use shakmaty_syzygy::{AmbiguousWdl, MaybeRounded, Tablebase};
use std::path::Path;
use std::sync::{Arc, Mutex, OnceLock};

struct Loaded {
    dir: String,
    files: usize,
    tables: Arc<Tablebase<Chess>>,
    /// The most pieces any table on disk covers.
    max_pieces: usize,
}

static LOADED: OnceLock<Mutex<Option<Loaded>>> = OnceLock::new();

/// Table files in the folder, and the largest number of pieces one of them covers ("KQvKR" has four).
fn survey(dir: &Path) -> (usize, usize) {
    let mut files = 0;
    let mut max_pieces = 0;
    if let Ok(rd) = std::fs::read_dir(dir) {
        for e in rd.filter_map(|e| e.ok()) {
            let name = e.file_name().to_string_lossy().to_string();
            if let Some(stem) = name.strip_suffix(".rtbw") {
                files += 1;
                max_pieces = max_pieces.max(stem.chars().filter(|c| c.is_ascii_uppercase()).count());
            } else if name.ends_with(".rtbz") {
                files += 1;
            }
        }
    }
    (files, max_pieces)
}

/// The tables in `dir`, loaded once and again whenever the number of files there changes.
fn tables(dir: &str) -> Result<(Arc<Tablebase<Chess>>, usize), String> {
    let cell = LOADED.get_or_init(|| Mutex::new(None));
    let mut guard = cell.lock().unwrap();
    let (files, max_pieces) = survey(Path::new(dir));
    if files == 0 {
        *guard = None;
        return Err("No tablebase files on this computer.".into());
    }
    if let Some(l) = guard.as_ref() {
        if l.dir == dir && l.files == files {
            return Ok((l.tables.clone(), l.max_pieces));
        }
    }
    let mut t = Tablebase::new();
    t.add_directory(dir).map_err(|e| e.to_string())?;
    let t = Arc::new(t);
    *guard = Some(Loaded { dir: dir.to_string(), files, tables: t.clone(), max_pieces });
    Ok((t, max_pieces))
}

fn category(w: AmbiguousWdl) -> &'static str {
    match w {
        AmbiguousWdl::Win => "win",
        AmbiguousWdl::MaybeWin => "maybe-win",
        AmbiguousWdl::CursedWin => "cursed-win",
        AmbiguousWdl::Draw => "draw",
        AmbiguousWdl::BlessedLoss => "blessed-loss",
        AmbiguousWdl::MaybeLoss => "maybe-loss",
        AmbiguousWdl::Loss => "loss",
    }
}

/// Verdict and distance to zeroing for a position, or its plain result when the game is over there.
fn verdict(t: &Tablebase<Chess>, pos: &Chess) -> Result<(&'static str, Option<i32>), String> {
    if pos.is_checkmate() {
        return Ok(("loss", Some(0)));
    }
    if pos.is_stalemate() || pos.is_insufficient_material() {
        return Ok(("draw", Some(0)));
    }
    let wdl = t.probe_wdl(pos).map_err(|e| e.to_string())?;
    let dtz = t.probe_dtz(pos).ok().map(|d| match d {
        MaybeRounded::Precise(d) | MaybeRounded::Rounded(d) => i32::from(d),
    });
    Ok((category(wdl), dtz))
}

/// How good a move is for the mover, from the verdict of the position after it: lower is better.
fn rank(cat: &str) -> i32 {
    match cat {
        "loss" => 0,
        "maybe-loss" => 1,
        "blessed-loss" => 2,
        "draw" => 3,
        "cursed-win" => 4,
        "maybe-win" => 5,
        _ => 6,
    }
}

pub fn status(req: &Value) -> Result<Value, String> {
    let dir = req.get("dir").and_then(|v| v.as_str()).ok_or("Missing dir")?;
    let (files, max_pieces) = survey(Path::new(dir));
    Ok(json!({ "files": files, "maxPieces": max_pieces }))
}

pub fn probe(req: &Value) -> Result<Value, String> {
    let dir = req.get("dir").and_then(|v| v.as_str()).ok_or("Missing dir")?;
    let fen = req.get("fen").and_then(|v| v.as_str()).ok_or("Missing fen")?;
    let pos: Chess = Fen::from_ascii(fen.as_bytes()).map_err(|e| e.to_string())?.into_position(CastlingMode::Standard).map_err(|e| e.to_string())?;
    let (t, max_pieces) = tables(dir)?;
    let pieces = pos.board().occupied().count();
    if pieces > max_pieces {
        return Err(format!("The tables on this computer cover {max_pieces} pieces; this position has {pieces}."));
    }
    if pos.castles().any() {
        return Err("Tablebases do not cover positions where castling is still possible.".into());
    }
    let (cat, dtz) = verdict(&t, &pos)?;
    let mut moves: Vec<(i32, i32, Value)> = Vec::new();
    for m in pos.legal_moves() {
        let mut after = pos.clone();
        after.play_unchecked(&m);
        let (mc, mdtz) = verdict(&t, &after)?;
        let zeroing = m.is_zeroing();
        // Among winning moves, captures and pawn moves first (they are progress that can't be undone),
        // then the quickest; among losing ones the slowest.
        let d = mdtz.unwrap_or(0).abs();
        let order = if rank(mc) <= 2 { if zeroing { d - 1000 } else { d } } else { -d };
        moves.push((
            rank(mc),
            order,
            json!({
                "uci": UciMove::from_standard(&m).to_string(),
                "san": SanPlus::from_move(pos.clone(), &m).to_string(),
                "category": mc,
                "dtz": mdtz,
                "dtm": Value::Null,
                "zeroing": zeroing,
            }),
        ));
    }
    moves.sort_by_key(|(r, o, _)| (*r, *o));
    Ok(json!({
        "category": cat,
        "dtz": dtz,
        "dtm": Value::Null,
        "moves": moves.into_iter().map(|(_, _, v)| v).collect::<Vec<_>>(),
        "source": "local",
    }))
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Needs the three- and four-piece tables in data/syzygy (npm run tablebases -- --small); skipped without them.
    #[test]
    fn answers_from_the_tables_on_disk() {
        let dir = concat!(env!("CARGO_MANIFEST_DIR"), "/../data/syzygy");
        if survey(Path::new(dir)).0 == 0 {
            return;
        }
        // King and rook against king: a win, and every rook or king move that keeps the rook wins.
        let r = probe(&json!({ "dir": dir, "fen": "8/8/8/4k3/8/8/8/R3K3 w - - 0 1" })).unwrap();
        assert_eq!(r["category"], "win");
        assert_eq!(r["moves"][0]["category"], "loss");
        // King and pawn against king with the defender in front: a draw.
        let r = probe(&json!({ "dir": dir, "fen": "8/8/8/8/5k2/8/4P3/4K3 w - - 0 1" })).unwrap();
        assert_eq!(r["category"], "draw");
        // A check is written with its plus sign.
        let r = probe(&json!({ "dir": dir, "fen": "8/5k2/8/8/8/8/1p6/1K1R4 w - - 0 1" })).unwrap();
        let sans: Vec<String> = r["moves"].as_array().unwrap().iter().map(|m| m["san"].as_str().unwrap().to_string()).collect();
        assert!(sans.contains(&"Rf1+".to_string()));
        assert_eq!(sans[0], "Kxb2");
        // More pieces than the tables cover is an error, not a guess.
        assert!(probe(&json!({ "dir": dir, "fen": "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w - - 0 1" })).is_err());
    }
}

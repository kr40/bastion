//! Bastion's reference-database engine.
//!
//!   bastion-engine serve --data <dir>     answer requests on stdin/stdout (what the app runs)
//!   bastion-engine gen <out.pgn> <games>  write a synthetic PGN for benchmarks
//!   bastion-engine bench <dir> <pgn...>   import, then time typical searches
//!
//! Protocol: one JSON object per line each way. A request is
//! {"rid": 1, "op": "search", ...}; the reply is {"rid": 1, "ok": true, "result": ...}
//! or {"rid": 1, "ok": false, "error": "..."}. Requests run in parallel.

mod board;
mod catalog;
mod encode;
mod events;
mod gen;
mod import;
mod names;
mod players;
mod reference;
mod scan;
mod search;
mod sig;
mod store;
mod syzygy;
mod tree;

use catalog::{Catalog, Shared};
use serde_json::{json, Value};
use shakmaty::fen::Fen;
use shakmaty::{CastlingMode, Chess};
use std::io::{BufRead, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};

pub const VERSION: &str = env!("CARGO_PKG_VERSION");
/// Bumped whenever a request or reply changes shape; the app checks it at start-up.
pub const PROTOCOL: u32 = 1;

fn start_import(cat: &Shared, id: u32) {
    let cancel = Arc::new(AtomicBool::new(false));
    cat.lock().unwrap().cancels.insert(id, cancel.clone());
    let cat2 = cat.clone();
    std::thread::spawn(move || import::run(cat2, id, cancel));
}

/// A file, or a folder of .pgn files (not recursive), as the list of files to read.
fn expand_sources(path: &str) -> Result<(Vec<String>, u64), String> {
    let p = PathBuf::from(path.trim().trim_matches('"'));
    if p.is_dir() {
        let mut files: Vec<PathBuf> = std::fs::read_dir(&p).map_err(|e| e.to_string())?.filter_map(|e| e.ok()).map(|e| e.path()).filter(|f| f.is_file() && f.extension().is_some_and(|x| x.eq_ignore_ascii_case("pgn"))).collect();
        files.sort();
        if files.is_empty() {
            return Err(format!("There are no .pgn files in {}.", p.display()));
        }
        let total = files.iter().filter_map(|f| f.metadata().ok()).map(|m| m.len()).sum();
        return Ok((files.iter().map(|f| f.display().to_string()).collect(), total));
    }
    let ext = p.extension().map(|x| x.to_string_lossy().to_lowercase()).unwrap_or_default();
    if ext == "pgn" && !p.is_file() {
        return Err(format!("Nothing was found at {}. Give the full path of a .pgn file or a folder of them.", p.display()));
    }
    if ext != "pgn" {
        return Err(match ext.as_str() {
            "7z" | "zip" | "gz" | "zst" | "bz2" => "This is an archive. Extract it first, then add the .pgn file inside.".into(),
            "cbh" | "2cbh" | "cbv" | "cbz" => "ChessBase files aren't readable yet. Export the database to PGN from ChessBase or Scidb and add that.".into(),
            "si4" | "si5" => "SCID files aren't readable directly. In SCID, use Tools > Export to PGN and add that file.".into(),
            _ => "Choose a .pgn file, or a folder of them.".into(),
        });
    }
    let size = p.metadata().map(|m| m.len()).unwrap_or(0);
    Ok((vec![p.display().to_string()], size))
}

fn handle(cat: &Shared, req: &Value) -> Result<Value, String> {
    let op = req.get("op").and_then(|v| v.as_str()).unwrap_or("");
    let root = cat.lock().unwrap().root.clone();
    let id_of = |k: &str| req.get(k).and_then(|v| v.as_u64()).map(|n| n as u32).ok_or_else(|| format!("Missing {k}"));
    match op {
        "hello" => Ok(json!({ "version": VERSION, "protocol": PROTOCOL, "workers": import::workers() })),
        "list" => Ok(json!(cat.lock().unwrap().list())),
        "add" => {
            let path = req.get("path").and_then(|v| v.as_str()).ok_or("Missing path")?;
            let (sources, total) = expand_sources(path)?;
            let name = req.get("name").and_then(|v| v.as_str()).map(|s| s.trim().to_string()).filter(|s| !s.is_empty()).unwrap_or_else(|| {
                let p = Path::new(&sources[0]);
                if sources.len() > 1 {
                    p.parent().and_then(|d| d.file_name()).map(|n| n.to_string_lossy().to_string()).unwrap_or_else(|| "Database".into())
                } else {
                    p.file_stem().map(|n| n.to_string_lossy().to_string()).unwrap_or_else(|| "Database".into())
                }
            });
            let id = cat.lock().unwrap().add(name.chars().take(80).collect(), sources, total);
            start_import(cat, id);
            Ok(json!({ "id": id }))
        }
        "cancel" => {
            let id = id_of("id")?;
            if let Some(c) = cat.lock().unwrap().cancels.get(&id) {
                c.store(true, Ordering::Relaxed);
            }
            Ok(json!(true))
        }
        "resume" => {
            let id = id_of("id")?;
            let running = cat.lock().unwrap().cancels.contains_key(&id);
            if !running {
                catalog::update(cat, id, |d| {
                    d.status = "queued".into();
                    d.error = None;
                });
                start_import(cat, id);
            }
            Ok(json!(true))
        }
        "remove" => {
            let id = id_of("id")?;
            let cancel = cat.lock().unwrap().cancels.get(&id).cloned();
            if let Some(c) = cancel {
                c.store(true, Ordering::Relaxed);
                // Wait for the import to let go of its files.
                for _ in 0..200 {
                    if !cat.lock().unwrap().cancels.contains_key(&id) {
                        break;
                    }
                    std::thread::sleep(std::time::Duration::from_millis(50));
                }
            }
            cat.lock().unwrap().remove(id);
            let dir = store::db_dir(&root, id);
            std::fs::remove_dir_all(&dir).ok();
            Ok(json!(true))
        }
        "rename" => {
            let id = id_of("id")?;
            let name = req.get("name").and_then(|v| v.as_str()).map(|s| s.trim()).filter(|s| !s.is_empty()).ok_or("Missing name")?;
            cat.lock().unwrap().rename(id, name.chars().take(80).collect());
            Ok(json!(true))
        }
        "nameSuggestions" => {
            let ready = cat.lock().unwrap().ready_ids();
            names::suggestions(&root, &ready, req)
        }
        "mergeObvious" => {
            let ready = cat.lock().unwrap().ready_ids();
            names::merge_obvious(&root, &ready)
        }
        "mergeInitials" => {
            let ready = cat.lock().unwrap().ready_ids();
            names::merge_initials(&root, &ready)
        }
        "mergeNames" => {
            let ready = cat.lock().unwrap().ready_ids();
            names::merge(&root, &ready, req)
        }
        "stats" => {
            let q: search::Query = serde_json::from_value(req.clone()).map_err(|e| format!("Bad query: {e}"))?;
            let ready = cat.lock().unwrap().ready_ids();
            search::stats(&root, &ready, &q, 3_000_000)
        }
        "ecos" => {
            let ready = cat.lock().unwrap().ready_ids();
            search::ecos(&root, &ready)
        }
        "search" | "count" => {
            let q: search::Query = serde_json::from_value(req.clone()).map_err(|e| format!("Bad query: {e}"))?;
            let ready = cat.lock().unwrap().ready_ids();
            if op == "count" {
                Ok(json!(search::count(&root, &ready, &q)?))
            } else {
                search::search(&root, &ready, &q)
            }
        }
        "game" => search::game(&root, id_of("db")?, req.get("id").and_then(|v| v.as_i64()).ok_or("Missing id")?),
        "headers" => {
            let refs: Vec<(u32, i64)> = req.get("refs").and_then(|v| serde_json::from_value(v.clone()).ok()).ok_or("Missing refs")?;
            Ok(json!(search::headers(&root, &refs)?))
        }
        "tree" => {
            let fen = req.get("fen").and_then(|v| v.as_str()).ok_or("Missing fen")?;
            let pos: Chess = Fen::from_ascii(fen.as_bytes()).map_err(|e| e.to_string())?.into_position(CastlingMode::Standard).map_err(|e| e.to_string())?;
            let ready = cat.lock().unwrap().ready_ids();
            let only = req.get("db").and_then(|v| v.as_u64()).map(|n| n as u32);
            let mut acc = Vec::new();
            for db in ready.iter().filter(|d| only.is_none_or(|o| o == **d)) {
                tree::lookup(&store::db_dir(&root, *db), &pos, &mut acc).map_err(|e| e.to_string())?;
            }
            acc.sort_by_key(|m| std::cmp::Reverse(m.white + m.draws + m.black));
            let moves: Vec<Value> = acc.iter().map(tree_json).collect();
            Ok(json!({ "moves": moves, "databases": ready.len() }))
        }
        "position" | "pattern" | "report" | "endings" | "mismatches" => {
            let ready = cat.lock().unwrap().ready_ids();
            match op {
                "position" => reference::position_req(&root, &ready, req),
                "pattern" => reference::pattern_req(&root, &ready, req),
                "endings" => reference::endings_req(&root, &ready, req),
                "mismatches" => reference::mismatches_req(&root, &ready, req),
                _ => reference::report_req(&root, &ready, req),
            }
        }
        "tablebase" => syzygy::probe(req),
        "tablebaseStatus" => syzygy::status(req),
        "events" | "event" => {
            let ready = cat.lock().unwrap().ready_ids();
            if op == "events" { events::list(&root, &ready, req) } else { events::event(&root, &ready, req) }
        }
        "players" | "player" | "h2h" => {
            let ready = cat.lock().unwrap().ready_ids();
            match op {
                "players" => players::list(&root, &ready, req),
                "player" => players::page(&root, &ready, req),
                _ => players::head_to_head(&root, &ready, req),
            }
        }
        "dedupe" => {
            let id = id_of("id")?;
            let earlier: Vec<u32> = cat.lock().unwrap().ready_ids().into_iter().filter(|d| *d < id).collect();
            let n = search::dedupe(&root, id, &earlier)?;
            Ok(json!({ "duplicates": n }))
        }
        _ => Err(format!("Unknown request {op:?}")),
    }
}

fn serve(root: PathBuf) {
    let cat: Shared = Arc::new(Mutex::new(Catalog::load(&root)));
    // Imports cut off by a restart carry on where they stopped.
    let unfinished: Vec<u32> = cat.lock().unwrap().list().into_iter().filter(|d| matches!(d.status.as_str(), "queued" | "reading" | "indexing" | "tree")).map(|d| d.id).collect();
    for id in unfinished {
        start_import(&cat, id);
    }
    let out = Arc::new(Mutex::new(std::io::stdout()));
    let stdin = std::io::stdin();
    let mut running: Vec<std::thread::JoinHandle<()>> = Vec::new();
    for line in stdin.lock().lines() {
        let Ok(line) = line else { break };
        if line.trim().is_empty() {
            continue;
        }
        let cat = cat.clone();
        let out = out.clone();
        running.retain(|h| !h.is_finished());
        running.push(std::thread::spawn(move || {
            let reply = match serde_json::from_str::<Value>(&line) {
                Ok(req) => {
                    let rid = req.get("rid").cloned().unwrap_or(Value::Null);
                    match std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| handle(&cat, &req))) {
                        Ok(Ok(result)) => json!({ "rid": rid, "ok": true, "result": result }),
                        Ok(Err(e)) => json!({ "rid": rid, "ok": false, "error": e }),
                        Err(_) => json!({ "rid": rid, "ok": false, "error": "The engine hit an internal error on this request." }),
                    }
                }
                Err(e) => json!({ "rid": null, "ok": false, "error": format!("Bad request: {e}") }),
            };
            let mut o = out.lock().unwrap();
            let _ = writeln!(o, "{reply}");
            let _ = o.flush();
        }));
    }
    // stdin closed: the app has gone. Answer what was already asked, then stop (imports resume next time).
    for h in running {
        let _ = h.join();
    }
}

fn main() {
    let args: Vec<String> = std::env::args().collect();
    let flag = |name: &str| args.iter().position(|a| a == name).and_then(|i| args.get(i + 1)).cloned();
    match args.get(1).map(|s| s.as_str()) {
        Some("gen") => {
            let out = args.get(2).expect("usage: gen <out.pgn> <games> [seed]");
            let n: u64 = args.get(3).and_then(|s| s.parse().ok()).unwrap_or(100_000);
            let seed: u64 = args.get(4).and_then(|s| s.parse().ok()).unwrap_or(1);
            gen::write(Path::new(out), n, seed).expect("gen failed");
        }
        Some("decodebench") => {
            let dir = PathBuf::from(args.get(2).expect("usage: decodebench <db dir>"));
            decode_bench(&dir);
        }
        Some("bench") => {
            let dir = PathBuf::from(args.get(2).expect("usage: bench <dir> <pgn...>"));
            gen::bench(&dir, &args[3..]);
        }
        _ => {
            let root = flag("--data").map(PathBuf::from).unwrap_or_else(|| PathBuf::from("data/refdb"));
            serve(root);
        }
    }
}

/// A tree move as the app receives it.
pub fn tree_json(m: &tree::TreeMove) -> Value {
    json!({
        "uci": m.uci,
        "san": m.san,
        "white": m.white,
        "draws": m.draws,
        "black": m.black,
        "avgElo": if m.rated > 0 { Some(m.elo_sum / m.rated) } else { None },
        "lastYear": if m.year > 0 { Some(m.year) } else { None },
    })
}

/// Times replaying every stored game in full, to size position search.
fn decode_bench(dir: &Path) {
    let sigs = sig::Sigs::open(dir).unwrap();
    let f = std::fs::File::open(dir.join("moves.bin")).unwrap();
    let map = unsafe { memmap2::Mmap::map(&f).unwrap() };
    let threads = import::workers();
    let n = sigs.len();
    let per = n.div_ceil(threads);
    let t = std::time::Instant::now();
    let plies: u64 = std::thread::scope(|s| {
        let hs: Vec<_> = (0..threads)
            .map(|k| {
                let (sigs, map) = (&sigs, &map);
                s.spawn(move || {
                    let mut total = 0u64;
                    let mut hits = 0u64;
                    for i in k * per..((k + 1) * per).min(n) {
                        let g = sigs.get(i);
                        if g.flags & sig::SETUP != 0 {
                            continue;
                        }
                        let mut b = board::Board::start();
                        let bytes = &map[g.moves_at as usize..g.moves_at as usize + g.bytes as usize];
                        let mut at = 0;
                        while at < bytes.len() {
                            let Some((_, used)) = b.decode(&bytes[at..]) else { break };
                            at += used;
                            total += 1;
                            hits += (b.key == 0) as u64;
                        }
                    }
                    total + hits
                })
            })
            .collect();
        hs.into_iter().map(|h| h.join().unwrap()).sum()
    });
    let secs = t.elapsed().as_secs_f64();
    eprintln!("replay: {n} games, {plies} plies in {secs:.2} s on {threads} threads = {:.1} ns per ply per thread", secs * 1e9 * threads as f64 / plies.max(1) as f64);
}

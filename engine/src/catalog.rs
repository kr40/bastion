//! The list of reference databases, kept in catalog.json beside their folders.

use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::atomic::AtomicBool;
use std::sync::{Arc, Mutex};
use std::time::{SystemTime, UNIX_EPOCH};

#[derive(Serialize, Deserialize, Clone, Default, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Skipped {
    /// Already in this database (same players, year, result and moves).
    pub duplicates: u64,
    /// No moves at all.
    pub no_moves: u64,
    /// A start position (FEN) that isn't a legal chess position, or Chess960.
    pub bad_setup: u64,
    /// Another variant (crazyhouse, atomic ...).
    pub variants: u64,
    /// Kept, but cut short at a move that isn't legal.
    pub truncated: u64,
    /// Headers that weren't UTF-8 and were read as Windows-1252.
    pub recoded: u64,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct DbInfo {
    pub id: u32,
    pub name: String,
    /// The PGN files read, in order. A folder is expanded to its .pgn files when added.
    pub sources: Vec<String>,
    /// queued | reading | indexing | tree | ready | error | cancelled
    pub status: String,
    pub games: u64,
    pub bytes_done: u64,
    pub bytes_total: u64,
    pub skipped: Skipped,
    /// Games a second over the import so far.
    pub rate: f64,
    /// Seconds left in the current stage, when it can be estimated.
    pub eta: Option<f64>,
    /// Progress through indexing or the tree, 0 to 1.
    pub stage_progress: f64,
    pub error: Option<String>,
    pub created_at: u64,
    pub finished_at: Option<u64>,
    /// Seconds each stage took, for the benchmark record.
    #[serde(default)]
    pub timings: HashMap<String, f64>,
    /// Bytes on disk once ready.
    #[serde(default)]
    pub disk_bytes: u64,
}

pub fn now_ms() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0)
}

#[derive(Serialize, Deserialize, Default)]
struct CatalogFile {
    next_id: u32,
    databases: Vec<DbInfo>,
}

pub struct Catalog {
    pub root: PathBuf,
    file: CatalogFile,
    pub cancels: HashMap<u32, Arc<AtomicBool>>,
}

pub type Shared = Arc<Mutex<Catalog>>;

impl Catalog {
    pub fn load(root: &Path) -> Catalog {
        std::fs::create_dir_all(root).ok();
        let file = std::fs::read(root.join("catalog.json")).ok().and_then(|b| serde_json::from_slice::<CatalogFile>(&b).ok()).unwrap_or(CatalogFile { next_id: 1, databases: vec![] });
        Catalog { root: root.to_path_buf(), file, cancels: HashMap::new() }
    }

    pub fn save(&self) {
        let tmp = self.root.join("catalog.json.tmp");
        if let Ok(b) = serde_json::to_vec_pretty(&self.file) {
            if std::fs::write(&tmp, b).is_ok() {
                let _ = std::fs::rename(&tmp, self.root.join("catalog.json"));
            }
        }
    }

    pub fn list(&self) -> Vec<DbInfo> {
        self.file.databases.clone()
    }

    pub fn get(&self, id: u32) -> Option<&DbInfo> {
        self.file.databases.iter().find(|d| d.id == id)
    }

    pub fn get_mut(&mut self, id: u32) -> Option<&mut DbInfo> {
        self.file.databases.iter_mut().find(|d| d.id == id)
    }

    pub fn add(&mut self, name: String, sources: Vec<String>, bytes_total: u64) -> u32 {
        let id = self.file.next_id.max(1);
        self.file.next_id = id + 1;
        self.file.databases.push(DbInfo {
            id,
            name,
            sources,
            status: "queued".into(),
            games: 0,
            bytes_done: 0,
            bytes_total,
            skipped: Skipped::default(),
            rate: 0.0,
            eta: None,
            stage_progress: 0.0,
            error: None,
            created_at: now_ms(),
            finished_at: None,
            timings: HashMap::new(),
            disk_bytes: 0,
        });
        self.save();
        id
    }

    pub fn remove(&mut self, id: u32) {
        self.file.databases.retain(|d| d.id != id);
        self.save();
    }

    pub fn ready_ids(&self) -> Vec<u32> {
        self.file.databases.iter().filter(|d| d.status == "ready").map(|d| d.id).collect()
    }

    pub fn rename(&mut self, id: u32, name: String) {
        if let Some(d) = self.get_mut(id) {
            d.name = name;
        }
        self.save();
    }
}

/// Sets fields on one database and writes the catalog.
pub fn update(cat: &Shared, id: u32, f: impl FnOnce(&mut DbInfo)) {
    let mut c = cat.lock().unwrap();
    if let Some(d) = c.get_mut(id) {
        f(d);
    }
    c.save();
}

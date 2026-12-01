//! sig.bin: one fixed 32-byte record per game, in game order, so scans can
//! read everything they need about a game from one memory-mapped file and
//! skip most games without decoding a move.
//!
//!   0..8   where the game's moves start in moves.bin
//!   8..10  half-moves
//!   10     result (0 unknown, 1 white, 2 draw, 3 black)
//!   11     flags (see below)
//!   12..14 average rating (0 when unknown)
//!   14..16 year (0 when unknown)
//!   16..24 the order in which home pawns left their squares: up to 16 four-bit indexes into board::HOME
//!   24     how many home pawns left
//!   25..30 final material: white P N B R Q, black P N B R Q, four bits each
//!   30..32 length of the moves in bytes

use memmap2::Mmap;
use std::fs::File;
use std::path::Path;

pub const REC: usize = 32;
pub const SETUP: u8 = 1;
pub const DUPLICATE: u8 = 2;
pub const PROMOTION: u8 = 4;

#[derive(Clone, Copy, Default)]
pub struct Sig {
    pub moves_at: u64,
    pub plies: u16,
    pub result: u8,
    pub flags: u8,
    pub avg_elo: u16,
    pub year: u16,
    pub departures: u64,
    pub dep_count: u8,
    pub material: [u8; 10],
    pub bytes: u16,
}

impl Sig {
    pub fn write(&self) -> [u8; REC] {
        let mut b = [0u8; REC];
        b[0..8].copy_from_slice(&self.moves_at.to_le_bytes());
        b[8..10].copy_from_slice(&self.plies.to_le_bytes());
        b[10] = self.result;
        b[11] = self.flags;
        b[12..14].copy_from_slice(&self.avg_elo.to_le_bytes());
        b[14..16].copy_from_slice(&self.year.to_le_bytes());
        b[16..24].copy_from_slice(&self.departures.to_le_bytes());
        b[24] = self.dep_count;
        for i in 0..5 {
            b[25 + i] = (self.material[2 * i] & 15) | (self.material[2 * i + 1].min(15) << 4);
        }
        b[30..32].copy_from_slice(&self.bytes.to_le_bytes());
        b
    }

    #[inline]
    pub fn read(b: &[u8]) -> Sig {
        let mut material = [0u8; 10];
        for i in 0..5 {
            material[2 * i] = b[25 + i] & 15;
            material[2 * i + 1] = b[25 + i] >> 4;
        }
        Sig {
            moves_at: u64::from_le_bytes(b[0..8].try_into().unwrap()),
            plies: u16::from_le_bytes([b[8], b[9]]),
            result: b[10],
            flags: b[11],
            avg_elo: u16::from_le_bytes([b[12], b[13]]),
            year: u16::from_le_bytes([b[14], b[15]]),
            departures: u64::from_le_bytes(b[16..24].try_into().unwrap()),
            dep_count: b[24],
            material,
            bytes: u16::from_le_bytes([b[30], b[31]]),
        }
    }

    /// The set (in board::HOME order) of the first `n` home pawns to leave.
    #[inline]
    pub fn first_departures(&self, n: u8) -> u16 {
        let mut set = 0u16;
        for i in 0..n.min(16) {
            set |= 1 << ((self.departures >> (4 * i)) & 15);
        }
        set
    }
}

/// Records the order home pawns leave in, as a game is played.
#[derive(Default)]
pub struct Departures {
    pub order: u64,
    pub count: u8,
    seen: u16,
}

impl Departures {
    pub fn update(&mut self, departed: u16) {
        let new = departed & !self.seen;
        if new == 0 {
            return;
        }
        for i in 0..16 {
            if new & (1 << i) != 0 && self.count < 16 {
                self.order |= (i as u64) << (4 * self.count);
                self.count += 1;
            }
        }
        self.seen |= new;
    }
}

/// The signature file of one database, memory-mapped.
pub struct Sigs {
    map: Option<Mmap>,
}

impl Sigs {
    pub fn open(dir: &Path) -> std::io::Result<Sigs> {
        let f = File::open(dir.join("sig.bin"))?;
        let map = if f.metadata()?.len() >= REC as u64 { Some(unsafe { Mmap::map(&f)? }) } else { None };
        Ok(Sigs { map })
    }
    pub fn len(&self) -> usize {
        self.map.as_ref().map_or(0, |m| m.len() / REC)
    }
    /// The record of game index `i` (game id i + 1).
    #[inline]
    pub fn get(&self, i: usize) -> Sig {
        let m = self.map.as_ref().unwrap();
        Sig::read(&m[i * REC..(i + 1) * REC])
    }
}

/// Sets the duplicate mark on exactly the given games (1-based ids) and clears it on the rest.
pub fn set_duplicates(dir: &Path, ids: &[i64]) -> std::io::Result<()> {
    use std::io::{Read, Seek, SeekFrom, Write};
    let mut f = std::fs::OpenOptions::new().read(true).write(true).open(dir.join("sig.bin"))?;
    let n = f.metadata()?.len() as usize / REC;
    let mut all = vec![0u8; n * REC];
    f.read_exact(&mut all)?;
    for i in 0..n {
        all[i * REC + 11] &= !DUPLICATE;
    }
    for &id in ids {
        if id >= 1 && (id as usize) <= n {
            all[(id as usize - 1) * REC + 11] |= DUPLICATE;
        }
    }
    f.seek(SeekFrom::Start(0))?;
    f.write_all(&all)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn round_trips() {
        let s = Sig { moves_at: 123456789, plies: 87, result: 2, flags: PROMOTION, avg_elo: 2650, year: 1999, departures: 0x0fed_cba9_8765_4321, dep_count: 16, material: [8, 2, 2, 2, 1, 7, 1, 0, 2, 1], bytes: 90 };
        let r = Sig::read(&s.write());
        assert_eq!((r.moves_at, r.plies, r.result, r.flags, r.avg_elo, r.year, r.departures, r.dep_count, r.material, r.bytes), (s.moves_at, s.plies, s.result, s.flags, s.avg_elo, s.year, s.departures, s.dep_count, s.material, s.bytes));
        assert_eq!(r.first_departures(2), (1 << 1) | (1 << 2));
    }
}

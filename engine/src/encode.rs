//! Helpers shared by the importer and the generator: a fixed order for moves,
//! and the hash that recognises the same game twice.

use shakmaty::Move;

/// A stable number for a move: from-square, to-square and promotion piece.
/// Castling uses the king's and rook's squares, the way shakmaty stores it.
#[inline]
pub fn move_key(m: &Move) -> u32 {
    match *m {
        Move::Normal { from, to, promotion, .. } => ((from as u32) << 9) | ((to as u32) << 3) | promotion.map_or(0, |r| r as u32),
        Move::EnPassant { from, to } => ((from as u32) << 9) | ((to as u32) << 3),
        Move::Castle { king, rook } => ((king as u32) << 9) | ((rook as u32) << 3),
        Move::Put { to, role } => ((to as u32) << 3) | role as u32,
    }
}

/// FNV-1a, 64-bit: stable across builds, so hashes stored on disk stay valid.
pub struct Fnv(u64);

impl Fnv {
    pub fn new() -> Fnv {
        Fnv(0xcbf2_9ce4_8422_2325)
    }
    pub fn bytes(&mut self, b: &[u8]) -> &mut Fnv {
        for &x in b {
            self.0 ^= x as u64;
            self.0 = self.0.wrapping_mul(0x0000_0100_0000_01b3);
        }
        self
    }
    pub fn finish(&self) -> u64 {
        self.0
    }
}

/// Two games are the same game when the players, year, result and every move match.
/// Names are compared without case, spaces or punctuation, so "Carlsen, M." and "Carlsen,M" agree.
pub fn game_hash(white: &str, black: &str, year: u32, result: u8, moves: &[u8], setup: Option<&str>) -> u64 {
    let norm = |s: &str| -> Vec<u8> { s.bytes().filter(|b| b.is_ascii_alphanumeric() || *b >= 0x80).map(|b| b.to_ascii_lowercase()).collect() };
    let mut h = Fnv::new();
    h.bytes(&norm(white)).bytes(b"|").bytes(&norm(black)).bytes(b"|").bytes(&year.to_le_bytes()).bytes(&[result]).bytes(moves);
    if let Some(f) = setup {
        h.bytes(f.as_bytes());
    }
    // Never 0, so 0 can mean "no hash" in the store.
    h.finish().max(1) as i64 as u64
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn hash_ignores_name_punctuation() {
        assert_eq!(game_hash("Carlsen, M.", "Caruana,F", 2020, 1, &[1, 2], None), game_hash("carlsen m", "Caruana F", 2020, 1, &[1, 2], None));
        assert_ne!(game_hash("A", "B", 2020, 1, &[1, 2], None), game_hash("A", "B", 2020, 1, &[1, 3], None));
    }
}

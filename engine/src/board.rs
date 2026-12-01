//! The stored move format and a fast board to replay it, after SCID's design.
//!
//! Each side keeps a list of up to 16 pieces; a move is one byte: the high
//! four bits say which piece of the list moves, the low four how it moves
//! (direction, target file or rank, promotion). Queen moves along a diagonal
//! take a second byte. Replaying a game is array updates only, no legal-move
//! generation, so a whole database can be scanned in seconds. When a piece is
//! captured, the last piece of its side's list takes its slot, the same way
//! in the encoder and the decoder.
//!
//! The board also keeps a 64-bit position key (Zobrist hashing of pieces on
//! squares and the side to move), updated with every move.

use shakmaty::{Chess, Color, Position, Role};

pub const EMPTY: u8 = 0;
// Piece codes: colour bit 8 (black), role 1..6 = P N B R Q K.
pub const P: u8 = 1;
pub const N: u8 = 2;
pub const B: u8 = 3;
pub const R: u8 = 4;
pub const Q: u8 = 5;
pub const K: u8 = 6;
pub const BLACK: u8 = 8;

const fn splitmix(mut x: u64) -> u64 {
    x = x.wrapping_add(0x9e37_79b9_7f4a_7c15);
    let mut z = x;
    z = (z ^ (z >> 30)).wrapping_mul(0xbf58_476d_1ce4_e5b9);
    z = (z ^ (z >> 27)).wrapping_mul(0x94d0_49bb_1331_11eb);
    z ^ (z >> 31)
}

/// Random numbers for each piece code (0..16) on each square, and one for Black to move. Fixed for ever: keys are stored on disk.
const KEYS: [[u64; 64]; 16] = {
    let mut t = [[0u64; 64]; 16];
    let mut p = 0;
    while p < 16 {
        let mut s = 0;
        while s < 64 {
            t[p][s] = splitmix((p as u64) * 1000 + s as u64 + 0x5eed);
            s += 1;
        }
        p += 1;
    }
    t
};
const BLACK_TO_MOVE: u64 = splitmix(0xb1ac);

#[inline]
fn file(s: u8) -> u8 {
    s & 7
}
#[inline]
fn rank(s: u8) -> u8 {
    s >> 3
}

/// A move in plain terms: from, to, promotion role (0 for none). Castling is king to its destination square.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Mv {
    pub from: u8,
    pub to: u8,
    pub promo: u8,
}

#[derive(Clone)]
pub struct Board {
    pub sq: [u8; 64],
    list: [[u8; 16]; 2],
    count: [u8; 2],
    slot: [u8; 64],
    /// 0 = White to move, 1 = Black.
    pub turn: u8,
    /// Bits: 1 white O-O, 2 white O-O-O, 4 black O-O, 8 black O-O-O.
    pub castling: u8,
    /// En passant target square, or 64.
    pub ep: u8,
    pub key: u64,
}

impl Board {
    pub fn start() -> Board {
        let mut b = Board::empty();
        let back = [R, N, B, Q, K, B, N, R];
        for f in 0..8u8 {
            b.put(f, back[f as usize]);
            b.put(8 + f, P);
            b.put(48 + f, P | BLACK);
            b.put(56 + f, back[f as usize] | BLACK);
        }
        b.castling = 15;
        b.order_lists();
        b
    }

    fn empty() -> Board {
        Board { sq: [EMPTY; 64], list: [[0; 16]; 2], count: [0; 2], slot: [0; 64], turn: 0, castling: 0, ep: 64, key: 0 }
    }

    fn put(&mut self, s: u8, piece: u8) {
        self.sq[s as usize] = piece;
        self.key ^= KEYS[piece as usize][s as usize];
    }

    /// Kings first, then the other pieces by square: a fixed order every encoder and decoder agrees on.
    fn order_lists(&mut self) {
        self.count = [0; 2];
        for want_king in [true, false] {
            for s in 0..64u8 {
                let p = self.sq[s as usize];
                if p == EMPTY || ((p & 7) == K) != want_king {
                    continue;
                }
                let c = (p >> 3) as usize;
                let i = self.count[c];
                self.list[c][i as usize] = s;
                self.slot[s as usize] = i;
                self.count[c] += 1;
            }
        }
    }

    /// From any legal shakmaty position (a FEN start position, or a search target). None if a side has more than 16 pieces.
    pub fn from_position(pos: &Chess) -> Option<Board> {
        let mut b = Board::empty();
        let board = pos.board();
        for (sq, piece) in board.clone().into_iter() {
            let role = match piece.role {
                Role::Pawn => P,
                Role::Knight => N,
                Role::Bishop => B,
                Role::Rook => R,
                Role::Queen => Q,
                Role::King => K,
            };
            b.put(sq as u8, role | if piece.color == Color::Black { BLACK } else { 0 });
        }
        if board.white().count() > 16 || board.black().count() > 16 {
            return None;
        }
        b.order_lists();
        b.turn = if pos.turn() == Color::White { 0 } else { 1 };
        if b.turn == 1 {
            b.key ^= BLACK_TO_MOVE;
        }
        let c = pos.castles();
        let mut castling = 0;
        if c.has(Color::White, shakmaty::CastlingSide::KingSide) {
            castling |= 1;
        }
        if c.has(Color::White, shakmaty::CastlingSide::QueenSide) {
            castling |= 2;
        }
        if c.has(Color::Black, shakmaty::CastlingSide::KingSide) {
            castling |= 4;
        }
        if c.has(Color::Black, shakmaty::CastlingSide::QueenSide) {
            castling |= 8;
        }
        b.castling = castling;
        b.ep = pos.ep_square(shakmaty::EnPassantMode::Always).map_or(64, |s| s as u8);
        Some(b)
    }

    /// How many pieces are on the board, kings included.
    #[inline]
    pub fn pieces(&self) -> u32 {
        self.count[0] as u32 + self.count[1] as u32
    }

    /// Counts of each piece: [white P N B R Q, black P N B R Q].
    pub fn material(&self) -> [u8; 10] {
        let mut m = [0u8; 10];
        for c in 0..2 {
            for i in 0..self.count[c] as usize {
                let p = self.sq[self.list[c][i] as usize] & 7;
                if (P..=Q).contains(&p) {
                    m[c * 5 + (p - 1) as usize] += 1;
                }
            }
        }
        m
    }

    /// Plays a move on the board (no legality check: the moves come from games already checked at import).
    fn make(&mut self, mv: Mv) {
        let me = self.turn as usize;
        let them = 1 - me;
        let piece = self.sq[mv.from as usize];
        let role = piece & 7;
        let mut captured_at = mv.to;
        // En passant: a pawn moving diagonally to an empty square.
        if role == P && file(mv.from) != file(mv.to) && self.sq[mv.to as usize] == EMPTY {
            captured_at = if me == 0 { mv.to - 8 } else { mv.to + 8 };
        }
        let victim = self.sq[captured_at as usize];
        if victim != EMPTY {
            // The last piece of their list takes the captured piece's slot.
            let i = self.slot[captured_at as usize] as usize;
            let last = self.count[them] as usize - 1;
            let moved = self.list[them][last];
            self.list[them][i] = moved;
            self.slot[moved as usize] = i as u8;
            self.count[them] -= 1;
            self.key ^= KEYS[victim as usize][captured_at as usize];
            self.sq[captured_at as usize] = EMPTY;
        }
        // Move the piece (its slot follows it).
        let i = self.slot[mv.from as usize];
        self.key ^= KEYS[piece as usize][mv.from as usize];
        self.sq[mv.from as usize] = EMPTY;
        let placed = if mv.promo != 0 { mv.promo | (piece & BLACK) } else { piece };
        self.sq[mv.to as usize] = placed;
        self.key ^= KEYS[placed as usize][mv.to as usize];
        self.list[me][i as usize] = mv.to;
        self.slot[mv.to as usize] = i;
        // Castling: the king moves two squares; bring the rook across.
        if role == K && mv.from.abs_diff(mv.to) == 2 {
            let (rf, rt) = if mv.to > mv.from { (mv.to + 1, mv.to - 1) } else { (mv.to - 2, mv.to + 1) };
            let rook = self.sq[rf as usize];
            let ri = self.slot[rf as usize];
            self.key ^= KEYS[rook as usize][rf as usize] ^ KEYS[rook as usize][rt as usize];
            self.sq[rf as usize] = EMPTY;
            self.sq[rt as usize] = rook;
            self.list[me][ri as usize] = rt;
            self.slot[rt as usize] = ri;
        }
        // Castling rights: lost when the king or a rook leaves, or a rook is taken at home.
        for s in [mv.from, mv.to] {
            self.castling &= match s {
                4 => !3,
                7 => !1,
                0 => !2,
                60 => !12,
                63 => !4,
                56 => !8,
                _ => 0xff,
            };
        }
        self.ep = if role == P && mv.from.abs_diff(mv.to) == 16 { (mv.from + mv.to) / 2 } else { 64 };
        self.turn = them as u8;
        self.key ^= BLACK_TO_MOVE;
    }

    /// Encodes `mv` (already known to be legal here) into `out`, then plays it.
    pub fn encode(&mut self, mv: Mv, out: &mut Vec<u8>) {
        let i = self.slot[mv.from as usize];
        let role = self.sq[mv.from as usize] & 7;
        let (f0, r0, f1, r1) = (file(mv.from) as i8, rank(mv.from) as i8, file(mv.to) as i8, rank(mv.to) as i8);
        let (df, dr) = (f1 - f0, r1 - r0);
        let code: u8 = match role {
            K => {
                if df.abs() == 2 {
                    if df > 0 { 8 } else { 9 }
                } else {
                    dir8(df, dr)
                }
            }
            N => knight(df, dr),
            R => rook_code(df, f1 as u8, r1 as u8),
            B => {
                // Two diagonals: the target file says where on it.
                if df == dr { f1 as u8 } else { 8 + f1 as u8 }
            }
            Q => {
                if df == 0 || dr == 0 {
                    rook_code(df, f1 as u8, r1 as u8)
                } else {
                    // Diagonal: escape code (a rank move to its own file, impossible otherwise), then the target square.
                    out.push((i << 4) | f0 as u8);
                    out.push(mv.to);
                    self.make(mv);
                    return;
                }
            }
            _ => {
                // Pawn: 0 push, 1 double push, 2 capture towards the a-file, 3 towards the h-file;
                // promotions 4..15: direction (push, left, right) x piece (Q, R, B, N).
                let dir = if df == 0 { 0 } else if df < 0 { 1 } else { 2 };
                if mv.promo != 0 {
                    let p = match mv.promo {
                        Q => 0,
                        R => 1,
                        B => 2,
                        _ => 3,
                    };
                    4 + dir * 4 + p
                } else if df == 0 {
                    if dr.abs() == 2 { 1 } else { 0 }
                } else {
                    1 + dir
                }
            }
        };
        out.push((i << 4) | code);
        self.make(mv);
    }

    /// Reads one move from `bytes` (one or two bytes), plays it and returns it with the bytes used.
    #[inline]
    pub fn decode(&mut self, bytes: &[u8]) -> Option<(Mv, usize)> {
        let b0 = *bytes.first()?;
        let me = self.turn as usize;
        let i = (b0 >> 4) as usize;
        if i >= self.count[me] as usize {
            return None;
        }
        let code = b0 & 15;
        let from = self.list[me][i];
        let role = self.sq[from as usize] & 7;
        let (f0, r0) = (file(from) as i8, rank(from) as i8);
        let fwd: i8 = if me == 0 { 1 } else { -1 };
        let mut used = 1;
        let (to, promo): (i8, u8) = match role {
            K => match code {
                8 => (from as i8 + 2, 0),
                9 => (from as i8 - 2, 0),
                c => {
                    let (df, dr) = DIR8[c as usize & 7];
                    ((r0 + dr) * 8 + f0 + df, 0)
                }
            },
            N => {
                let (df, dr) = KNIGHT[code as usize & 7];
                ((r0 + dr) * 8 + f0 + df, 0)
            }
            R => (rook_target(code, f0, r0), 0),
            B => {
                let f1 = (code & 7) as i8;
                let df = f1 - f0;
                let dr = if code < 8 { df } else { -df };
                ((r0 + dr) * 8 + f1, 0)
            }
            Q => {
                if code < 8 && code as i8 == f0 {
                    used = 2;
                    (*bytes.get(1)? as i8, 0)
                } else {
                    (rook_target(code, f0, r0), 0)
                }
            }
            _ => {
                let (df, dr, promo) = match code {
                    0 => (0, fwd, 0),
                    1 => (0, 2 * fwd, 0),
                    2 => (-1, fwd, 0),
                    3 => (1, fwd, 0),
                    c => {
                        let dir = (c - 4) / 4;
                        let p = [Q, R, B, N][((c - 4) % 4) as usize];
                        ([0, -1, 1][dir as usize], fwd, p)
                    }
                };
                ((r0 + dr) * 8 + f0 + df, promo)
            }
        };
        if !(0..64).contains(&to) {
            return None;
        }
        let mv = Mv { from, to: to as u8, promo };
        self.make(mv);
        Some((mv, used))
    }
}

const DIR8: [(i8, i8); 8] = [(0, 1), (1, 1), (1, 0), (1, -1), (0, -1), (-1, -1), (-1, 0), (-1, 1)];
const KNIGHT: [(i8, i8); 8] = [(1, 2), (2, 1), (2, -1), (1, -2), (-1, -2), (-2, -1), (-2, 1), (-1, 2)];

fn dir8(df: i8, dr: i8) -> u8 {
    DIR8.iter().position(|&d| d == (df, dr)).unwrap_or(0) as u8
}
fn knight(df: i8, dr: i8) -> u8 {
    KNIGHT.iter().position(|&d| d == (df, dr)).unwrap_or(0) as u8
}
/// Along a rank: the target file (0-7). Along a file: 8 + the target rank.
fn rook_code(df: i8, f1: u8, r1: u8) -> u8 {
    if df != 0 { f1 } else { 8 + r1 }
}
fn rook_target(code: u8, f0: i8, r0: i8) -> i8 {
    if code < 8 { r0 * 8 + code as i8 } else { (code as i8 - 8) * 8 + f0 }
}

/// A shakmaty move in this module's terms.
pub fn from_shakmaty(m: &shakmaty::Move) -> Mv {
    let role = |r: Option<Role>| match r {
        Some(Role::Queen) => Q,
        Some(Role::Rook) => R,
        Some(Role::Bishop) => B,
        Some(Role::Knight) => N,
        _ => 0,
    };
    match *m {
        shakmaty::Move::Normal { from, to, promotion, .. } => Mv { from: from as u8, to: to as u8, promo: role(promotion) },
        shakmaty::Move::EnPassant { from, to } => Mv { from: from as u8, to: to as u8, promo: 0 },
        shakmaty::Move::Castle { king, rook } => {
            let k = king as u8;
            Mv { from: k, to: if rook as u8 > k { k + 2 } else { k - 2 }, promo: 0 }
        }
        shakmaty::Move::Put { to, .. } => Mv { from: to as u8, to: to as u8, promo: 0 },
    }
}

/// The shakmaty move for a decoded move, to write SAN.
pub fn to_shakmaty(pos: &Chess, mv: Mv) -> Option<shakmaty::Move> {
    use shakmaty::uci::UciMove;
    let sq = |s: u8| shakmaty::Square::try_from(s as u32).ok();
    let promotion = match mv.promo {
        Q => Some(Role::Queen),
        R => Some(Role::Rook),
        B => Some(Role::Bishop),
        N => Some(Role::Knight),
        _ => None,
    };
    UciMove::Normal { from: sq(mv.from)?, to: sq(mv.to)?, promotion }.to_move(pos).ok()
}

/// A compact u16 for a move: from, to, promotion.
#[inline]
pub fn pack(mv: Mv) -> u16 {
    ((mv.from as u16) << 9) | ((mv.to as u16) << 3) | mv.promo as u16
}

pub fn unpack(v: u16) -> Mv {
    Mv { from: (v >> 9) as u8, to: ((v >> 3) & 63) as u8, promo: (v & 7) as u8 }
}

/// Home squares of the 16 pawns, in signature order: a2..h2 then a7..h7.
pub const HOME: [u8; 16] = [8, 9, 10, 11, 12, 13, 14, 15, 48, 49, 50, 51, 52, 53, 54, 55];

impl Board {
    /// Which home-pawn squares no longer hold their own pawn, as a 16-bit set in HOME order.
    pub fn departed(&self) -> u16 {
        let mut set = 0u16;
        for (i, &s) in HOME.iter().enumerate() {
            let want = if i < 8 { P } else { P | BLACK };
            if self.sq[s as usize] != want {
                set |= 1 << i;
            }
        }
        set
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use shakmaty::san::San;

    fn roundtrip(start: Chess, sans: &[&str]) {
        let mut pos = start.clone();
        let mut b = Board::from_position(&pos).unwrap();
        let mut bytes = Vec::new();
        let mut keys = Vec::new();
        for s in sans {
            let m = s.parse::<San>().unwrap().to_move(&pos).unwrap();
            b.encode(from_shakmaty(&m), &mut bytes);
            pos.play_unchecked(&m);
            keys.push(b.key);
            // The incremental key matches one computed from scratch.
            assert_eq!(b.key, Board::from_position(&pos).unwrap().key, "key after {s}");
        }
        let mut pos = start.clone();
        let mut d = Board::from_position(&pos).unwrap();
        let mut at = 0;
        for (n, s) in sans.iter().enumerate() {
            let (mv, used) = d.decode(&bytes[at..]).unwrap();
            at += used;
            let m = to_shakmaty(&pos, mv).unwrap();
            assert_eq!(San::from_move(&pos, &m).to_string(), s.trim_end_matches(['+', '#']));
            pos.play_unchecked(&m);
            assert_eq!(d.key, keys[n]);
            assert_eq!(d.sq, Board::from_position(&pos).unwrap().sq);
        }
        assert_eq!(at, bytes.len());
    }

    #[test]
    fn round_trips_every_kind_of_move() {
        // Castling both ways, diagonal and straight queen moves, rook moves, bishops on both diagonals.
        roundtrip(Chess::default(), &["d4", "d5", "c4", "e6", "Nc3", "Nf6", "Bg5", "Be7", "e3", "O-O", "Nf3", "Nbd7", "Qc2", "c6", "Bd3", "dxc4", "Bxc4", "b5", "Bd3", "Bb7", "O-O-O", "Qa5", "Kb1", "b4", "Na4", "Qxa4", "Qxa4", "Rfd8", "Rc1", "Nb6", "Qa6", "Bxa6", "Bxa6"]);
        // En passant, a promotion that captures, then kingside castling.
        roundtrip(Chess::default(), &["e4", "a6", "e5", "d5", "exd6", "Nf6", "dxc7", "Nc6", "cxd8=Q+", "Kxd8", "Nf3", "Bg4", "Be2", "e6", "O-O", "Bd6"]);
        // From a set-up position: an under-promotion and a black promotion.
        let fen: shakmaty::fen::Fen = "4k3/1P6/8/8/8/8/6p1/4K2R w K - 0 1".parse().unwrap();
        let pos: Chess = fen.into_position(shakmaty::CastlingMode::Standard).unwrap();
        roundtrip(pos, &["b8=N", "g1=Q+", "Rxg1", "Kf7", "Rg7+", "Kxg7", "Ke2"]);
    }

    #[test]
    fn tracks_departed_home_pawns() {
        let mut pos = Chess::default();
        let mut b = Board::start();
        let mut out = Vec::new();
        for s in ["e4", "c5", "Nf3"] {
            let m = s.parse::<San>().unwrap().to_move(&pos).unwrap();
            b.encode(from_shakmaty(&m), &mut out);
            pos.play_unchecked(&m);
        }
        assert_eq!(b.departed(), (1 << 4) | (1 << 10));
        assert_eq!(b.material(), [8, 2, 2, 2, 1, 8, 2, 2, 2, 1]);
    }
}

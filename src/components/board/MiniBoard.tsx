const ROLE: Record<string, string> = { p: "pawn", n: "knight", b: "bishop", r: "rook", q: "queen", k: "king" };

/**
 * A small diagram of a position: sixty-four squares and the pieces, drawn with plain elements so a page
 * can show a dozen of them at no cost (the full board is a program of its own). It is a picture, not a
 * board to play on: a lesson shows one where a book had a diagram, and selecting it puts the position
 * on the real board beside the text. Seen from White's side unless `flipped`.
 */
export function MiniBoard({ fen, flipped = false, label, className = "" }: { fen: string; flipped?: boolean; label?: string; className?: string }) {
  const rows = fen.split(" ")[0].split("/");
  const squares: { piece: string | null; dark: boolean }[] = [];
  rows.forEach((row, r) => {
    let f = 0;
    for (const ch of row) {
      if (/\d/.test(ch)) {
        for (let k = 0; k < Number(ch); k++, f++) squares.push({ piece: null, dark: (r + f) % 2 === 1 });
      } else {
        squares.push({ piece: ch, dark: (r + f) % 2 === 1 });
        f++;
      }
    }
  });
  const shown = flipped ? [...squares].reverse() : squares;
  const toMove = fen.split(" ")[1] === "b" ? "Black" : "White";
  return (
    <span role="img" aria-label={label ?? `A position, ${toMove} to move`} className={`inline-grid aspect-square grid-cols-8 overflow-hidden rounded-[3px] ${className}`} style={{ background: "var(--square-light)" }}>
      {shown.map((s, i) => (
        <span key={i} aria-hidden className="grid place-items-center" style={s.dark ? { background: "var(--square-dark)" } : undefined}>
          {s.piece && <span className={`fig-${ROLE[s.piece.toLowerCase()]}-${s.piece === s.piece.toUpperCase() ? "white" : "black"} block size-[88%] bg-contain bg-center bg-no-repeat`} />}
        </span>
      ))}
    </span>
  );
}

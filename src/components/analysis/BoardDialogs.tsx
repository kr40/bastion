"use client";

import { useEffect, useState } from "react";
import { BoardEditor, fromFen, type Placement, placementFen, START } from "@/components/games/BoardEditor";
import { Button } from "@/components/ui/Button";
import { FIELD_LABEL } from "@/components/ui/Text";
import { validateFen } from "@/lib/chess/position";
import { type GameTree, newTree, treeFromPgn } from "@/lib/chess/tree";
import { postJson } from "@/lib/http";

/** Picks (or makes) one of your databases and saves the game there with everything added to it. */
export function SaveToDatabase({ tree, source, onSaved }: { tree: GameTree; source: string | null; onSaved: (id: number) => void }) {
  const [dbs, setDbs] = useState<{ id: number; name: string; games: number }[] | null>(null);
  const [pick, setPick] = useState<number | "new">("new");
  const [name, setName] = useState("My analysis");
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    fetch("/api/userdb")
      .then((r) => r.json())
      .then((j) => {
        if (!live) return;
        setDbs(j.databases);
        if (j.databases.length) setPick(j.databases[0].id);
      })
      .catch(() => live && setDbs([]));
    return () => {
      live = false;
    };
  }, []);
  return (
    <form
      className="flex flex-col gap-4 p-6"
      onSubmit={async (e) => {
        e.preventDefault();
        const post = (b: Record<string, unknown>) => postJson("/api/userdb", b).then((r) => r.json());
        try {
          const dbId = pick === "new" ? (await post({ action: "create", name })).id : pick;
          const r = await post({ action: "save", db: dbId, tree, source });
          if (!r.id) throw new Error(r.error ?? "Couldn't save.");
          onSaved(r.id);
        } catch (err) {
          setError((err as Error).message);
        }
      }}
    >
      <h2 className="text-h3">Save to one of your databases</h2>
      <p className="text-small text-ink-soft">The game is saved with its side lines, comments, marks and drawings, and keeps saving as you work on it.</p>
      {!dbs ? (
        <div className="skeleton h-10 w-full" />
      ) : (
        <fieldset className="flex flex-col gap-1.5 text-small">
          <legend className="sr-only">Database</legend>
          {dbs.map((d) => (
            <label key={d.id} className="inline-flex items-center gap-2">
              <input type="radio" checked={pick === d.id} onChange={() => setPick(d.id)} className="accent-[var(--brass)]" />
              {d.name} <span className="text-ink-faint">({d.games})</span>
            </label>
          ))}
          <label className="inline-flex items-center gap-2">
            <input type="radio" checked={pick === "new"} onChange={() => setPick("new")} className="accent-[var(--brass)]" />A new database:
            <input value={name} onChange={(e) => setName(e.target.value)} onFocus={() => setPick("new")} className="h-8 flex-1 rounded-control border border-line-strong bg-paper px-2 outline-none focus:border-brass" />
          </label>
        </fieldset>
      )}
      {error && (
        <p role="alert" className="text-small text-blunder">
          {error}
        </p>
      )}
      <div className="flex justify-end">
        <Button type="submit" variant="primary">
          Save
        </Button>
      </div>
    </form>
  );
}

/** Place pieces, choose who moves and the castling rights, then analyze from there. */
export function SetupPanel({ fen, onDone, onClose }: { fen: string; onDone: (fen: string) => void; onClose: () => void }) {
  const [placement, setPlacement] = useState<Placement>(() => fromFen(fen) ?? START);
  const parts = fen.split(" ");
  const [turn, setTurn] = useState<"w" | "b">(parts[1] === "b" ? "b" : "w");
  const [castling, setCastling] = useState(parts[2] && parts[2] !== "-" ? parts[2] : "");
  const [error, setError] = useState<string | null>(null);
  const toggle = (c: string) => setCastling((x) => (x.includes(c) ? x.replace(c, "") : "KQkq".split("").filter((k) => x.includes(k) || k === c).join("")));
  return (
    <form
      className="flex flex-col gap-4 p-6"
      onSubmit={(e) => {
        e.preventDefault();
        const f = `${placementFen(placement)} ${turn} ${castling || "-"} - 0 1`;
        const v = validateFen(f);
        if ("error" in v) return setError(v.error);
        onDone(v.fen);
      }}
    >
      <h2 className="text-h3">Set up a position</h2>
      <BoardEditor value={placement} onChange={setPlacement} />
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-small">
        <label className="inline-flex items-center gap-2">
          To move
          <select value={turn} onChange={(e) => setTurn(e.target.value as "w" | "b")} className="h-9 rounded-control border border-line-strong bg-paper px-2">
            <option value="w">White</option>
            <option value="b">Black</option>
          </select>
        </label>
        <fieldset className="flex items-center gap-3">
          <legend className="sr-only">Castling rights</legend>
          {(["K", "Q", "k", "q"] as const).map((c) => (
            <label key={c} className="inline-flex items-center gap-1">
              <input type="checkbox" checked={castling.includes(c)} onChange={() => toggle(c)} className="accent-[var(--brass)]" />
              {c === "K" ? "White O-O" : c === "Q" ? "White O-O-O" : c === "k" ? "Black O-O" : "Black O-O-O"}
            </label>
          ))}
        </fieldset>
      </div>
      <div className="flex gap-2 text-small">
        <Button type="button" variant="quiet" onClick={() => setPlacement(START)}>
          Start position
        </Button>
        <Button type="button" variant="quiet" onClick={() => setPlacement({})}>
          Empty board
        </Button>
      </div>
      {error && (
        <p role="alert" className="text-small text-blunder">
          {error}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="quiet" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" variant="primary">
          Analyze this position
        </Button>
      </div>
    </form>
  );
}

/** Paste a FEN or PGN to load onto the analysis board or merge as side lines. */
export function LoadPanel({ onLoad, onMerge, onClose }: { onLoad: (tree: GameTree) => void; onMerge?: (tree: GameTree) => string | null; onClose: () => void }) {
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const submit = () => {
    const input = text.trim();
    if (!input) return setError("Paste a FEN or a PGN first.");
    // A FEN is a single line with slashes and no move numbers.
    if (!input.includes("\n") && input.split("/").length === 8 && !/\d+\.\s/.test(input)) {
      const r = validateFen(input);
      if ("error" in r) return setError(r.error);
      return onLoad(newTree(r.fen));
    }
    const t = treeFromPgn(input);
    if ("error" in t) return setError(t.error);
    onLoad(t);
  };
  return (
    <div className="p-5">
      <label htmlFor="load-input" className={FIELD_LABEL}>
        Paste a FEN or a PGN
      </label>
      <p className="text-caption text-ink-soft">Variations, comments and marks in the PGN are kept.</p>
      <textarea
        id="load-input"
        data-autofocus
        rows={5}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setError(null);
        }}
        placeholder={"1. e4 e5 2. Nf3 (2. Bc4 Nf6) 2... Nc6 3. Bc4\nor rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1"}
        className="mt-2 w-full resize-y rounded-control border border-line-strong bg-paper px-3 py-2 font-mono text-small outline-none placeholder:text-ink-faint focus:border-brass"
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? "load-error" : undefined}
      />
      {error && (
        <p id="load-error" className="mt-2 text-small text-blunder">
          {error}
        </p>
      )}
      <div className="mt-3 flex gap-2">
        <Button variant="secondary" onClick={submit}>
          Load onto the board
        </Button>
        {onMerge && (
          <Button
            variant="quiet"
            onClick={() => {
              const t = treeFromPgn(text.trim());
              if ("error" in t) return setError(t.error);
              const problem = onMerge(t);
              if (problem) setError(problem);
            }}
            title="Its moves join the game on the board: shared moves are kept once, the rest become side lines"
          >
            Add to this game as side lines
          </Button>
        )}
        <Button variant="quiet" onClick={onClose}>
          Cancel
        </Button>
      </div>
    </div>
  );
}

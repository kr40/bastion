"use client";

import { Copy, Download, FolderInput, Pencil, Printer, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { BackLink } from "@/components/ui/BackLink";
import { Button } from "@/components/ui/Button";
import { type Column, DataTable } from "@/components/ui/DataTable";
import { ConfirmDialog, Dialog, PromptDialog } from "@/components/ui/Dialog";
import { PageHeader } from "@/components/ui/PageHeader";
import { PickUserDb, userDbPost } from "./MyDatabases";

interface Game {
  id: number;
  white: string;
  black: string;
  event: string | null;
  date: string | null;
  result: string;
  whiteElo: number | null;
  blackElo: number | null;
  eco: string | null;
  plies: number;
  annotated: boolean;
}

const HEADER_FIELDS = [
  ["White", "White"],
  ["WhiteElo", "White's rating"],
  ["Black", "Black"],
  ["BlackElo", "Black's rating"],
  ["Event", "Event"],
  ["Site", "Site"],
  ["Date", "Date (YYYY.MM.DD)"],
  ["Round", "Round"],
  ["Result", "Result"],
  ["ECO", "ECO"],
  ["Annotator", "Annotator"],
] as const;

/** One of your databases: its games, with selection for moving, copying, deleting and exporting, and header editing. */
export function UserDbView({ id, name: initialName }: { id: number; name: string }) {
  const router = useRouter();
  const [name, setName] = useState(initialName);
  const [games, setGames] = useState<Game[] | null>(null);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [moving, setMoving] = useState<"move" | "copy" | null>(null);
  const [renaming, setRenaming] = useState(false);
  const [confirmDeleteDb, setConfirmDeleteDb] = useState(false);
  const [confirmDeleteGames, setConfirmDeleteGames] = useState(false);
  const [editing, setEditing] = useState<{ id: number; headers: Record<string, string> } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(() => {
    fetch(`/api/userdb?db=${id}`)
      .then((r) => r.json())
      .then((j) => setGames(j.games ?? []))
      .catch(() => setGames([]));
  }, [id]);
  useEffect(() => {
    load();
  }, [load]);

  const toggle = (g: Game) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(g.id)) n.delete(g.id);
      else n.add(g.id);
      return n;
    });
  const ids = [...selected];

  const columns: Column<Game>[] = [
    {
      id: "pick",
      header: "Select",
      srOnlyHeader: true,
      className: "w-8",
      cell: (g) => <input type="checkbox" aria-label={`Select ${g.white} vs ${g.black}`} checked={selected.has(g.id)} onChange={() => toggle(g)} className="accent-[var(--brass)]" />,
    },
    { id: "white", header: "White", className: "max-w-[12rem] truncate", sortValue: (g) => g.white, cell: (g) => <span className="font-semibold">{g.white}</span> },
    { id: "whiteElo", header: "Elo", align: "right", sortValue: (g) => g.whiteElo, cell: (g) => <span className="text-ink-soft">{g.whiteElo ?? ""}</span> },
    { id: "black", header: "Black", className: "max-w-[12rem] truncate", sortValue: (g) => g.black, cell: (g) => <span className="font-semibold">{g.black}</span> },
    { id: "blackElo", header: "Elo", align: "right", sortValue: (g) => g.blackElo, cell: (g) => <span className="text-ink-soft">{g.blackElo ?? ""}</span> },
    { id: "result", header: "Result", sortValue: (g) => g.result, cell: (g) => <span className="tabular">{g.result === "1/2-1/2" ? "½-½" : g.result}</span> },
    { id: "eco", header: "ECO", hideable: true, sortValue: (g) => g.eco, cell: (g) => <span className="tabular text-ink-soft">{g.eco ?? ""}</span> },
    { id: "moves", header: "Moves", align: "right", sortValue: (g) => g.plies, cell: (g) => Math.ceil(g.plies / 2) },
    { id: "date", header: "Date", sortValue: (g) => g.date, cell: (g) => <span className="tabular whitespace-nowrap text-ink-soft">{(g.date ?? "").replace(/\.\?\?/g, "").replace("????", "")}</span> },
    { id: "event", header: "Event", hideable: true, className: "max-w-[14rem] truncate text-ink-soft", sortValue: (g) => g.event, cell: (g) => g.event ?? "" },
    { id: "notes", header: "Notes", cell: (g) => (g.annotated ? <span className="text-caption text-brass-text">Annotated</span> : null) },
    {
      id: "edit",
      header: "Edit",
      srOnlyHeader: true,
      className: "w-10",
      cell: (g) => (
        <button
          type="button"
          aria-label={`Edit the headers of ${g.white} vs ${g.black}`}
          title="Edit the headers"
          onClick={async () => {
            try {
              const r = await fetch(`/api/userdb?game=${g.id}`);
              if (!r.ok) return;
              const j = (await r.json()) as { tree?: { headers?: Record<string, string> } };
              setEditing({ id: g.id, headers: j.tree?.headers ?? {} });
            } catch {
              // Ignore transient fetch errors.
            }
          }}
          className="grid size-7 place-items-center rounded-control text-ink-soft hover:bg-surface-sunk hover:text-ink"
        >
          <Pencil aria-hidden className="size-4" />
        </button>
      ),
    },
  ];

  const exportHref = (annotations: boolean) => `/api/userdb?export=${id}${ids.length ? `&ids=${ids.join(",")}` : ""}${annotations ? "" : "&annotations=0"}`;

  return (
    <div>
      <PageHeader
        back={<BackLink href="/games/databases/mine" label="My databases" />}
        title={name}
        actions={
          <>
            <a href={exportHref(true)} download className="inline-flex h-10 items-center gap-2 rounded-control px-3 text-small font-semibold text-ink-soft transition-colors hover:bg-surface-sunk hover:text-ink">
              <Download aria-hidden className="size-4" />
              {ids.length ? `Export ${ids.length} as PGN` : "Export as PGN"}
            </a>
            <a href={exportHref(false)} download className="inline-flex h-10 items-center rounded-control px-3 text-small text-ink-soft transition-colors hover:bg-surface-sunk hover:text-ink">
              without notes
            </a>
            <Button variant="quiet" onClick={() => setRenaming(true)}>
              Rename
            </Button>
            <Button variant="quiet" onClick={() => setConfirmDeleteDb(true)} icon={<Trash2 aria-hidden className="size-4" />}>
              Delete database
            </Button>
          </>
        }
      />

      {ids.length > 0 && (
        <div className="mt-4 flex flex-wrap items-center gap-1 rounded-panel border border-line bg-surface px-3 py-1.5 text-small" role="toolbar" aria-label="Selected games">
          <span className="mr-2 font-semibold">{ids.length} selected</span>
          <Button variant="quiet" onClick={() => setMoving("move")} icon={<FolderInput aria-hidden className="size-4" />}>
            Move to…
          </Button>
          <Button variant="quiet" onClick={() => setMoving("copy")} icon={<Copy aria-hidden className="size-4" />}>
            Copy to…
          </Button>
          {ids.length === 1 && (
            <a href={`/games/print?u=${ids[0]}`} className="inline-flex h-10 items-center gap-2 rounded-control px-3 font-semibold text-ink-soft transition-colors hover:bg-surface-sunk hover:text-ink">
              <Printer aria-hidden className="size-4" />
              Print
            </a>
          )}
          <Button variant="quiet" onClick={() => setConfirmDeleteGames(true)} icon={<Trash2 aria-hidden className="size-4" />}>
            Delete
          </Button>
          <button type="button" onClick={() => setSelected(new Set())} className="ml-auto text-ink-soft hover:text-ink">
            Clear the selection
          </button>
        </div>
      )}
      {notice && (
        <p role="status" className="mt-2 text-small text-ink-soft">
          {notice}
        </p>
      )}

      <div className="mt-6">
        {!games ? (
          <div className="skeleton h-40 w-full" />
        ) : games.length === 0 ? (
          <p className="rounded-panel border border-dashed border-line-strong px-4 py-5 text-small text-ink-soft">No games yet. Save one here from the analysis board, or copy games in from the Databases clipboard.</p>
        ) : (
          <DataTable rows={games} rowKey={(g) => g.id} rowHref={(g) => `/analysis?u=${g.id}`} storageKey="user-db" caption={`Games in ${name}`} minWidth="760px" maxHeight="calc(100dvh - 18rem)" columns={columns} />
        )}
      </div>

      {moving && (
        <Dialog label={moving === "move" ? "Move games" : "Copy games"} onClose={() => setMoving(null)}>
          <PickUserDb
            label={`${moving === "move" ? "Move" : "Copy"} ${ids.length} ${ids.length === 1 ? "game" : "games"} to`}
            onCancel={() => setMoving(null)}
            onPick={async (to) => {
              await userDbPost({ action: moving, ids, to });
              setNotice(`${ids.length} ${ids.length === 1 ? "game" : "games"} ${moving === "move" ? "moved" : "copied"}.`);
              setMoving(null);
              setSelected(new Set());
              load();
            }}
          />
        </Dialog>
      )}

      {editing && (
        <Dialog label="Edit the headers" onClose={() => setEditing(null)}>
          <form
            className="flex flex-col gap-3 p-6"
            onSubmit={async (e) => {
              e.preventDefault();
              await userDbPost({ action: "headers", id: editing.id, headers: editing.headers });
              setEditing(null);
              load();
            }}
          >
            <h2 className="text-h3">Edit the headers</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              {HEADER_FIELDS.map(([k, label]) => (
                <label key={k} className="text-caption text-ink-soft">
                  {label}
                  {k === "Result" ? (
                    <select value={editing.headers[k] ?? "*"} onChange={(e) => setEditing({ ...editing, headers: { ...editing.headers, [k]: e.target.value } })} className="mt-0.5 h-9 w-full rounded-control border border-line-strong bg-paper px-2 text-small text-ink outline-none focus:border-brass">
                      {["1-0", "0-1", "1/2-1/2", "*"].map((r) => (
                        <option key={r} value={r}>
                          {r === "*" ? "Unknown or unfinished" : r}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      value={editing.headers[k] ?? ""}
                      onChange={(e) => setEditing({ ...editing, headers: { ...editing.headers, [k]: e.target.value } })}
                      className="mt-0.5 h-9 w-full rounded-control border border-line-strong bg-paper px-2 text-small text-ink outline-none focus:border-brass"
                    />
                  )}
                </label>
              ))}
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="quiet" onClick={() => setEditing(null)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary">
                Save
              </Button>
            </div>
          </form>
        </Dialog>
      )}

      {renaming && (
        <PromptDialog
          title="Rename database"
          label="Database name"
          defaultValue={name}
          confirmLabel="Rename"
          onSubmit={(n) => {
            void userDbPost({ action: "rename", id, name: n }).then(() => setName(n));
          }}
          onClose={() => setRenaming(false)}
        />
      )}
      {confirmDeleteDb && (
        <ConfirmDialog
          title={`Delete "${name}"?`}
          body={`Delete "${name}" and its ${games?.length ?? 0} games? This can't be undone.`}
          confirmLabel="Delete database"
          tone="danger"
          onConfirm={() => {
            void userDbPost({ action: "delete-db", id }).then(() => router.push("/games/databases/mine"));
          }}
          onClose={() => setConfirmDeleteDb(false)}
        />
      )}
      {confirmDeleteGames && (
        <ConfirmDialog
          title={`Delete ${ids.length} ${ids.length === 1 ? "game" : "games"}?`}
          body="This removes the selected games from this database and can't be undone."
          confirmLabel="Delete"
          tone="danger"
          onConfirm={() => {
            void userDbPost({ action: "delete", ids }).then(() => {
              setSelected(new Set());
              load();
            });
          }}
          onClose={() => setConfirmDeleteGames(false)}
        />
      )}
    </div>
  );
}

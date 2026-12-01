import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { PrintButton } from "@/components/games/PrintButton";
import { BackLink } from "@/components/ui/BackLink";
import { PageHeader } from "@/components/ui/PageHeader";
import { type GameTree, ROOT, type TreeNode } from "@/lib/chess/tree";
import { getUserGame } from "@/server/userdb";

export const metadata: Metadata = { title: "Print a game" };

type Search = Promise<Record<string, string | string[] | undefined>>;
const PIECE: Record<string, string> = { p: "P", n: "N", b: "B", r: "R", q: "Q", k: "K" };

/** A board diagram as SVG, in the Merida set (which prints cleanly), White at the bottom. */
function Diagram({ fen, caption }: { fen: string; caption: string }) {
  const rows = fen.split(" ")[0].split("/");
  const cells: React.ReactNode[] = [];
  rows.forEach((row, r) => {
    let f = 0;
    for (const ch of row) {
      if (/\d/.test(ch)) {
        f += Number(ch);
        continue;
      }
      const colour = ch === ch.toUpperCase() ? "w" : "b";
      cells.push(<image key={`${r}-${f}`} href={`/pieces/merida/${colour}${PIECE[ch.toLowerCase()]}.svg`} x={f * 10} y={r * 10} width={10} height={10} />);
      f++;
    }
  });
  return (
    <figure className="print-diagram my-3 inline-block w-[15rem] break-inside-avoid align-top">
      <svg viewBox="0 0 80 80" className="w-full border border-[#333]" role="img" aria-label={caption}>
        {Array.from({ length: 64 }, (_, i) => (
          <rect key={i} x={(i % 8) * 10} y={Math.floor(i / 8) * 10} width={10} height={10} fill={((i % 8) + Math.floor(i / 8)) % 2 === 0 ? "#f0e6d2" : "#b9a385"} />
        ))}
        {cells}
      </svg>
      <figcaption className="mt-0.5 text-center text-caption">{caption}</figcaption>
    </figure>
  );
}

const number = (n: TreeNode, force: boolean) => {
  const move = Math.floor(n.ply / 2) + 1;
  return n.ply % 2 === 0 ? `${move}.` : force ? `${move}…` : "";
};

/** A side line as plain text, with its own side lines in brackets. */
function lineText(tree: GameTree, id: number): string {
  const out: string[] = [];
  let at = id;
  let first = true;
  for (;;) {
    const n = tree.nodes[at];
    out.push(`${n.pre ? `(${n.pre}) ` : ""}${number(n, first)}${n.san}${n.nag ?? ""}${n.comment ? ` ${n.comment}` : ""}`);
    first = !!n.comment;
    const [main, ...alts] = n.children;
    for (const alt of alts) out.push(`(${lineText(tree, alt)})`);
    if (main === undefined) break;
    at = main;
  }
  return out.join(" ");
}

async function Sheet({ searchParams }: { searchParams: Search }) {
  await connection();
  const q = await searchParams;
  const id = Number(q.u);
  const g = id ? await getUserGame(id) : null;
  if (!g)
    return (
      <div className="page page-read">
        <PageHeader back={<BackLink href="/games/databases/mine" label="My databases" />} title="Print a game" />
        <p className="mt-4 text-body text-ink-soft">
          Open a game from one of{" "}
          <Link href="/games/databases/mine" className="font-semibold text-brass-text underline-offset-2 hover:underline">
            your databases
          </Link>{" "}
          and use its print button.
        </p>
      </div>
    );
  const tree = g.tree;
  const h = tree.headers;
  // Diagrams at the positions marked critical; with none marked, every 20 half-moves. Always the final position.
  const main: TreeNode[] = [];
  for (let at = tree.nodes[ROOT].children[0]; at !== undefined; at = tree.nodes[at].children[0]) main.push(tree.nodes[at]);
  const marked = main.some((n) => n.critical);
  const diagramAfter = (n: TreeNode, i: number) => (marked ? !!n.critical : (i + 1) % 20 === 0) && i < main.length - 1;

  const body: React.ReactNode[] = [];
  let force = true;
  main.forEach((n, i) => {
    const parent = tree.nodes[n.parent!];
    if (n.pre) body.push(<span key={`pre${n.id}`} className="italic">{` ${n.pre} `}</span>);
    body.push(
      <b key={`m${n.id}`} className="whitespace-nowrap">
        {` ${number(n, force)}${n.san}${n.nag ?? ""}`}
      </b>,
    );
    force = false;
    if (n.comment) {
      body.push(<span key={`c${n.id}`}>{` ${n.comment} `}</span>);
      force = true;
    }
    for (const alt of parent.children.slice(1)) {
      body.push(<span key={`v${alt}`} className="text-ink-soft print:text-[#444]">{` (${lineText(tree, alt)}) `}</span>);
      force = true;
    }
    if (n.question) body.push(<span key={`q${n.id}`} className="italic">{` [${n.question}] `}</span>);
    if (diagramAfter(n, i)) {
      body.push(
        <span key={`d${n.id}`} className="block text-center">
          <Diagram fen={n.fen} caption={`After ${number(n, true)}${n.san}`} />
        </span>,
      );
      force = true;
    }
  });
  const last = main.at(-1);

  return (
    <article className="print-sheet mx-auto max-w-[44rem] bg-paper text-ink">
      <div className="print-hide mb-4 flex items-center justify-between gap-3">
        <BackLink href="/games/databases/mine" label="My databases" />
        <PrintButton />
      </div>
      <header className="border-b border-line pb-2">
        <h1 className="font-display text-h2">
          {h.White ?? "White"} {h.WhiteElo ? <span className="text-body text-ink-soft">({h.WhiteElo})</span> : null} – {h.Black ?? "Black"} {h.BlackElo ? <span className="text-body text-ink-soft">({h.BlackElo})</span> : null}
        </h1>
        <p className="text-small text-ink-soft">{[h.Event, h.Site, h.Date, h.Round ? `round ${h.Round}` : null, h.ECO].filter((x) => x && x !== "?").join(", ")}</p>
      </header>
      {tree.nodes[ROOT].comment && <p className="mt-3 italic">{tree.nodes[ROOT].comment}</p>}
      <p className="mt-3 text-body leading-relaxed">
        {body}
        <b>{` ${h.Result ?? ""}`}</b>
      </p>
      {last && (
        <div className="text-center">
          <Diagram fen={last.fen} caption="Final position" />
        </div>
      )}
    </article>
  );
}

export default function PrintPage({ searchParams }: { searchParams: Search }) {
  return (
    <Suspense fallback={<div className="skeleton h-64 w-full" />}>
      <Sheet searchParams={searchParams} />
    </Suspense>
  );
}

import { describe, expect, it } from "vitest";
import { createNodeEngine } from "./node";
import type { EngineTransport } from "./types";
import { UciEngine } from "./uci-engine";

const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

/** A scripted engine: answers handshake commands and lets the test emit search output. */
function fakeTransport() {
  let listener: (l: string) => void = () => {};
  const sent: string[] = [];
  const t: EngineTransport & { emit: (l: string) => void; sent: string[] } = {
    sent,
    send(cmd) {
      sent.push(cmd);
      if (cmd === "uci") queueMicrotask(() => listener("uciok"));
      if (cmd === "isready") queueMicrotask(() => listener("readyok"));
      if (cmd === "stop") queueMicrotask(() => listener("bestmove e2e4"));
    },
    onLine(l) {
      listener = l;
    },
    terminate() {},
    emit: (l) => listener(l),
  };
  return t;
}

const tick = () => new Promise((r) => setTimeout(r, 0));

describe("UciEngine", () => {
  it("reports lines in White's view and resolves on bestmove", async () => {
    const t = fakeTransport();
    const engine = new UciEngine(t);
    const done = engine.analyse(START, { depth: 10, multiPv: 2 });
    await tick();
    expect(t.sent).toContain("setoption name MultiPV value 2");
    expect(t.sent).toContain(`position fen ${START}`);
    t.emit("info depth 10 multipv 1 score cp 30 pv e2e4 e7e5");
    t.emit("info depth 10 multipv 2 score cp 20 pv d2d4 d7d5");
    t.emit("bestmove e2e4");
    const result = await done;
    expect(result?.done).toBe(true);
    expect(result?.depth).toBe(10);
    expect(result?.lines.map((l) => l.pv[0])).toEqual(["e2e4", "d2d4"]);
  });

  it("a new request stops the old search and never mixes their output", async () => {
    const t = fakeTransport();
    const engine = new UciEngine(t);
    const first = engine.analyse(START, { depth: 30 });
    await tick();
    t.emit("info depth 5 score cp 10 pv e2e4");
    const secondFen = "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1";
    const second = engine.analyse(secondFen, { depth: 8 });
    expect(await first).toBeNull();
    await tick();
    t.emit("info depth 8 score cp -25 pv e7e5");
    t.emit("bestmove e7e5");
    const result = await second;
    expect(result?.fen).toBe(secondFen);
    expect(result?.lines[0].pv).toEqual(["e7e5"]);
    // Black to move and Black's engine score -25 means White is better by 25.
    expect(result?.lines[0].cp).toBe(25);
  });

  it("handles disconnect before uciok without unhandled rejection and settles on destroy", async () => {
    let close: (reason: string) => void = () => {};
    const t: EngineTransport = {
      send() {},
      onLine() {},
      onClose(l) {
        close = l;
      },
      terminate() {},
    };
    const engine = new UciEngine(t);
    close("process exited early");
    await expect(engine.whenReady()).rejects.toThrow("process exited early");
    expect(engine.alive).toBe(false);

    const t2 = fakeTransport();
    const engine2 = new UciEngine(t2);
    const pending = engine2.analyse(START, { depth: 30 });
    await tick();
    engine2.destroy();
    expect(await pending).toBeNull();
    expect(engine2.alive).toBe(false);
  });
});

describe("Stockfish in Node", () => {
  it("finds a mate in one", async () => {
    // 1.e4 e5 2.Bc4 Nc6 3.Qh5 Nf6?? and White mates with Qxf7#.
    const fen = "r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4";
    const engine = createNodeEngine();
    const result = await engine.analyse(fen, { depth: 8 });
    engine.destroy();
    expect(result?.lines[0].pv[0]).toBe("h5f7");
    expect(result?.lines[0].mate).toBe(1);
    expect(result?.lines[0].whiteWin).toBe(100);
  });
});

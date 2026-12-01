import { createRequire } from "node:module";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { filterCommand, startBridge } from "../../../engine-bridge/engine-bridge.mjs";
import { connectRemoteEngine, RemoteEngineError } from "./remote";
import { EngineDisconnectedError } from "./uci-engine";

const require = createRequire(import.meta.url);
const stockfishPath: string = require("stockfish").findEngine("lite-single");
const TOKEN = "test-token-0123456789abcdef";
const quiet = () => {};

describe("filterCommand", () => {
  it("passes the commands analysis needs", () => {
    expect(filterCommand("uci")).toBe("uci");
    expect(filterCommand("isready")).toBe("isready");
    expect(filterCommand("setoption name MultiPV value 3")).toBe("setoption name MultiPV value 3");
    expect(filterCommand("setoption name Threads value 8")).toBe("setoption name Threads value 8");
    expect(filterCommand("position startpos moves e2e4 e7e5")).toBe("position startpos moves e2e4 e7e5");
    expect(filterCommand("position fen rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1")).toBe(
      "position fen rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1",
    );
    expect(filterCommand("go depth 30 movetime 60000")).toBe("go depth 30 movetime 60000");
    expect(filterCommand("stop")).toBe("stop");
  });

  it("refuses options that read or write files on the server", () => {
    expect(filterCommand("setoption name Debug Log File value /etc/cron.d/x")).toBeNull();
    expect(filterCommand("setoption name EvalFile value /etc/passwd")).toBeNull();
    expect(filterCommand("setoption name SyzygyPath value /")).toBeNull();
    expect(filterCommand("setoption name WeightsFile value ../../secret")).toBeNull();
  });

  it("refuses unknown commands, injection and out-of-range values", () => {
    expect(filterCommand("quit")).toBeNull();
    expect(filterCommand("d")).toBeNull();
    expect(filterCommand("position fen x; rm -rf / w - - 0 1")).toBeNull();
    expect(filterCommand("position startpos moves e2e4 $(reboot)")).toBeNull();
    expect(filterCommand("go depth 500")).toBeNull();
    expect(filterCommand("go movetime 999999999")).toBeNull();
    expect(filterCommand("setoption name Threads value 100000")).toBeNull();
    expect(filterCommand("uci\u0000")).toBeNull();
  });
});

describe("bridge end to end", () => {
  let bridge: { port: number; close: () => Promise<void> };

  beforeAll(async () => {
    bridge = await startBridge({
      port: 0,
      token: TOKEN,
      engine: [process.execPath, stockfishPath],
      maxClients: 1,
      log: quiet,
    });
  });
  afterAll(() => bridge.close());

  it("analyses through the bridge with the right token", async () => {
    const engine = await connectRemoteEngine({ name: "Test box", url: `ws://127.0.0.1:${bridge.port}`, token: TOKEN });
    expect(engine.name).toMatch(/Stockfish/);
    // 1.e4 e5 2.Bc4 Nc6 3.Qh5 Nf6?? and Qxf7 is mate.
    const result = await engine.analyse("r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4", { depth: 8 });
    expect(result?.lines[0].pv[0]).toBe("h5f7");
    expect(result?.lines[0].mate).toBe(1);

    // Only one client allowed: a second connection is turned away as busy.
    await expect(
      connectRemoteEngine({ name: "Test box", url: `ws://127.0.0.1:${bridge.port}`, token: TOKEN }, { timeoutMs: 4000 }),
    ).rejects.toThrow(/busy/);

    engine.destroy();
  });

  it("refuses a wrong token with a clear message", async () => {
    await new Promise((r) => setTimeout(r, 300)); // let the previous client's slot free up
    const attempt = connectRemoteEngine({ name: "Test box", url: `ws://127.0.0.1:${bridge.port}`, token: "wrong-token-but-long-enough" });
    await expect(attempt).rejects.toBeInstanceOf(RemoteEngineError);
    await expect(attempt).rejects.toThrow(/refused the access token/);
  });

  it("explains when nothing is listening", async () => {
    await expect(
      connectRemoteEngine({ name: "Nowhere", url: "ws://127.0.0.1:1", token: TOKEN }, { timeoutMs: 3000 }),
    ).rejects.toThrow(/Couldn't reach|didn't answer/);
  });
});

describe("engine that dies mid-search", () => {
  it("ends the search and makes later calls fail so the app can fall back", async () => {
    // A fake UCI engine that quits as soon as it is asked to search.
    const fake = [
      "process.stdin.on('data', d => { const s = String(d);",
      "if (s.includes('uci')) { console.log('id name Fakefish'); console.log('uciok'); }",
      "if (s.includes('isready')) console.log('readyok');",
      "if (s.includes('go')) process.exit(0); })",
    ].join(" ");
    const bridge = await startBridge({ port: 0, token: TOKEN, engine: [process.execPath, "-e", fake], log: quiet });
    try {
      const engine = await connectRemoteEngine({ name: "Flaky", url: `ws://127.0.0.1:${bridge.port}`, token: TOKEN });
      expect(engine.name).toBe("Fakefish");
      const first = await engine.analyse("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1", { depth: 5 });
      expect(first).toBeNull();
      expect(engine.alive).toBe(false);
      await expect(engine.analyse("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1", { depth: 5 })).rejects.toBeInstanceOf(
        EngineDisconnectedError,
      );
    } finally {
      await bridge.close();
    }
  });
});

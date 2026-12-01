import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { validateEngineSettings } from "@/lib/engine/config";
import { connectRemoteEngine } from "@/lib/engine/remote";
import { checkPath, engineCommand, ensureLocalBridge, findEngines, probeEngine, stopLocalBridge } from "./local-engines";

const STOCKFISH = path.join(process.cwd(), "node_modules", "stockfish", "bin", "stockfish-19-lite-single.js");
const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

describe("engine settings with local engines", () => {
  const local = { id: "loc-1234", name: "Stockfish", path: "C:\\Engines\\sf.exe", depth: 24 };
  it("accepts local engines and lets one be the engine in use", () => {
    const r = validateEngineSettings({ active: "loc-1234", servers: [], locals: [{ ...local, threads: "4", syzygy: '"D:\\Syzygy"' }] });
    expect(r.ok && r.value.locals[0]).toMatchObject({ threads: 4, syzygy: "D:\\Syzygy" });
    // Older settings without locals still read.
    expect(validateEngineSettings({ active: "browser", servers: [] })).toMatchObject({ ok: true, value: { locals: [] } });
  });
  it("refuses bad input", () => {
    expect(validateEngineSettings({ active: "nope", servers: [], locals: [local] }).ok).toBe(false);
    expect(validateEngineSettings({ active: "browser", servers: [], locals: [local, local] }).ok).toBe(false);
    expect(validateEngineSettings({ active: "browser", servers: [], locals: [{ ...local, path: "" }] }).ok).toBe(false);
    expect(validateEngineSettings({ active: "browser", servers: [], locals: [{ ...local, path: "C:\\a\nb.exe" }] }).ok).toBe(false);
  });
});

describe("local engines", () => {
  afterAll(() => stopLocalBridge("loc-test"));

  it("runs JavaScript builds under Node and checks paths", () => {
    expect(engineCommand(STOCKFISH)).toEqual([process.execPath, STOCKFISH]);
    expect(engineCommand("C:\\Engines\\sf.exe")).toEqual(["C:\\Engines\\sf.exe"]);
    expect(checkPath("stockfish.exe")).toMatch(/full path/);
    expect(checkPath(path.join(process.cwd(), "nope.exe"))).toMatch(/no file/);
    expect(checkPath(process.cwd())).toMatch(/folder/);
    expect(findEngines()[0]).toMatch(/stockfish-19-single\.js$/);
  });

  it("asks a program for its UCI name", async () => {
    const r = await probeEngine(STOCKFISH);
    expect(r.name).toMatch(/Stockfish/);
    expect(r.options).toContain("Threads");
    await expect(probeEngine(path.join(process.cwd(), "package.json"))).rejects.toThrow();
  });

  it("starts an engine behind a bridge on this computer and analyses with it", async () => {
    const e = { id: "loc-test", name: "Test", path: STOCKFISH, depth: 10 };
    const a = await ensureLocalBridge(e, "localhost:3000");
    expect(a.url).toMatch(/^ws:\/\/127\.0\.0\.1:\d+$/);
    // The same engine again reuses the running bridge.
    expect(await ensureLocalBridge(e, "localhost:3000")).toEqual(a);
    const engine = await connectRemoteEngine({ name: "Test", url: a.url, token: a.token });
    const r = await engine.analyse(START, { depth: 8, multiPv: 2 });
    expect(r?.lines.length).toBe(2);
    expect(r?.depth).toBeGreaterThanOrEqual(8);
    engine.destroy();
    // A wrong token is refused.
    await expect(connectRemoteEngine({ name: "Test", url: a.url, token: "x".repeat(32) }, { timeoutMs: 3000 })).rejects.toThrow(/refused/);
  });

  it("binds 127.0.0.1 and returns wss:// when behind an HTTPS reverse proxy", async () => {
    const e = { id: "loc-test", name: "Test", path: STOCKFISH, depth: 10 };
    const a = await ensureLocalBridge(e, "anon.tailb57eb6.ts.net", { secure: true });
    expect(a.url).toMatch(/^wss:\/\/anon\.tailb57eb6\.ts\.net:\d+$/);
    // Reusing the same bridge works across HTTPS and localhost without EADDRINUSE.
    expect(await ensureLocalBridge(e, "anon.tailb57eb6.ts.net", { secure: true })).toEqual(a);
    await stopLocalBridge("loc-test");
  });

  it("stops promptly even while a board is still connected", async () => {
    const e = { id: "loc-test", name: "Test", path: STOCKFISH, depth: 10 };
    const a = await ensureLocalBridge(e, "localhost:3000");
    const engine = await connectRemoteEngine({ name: "Test", url: a.url, token: a.token });
    const started = Date.now();
    await stopLocalBridge("loc-test");
    expect(Date.now() - started).toBeLessThan(2000);
    await new Promise((r) => setTimeout(r, 200));
    expect(engine.alive).toBe(false);
  });
});

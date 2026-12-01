import type { EngineServer } from "./config";
import type { Engine, EngineTransport } from "./types";
import { UciEngine } from "./uci-engine";

export class RemoteEngineError extends Error {}

/** Plain-language reasons for the bridge's close codes. */
function closeMessage(code: number, server: Pick<EngineServer, "name" | "url">): string {
  if (code === 4001) return `${server.name} refused the access token. Check it matches the one the bridge printed.`;
  if (code === 4003) return `${server.name} is busy: it already has as many connections as it allows.`;
  if (code === 1011) return `${server.name} accepted the connection, but its engine didn't start. Check the engine path on that machine.`;
  return `Couldn't reach ${server.url}. Check the address, that the bridge is running, and that this device is on the same network (for example Tailscale).`;
}

/**
 * Connects to a Bastion engine bridge (engine-bridge/engine-bridge.mjs) and
 * returns a ready engine. Works in the browser and in Node 22+, both of which
 * have a global WebSocket.
 */
export function connectRemoteEngine(
  server: Pick<EngineServer, "name" | "url" | "token" | "threads" | "hashMb">,
  { timeoutMs = 8000 }: { timeoutMs?: number } = {},
): Promise<Engine> {
  return new Promise((resolve, reject) => {
    let settled = false;
    let ws: WebSocket;
    const fail = (message: string) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        ws?.close();
      } catch {}
      reject(new RemoteEngineError(message));
    };
    const timer = setTimeout(
      () => fail(`${server.name} didn't answer within ${Math.round(timeoutMs / 1000)} seconds. Is the bridge running and reachable?`),
      timeoutMs,
    );

    try {
      ws = new WebSocket(server.url);
    } catch {
      fail(`"${server.url}" isn't a valid engine address.`);
      return;
    }

    let lineListener: (line: string) => void = () => {};
    let closeListener: (reason: string) => void = () => {};
    let authed = false;

    ws.onopen = () => ws.send(`auth ${server.token}`);
    ws.onerror = () => {
      // The close event that follows carries the reason.
    };
    ws.onclose = (e) => {
      if (!authed) return fail(closeMessage(e.code, server));
      closeListener(closeMessage(e.code, server));
    };
    ws.onmessage = (e) => {
      const text = typeof e.data === "string" ? e.data : "";
      if (!authed) {
        if (text !== "authok") return fail(`${server.name} answered, but it doesn't look like a Bastion engine bridge.`);
        authed = true;
        const transport: EngineTransport = {
          send: (cmd) => ws.readyState === WebSocket.OPEN && ws.send(cmd),
          onLine: (l) => (lineListener = l),
          onClose: (l) => (closeListener = l),
          terminate: () => ws.close(),
        };
        const setup: string[] = [];
        if (server.threads) setup.push(`setoption name Threads value ${server.threads}`);
        if (server.hashMb) setup.push(`setoption name Hash value ${server.hashMb}`);
        const engine = new UciEngine(transport, setup);
        engine
          .whenReady()
          .then(() => {
            if (settled) return engine.destroy();
            settled = true;
            clearTimeout(timer);
            resolve(engine);
          })
          .catch((err: Error) => fail(err.message));
        return;
      }
      for (const line of text.split("\n")) if (line) lineListener(line);
    };
  });
}

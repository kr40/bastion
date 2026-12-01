# Using your own engine server

The built-in engine (Stockfish 19 lite, running in your browser) is good to about depth 18. For deeper analysis you can run a full engine on any computer you own — a desktop, a home server, a cloud box — and have Bastion use it over your network. Tailscale works well for this.

## How it works

```
Bastion in your browser ──WebSocket──▶ engine bridge ──stdin/stdout──▶ Stockfish / Lc0 / any UCI engine
                          (Tailscale)   (on your server)
```

The **engine bridge** (`engine-bridge/engine-bridge.mjs`) is one file with no dependencies. It starts your engine and passes analysis commands to it. Your browser connects to it directly, so the device you use Bastion on must be able to reach the server.

If the server can't be reached, Bastion uses the built-in engine instead and tells you so. Results are saved, so a position analysed deeply on your server stays available even when the server is off.

## Setup

1. **On the server**, install Node 18 or newer and a UCI engine. For Stockfish, download the build for your CPU from stockfishchess.org.
2. Copy `engine-bridge/engine-bridge.mjs` onto the server.
3. Find the server's Tailscale address: `tailscale ip -4` (it starts with `100.`).
4. Start the bridge with a long secret token:

   Linux / macOS:
   ```bash
   ENGINE_BRIDGE_TOKEN=pick-a-long-random-secret node engine-bridge.mjs --host 100.101.102.103 --port 8765 -- /usr/local/bin/stockfish
   ```

   Windows PowerShell:
   ```powershell
   $env:ENGINE_BRIDGE_TOKEN="pick-a-long-random-secret"; node engine-bridge.mjs --host 100.101.102.103 --port 8765 -- C:\engines\stockfish.exe
   ```

   Everything after `--` is the engine command. If you don't set a token, the bridge makes one and prints it.
5. **In Bastion**, open Settings → Engine → Add an engine server. Enter the name, `ws://100.101.102.103:8765`, and the token. "Make a new token" generates one for you, and the form shows the exact command to run with your address and token filled in.
6. Press **Test connection**, then **Save and use this engine**.

To keep it running after you log out, run the same command as a service (systemd on Linux, Task Scheduler or NSSM on Windows).

## Options

| Flag | Default | Meaning |
|---|---|---|
| `--host` | `127.0.0.1` | Address to listen on. Use your Tailscale IP so only your tailnet can connect. |
| `--port` | `8765` | Port. |
| `--max-clients` | `2` | Simultaneous connections. Each gets its own engine process. |
| `--max-threads` | `64` | Highest `Threads` a client may request. |
| `--max-hash` | `4096` | Highest `Hash` (MB) a client may request. |
| `--allow-origin` | any | Only accept browsers from this origin, e.g. `http://localhost:3000`. Repeatable. |

In Bastion you choose the depth (how strong) and, optionally, Threads and Hash for each server.

## Security

- Every connection must send the token first; wrong tokens are refused and logged.
- The bridge only forwards the UCI commands analysis needs (`position`, `go` with limits, `stop`, and a short list of options such as MultiPV, Threads and Hash). Options that touch files on the server — log files, network weights paths, tablebase paths — are refused, so a client can never make the engine read or write files.
- Listen on your Tailscale address, not `0.0.0.0`, unless you understand who can reach that port.
- Bastion itself has no login yet. `next dev` is reachable from other devices on your network, and the engine token is visible to anyone who can open Bastion. Keep Bastion to your own devices.

## Secure connections (wss://)

Browsers block `ws://` from pages served over `https://`. Running Bastion locally over `http://` is fine. If you later serve Bastion over HTTPS, put the bridge behind TLS too — for example with Tailscale Serve proxying HTTPS to `http://127.0.0.1:8765` on the server (the exact flags vary by Tailscale version; see `tailscale serve --help`) — and use the `wss://` address it gives you.

## Other engines

Any UCI engine works. Lc0 needs its weights file configured on the server side (in its command line or config), because the bridge doesn't let clients set file paths.

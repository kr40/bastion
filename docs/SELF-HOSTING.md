# Self-Hosting Bastion 24/7 on Linux + Tailscale

Running Bastion on an always-on Linux box (a spare laptop, mini-PC, Raspberry Pi 5, or home server) behind **Tailscale Serve** gives you:

- **24/7 phone, tablet, and desktop access** over automatic private HTTPS (`https://<your-server>.<your-tailnet>.ts.net`) — never exposed to the public internet or open Wi-Fi.
- **Native-feeling installable app (PWA)** on Android ("Install app") and Windows/macOS Edge or Chrome ("Install Bastion").
- **One single `data/` folder** shared across all your devices with zero database syncing.
- **Optional burst compute:** run Stockfish on your server 24/7, and optionally offload heavy Stockfish, 6-piece Syzygy tablebases, or GPU Maia-3 (`maia3-79m`) to your main desktop PC over Tailscale whenever it's awake — with automatic fallback when it's asleep.

---

## 1. Prerequisites (Ubuntu / Debian)

Install Node.js 22+, Rust, build tools, and optionally native Stockfish:

```bash
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt-get install -y nodejs build-essential pkg-config libssl-dev stockfish
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y
source "$HOME/.cargo/env"
```

Verify everything is ready:

```bash
node -v && cargo --version && which stockfish && tailscale status
```

---

## 2. Clone, Build & Optional Data Migration

```bash
git clone https://github.com/kr40/bastion.git /opt/bastion
cd /opt/bastion
npm ci
npm run build
```

If you already used Bastion on another computer, stop Bastion there first (so SQLite flushes its `-wal` file) and copy your `data/` directory over:

```bash
rsync -avz --progress ./data/ <user>@<your-server>:/opt/bastion/data/
```

---

## 3. Run 24/7 with `systemd` + Private HTTPS via Tailscale Serve

Copy the provided unit file (`deploy/bastion.service`), adjust `User=` and `WorkingDirectory=` to match your machine, and enable it:

```bash
sudo cp /opt/bastion/deploy/bastion.service /etc/systemd/system/bastion.service
sudo nano /etc/systemd/system/bastion.service
sudo systemctl daemon-reload
sudo systemctl enable --now bastion
sudo systemctl status bastion
```

Expose both Bastion (`3000`) and the local Stockfish WebSocket bridge (`8765`, pinned by `BASTION_BRIDGE_PORT=8765`) **privately to your Tailscale tailnet** over automatic HTTPS/WSS:

```bash
sudo tailscale serve --bg 3000
sudo tailscale serve --bg --https=8765 http://127.0.0.1:8765
tailscale serve status
```

> **Security note:** `bastion.service` binds strictly to `127.0.0.1:3000` (`npm run start:local`), so nothing on your local LAN can reach it — only devices signed into your Tailscale tailnet can connect.

---

## 4. Configure Linux Paths in Settings (Once)

Open `https://<your-server>.<your-tailnet>.ts.net/settings`:

- **Local Engine:** `/usr/games/stockfish` (auto-detected by **Settings → Engine → Find engines**).
- **Tablebases:** `data/syzygy` is detected automatically, or set a custom folder / optional remote tablebase server in **Settings → Tablebases**.
- **Opening Books (optional):** place `.bin` Polyglot books in a folder on your server and link them in **Settings → Opening books**.
- **Course Videos (optional):** copy any video courses you own to your server and point to the folder right inside **Settings → My courses**.
- **Maia-3 (optional):** point **Local Python** to your Linux virtualenv (e.g. `/opt/maia3/.venv/bin/python`) for CPU fallback, and/or point **Remote Maia server** to your GPU desktop over Tailscale.

---

## 5. Install as an App on Android & Desktop

- **Android (Chrome):** Open `https://<your-server>.<your-tailnet>.ts.net` → menu (`⋮`) → **Install app**.
- **Windows / macOS (Edge or Chrome):** Open `https://<your-server>.<your-tailnet>.ts.net` → click **Install Bastion** in the address bar → pin to taskbar/dock.

---

## 6. Optional: Offload Heavy Stockfish & GPU Maia-3 to Your Main Desktop

### A. Stockfish + Syzygy on your desktop (`wss://` over Tailscale)
On your desktop PC:
```bash
ENGINE_BRIDGE_TOKEN=<token-from-settings> node engine-bridge/engine-bridge.mjs \
  --host 127.0.0.1 --port 8765 \
  --syzygy /path/to/syzygy \
  -- /path/to/stockfish
tailscale serve --bg --https=8765 http://127.0.0.1:8765
```
Then add `wss://<your-desktop>.<your-tailnet>.ts.net:8765` in **Settings → Engine → Add an engine server**.

### B. GPU Maia-3 (`maia3-79m`) on your desktop
On your GPU PC:
```bash
MAIA_SERVER_TOKEN=<secret-token> python scripts/maia-server.py \
  --http --host 0.0.0.0 --port 8766 --model maia3-79m
```
Then enter `http://<desktop-tailscale-ip>:8766` and the token under **Settings → Maia → Remote Maia server**. Bastion automatically falls back to your server's local CPU Maia whenever your desktop is asleep.

---

## 7. Optional: Automated Updates from GitHub

Keep your server automatically in sync with `main` without exposing any public webhooks:

```bash
chmod +x /opt/bastion/deploy/auto-update.sh
sudo cp /opt/bastion/deploy/bastion-update.service /etc/systemd/system/bastion-update.service
sudo cp /opt/bastion/deploy/bastion-update.timer /etc/systemd/system/bastion-update.timer
sudo nano /etc/systemd/system/bastion-update.service   # adjust User= and WorkingDirectory=
sudo systemctl daemon-reload
sudo systemctl enable --now bastion-update.timer
```

If your user doesn't have passwordless `sudo`, allow restarting only `bastion.service`:

```bash
echo '<user> ALL=(root) NOPASSWD: /bin/systemctl restart bastion' | sudo tee /etc/sudoers.d/bastion-update
sudo chmod 440 /etc/sudoers.d/bastion-update
```

Every 2 minutes, `bastion-update.timer` checks `origin/main` (exiting immediately when unchanged). When new commits land, it pulls fast-forward, runs `npm ci` / `npm run engine:build` only if dependencies or Rust code changed, runs `npm run build`, and restarts `bastion.service` only if the build succeeds. Trigger an update immediately anytime with:

```bash
sudo systemctl start bastion-update.service
journalctl -u bastion-update.service -n 50 --no-pager
```

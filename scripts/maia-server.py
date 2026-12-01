"""Bastion's bridge to Maia-3 (PLAN-3 phase 29): a human-like move predictor.

Runs in the Maia-3 Python environment (see the README), keeps one model loaded
and answers either:

1. Local stdio mode (default) — one JSON request per line on stdin, one JSON line on stdout:
     {"id": 1, "fen": "<start FEN>", "moves": ["e2e4", ...], "elo": 700, "oppElo": 700, "top": 8}
     -> {"id": 1, "moves": [{"uci": "e7e5", "p": 0.41, "wdl": [w, d, l]}, ...], "pick": "e7e5"}

2. Remote HTTP mode (--http) — share your GPU PC's Maia-3 with another machine over Tailscale:
     MAIA_SERVER_TOKEN=<secret> python scripts/maia-server.py --http --host 100.x.y.z --port 8766 --model maia3-79m
   Endpoints:
     GET  /health  -> {"ok": true, "model": "...", "device": "..."}
     POST /predict -> {"moves": [...], "pick": "...", "model": "...", "device": "..."}

"moves" is the game so far from "fen", so Maia sees the recent history it was
trained with. "pick" is sampled from Maia's probabilities, the way a person at
that rating might choose. Probabilities are shares of what players at that
rating play here, not engine evaluations.
"""
import argparse
import hmac
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
import sys
import threading

import chess
import torch

from maia3.dataset import tokenize_board
from maia3.uci import Maia3UCIEngine, parse_args


def predict_once(engine: Maia3UCIEngine, req: dict) -> dict:
    board = chess.Board(req.get("fen") or chess.STARTING_FEN)
    engine.board = board
    engine._reset_history()
    for uci in req.get("moves", [])[:1000]:
        move = chess.Move.from_uci(uci)
        if move not in engine.board.legal_moves:
            raise ValueError(f"illegal move {uci}")
        engine.board.push(move)
        engine.history.append(tokenize_board(engine.board))
    engine.self_elo = int(req.get("elo", 1500))
    engine.oppo_elo = int(req.get("oppElo", req.get("elo", 1500)))
    engine.multipv = max(1, min(20, int(req.get("top", 8))))
    pick, top = engine.score_moves()
    return {
        "moves": [{"uci": t["move"].uci(), "p": round(float(t["policy"]), 4), "wdl": list(t["wdl"])} for t in top],
        "pick": pick.uci() if pick else None,
    }


def serve_http(engine: Maia3UCIEngine, model: str, device: str, host: str, port: int, token: str) -> None:
    lock = threading.Lock()

    class Handler(BaseHTTPRequestHandler):
        def log_message(self, fmt: str, *args) -> None:
            return

        def _send(self, status: int, body: dict) -> None:
            raw = json.dumps(body).encode("utf-8")
            self.send_response(status)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(raw)))
            self.end_headers()
            self.wfile.write(raw)

        def _authorized(self) -> bool:
            if not token:
                return True
            hdr = self.headers.get("Authorization", "")
            prefix = "Bearer "
            if not hdr.startswith(prefix):
                return False
            return hmac.compare_digest(hdr[len(prefix):], token)

        def do_GET(self) -> None:
            if self.path != "/health":
                self._send(404, {"error": "Not found"})
                return
            if not self._authorized():
                self._send(401, {"error": "Unauthorized"})
                return
            self._send(200, {"ok": True, "model": model, "device": device})

        def do_POST(self) -> None:
            if self.path != "/predict":
                self._send(404, {"error": "Not found"})
                return
            if not self._authorized():
                self._send(401, {"error": "Unauthorized"})
                return
            try:
                length = int(self.headers.get("Content-Length", "0"))
            except ValueError:
                self._send(400, {"error": "Bad Content-Length"})
                return
            if length <= 0 or length > 256 * 1024:
                self._send(400, {"error": "Bad request size"})
                return
            try:
                req = json.loads(self.rfile.read(length).decode("utf-8"))
                if not isinstance(req, dict):
                    raise ValueError("Expected JSON object")
                with lock:
                    out = predict_once(engine, req)
                out["model"] = model
                out["device"] = device
                self._send(200, out)
            except Exception as e:
                self._send(400, {"error": str(e)})

    server = ThreadingHTTPServer((host, port), Handler)
    print(f"[maia] {model} on {device}, listening on http://{host}:{port}", flush=True)
    if not token:
        print("[maia] warning: MAIA_SERVER_TOKEN is empty (no auth required).", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--model", default="maia3-23m")
    ap.add_argument("--device", default="cuda" if torch.cuda.is_available() else "cpu")
    ap.add_argument("--http", action="store_true", help="Serve /health and /predict over HTTP instead of stdio")
    ap.add_argument("--host", default="127.0.0.1")
    ap.add_argument("--port", type=int, default=8766)
    ap.add_argument("--token", default=os.environ.get("MAIA_SERVER_TOKEN", ""))
    a = ap.parse_args()
    argv = ["--model", a.model, "--device", a.device, "--use-uci-history", "--multipv", "20", "--temperature", "1.0"]
    if a.device == "cpu":
        argv.append("--no-use-amp")
    engine = Maia3UCIEngine(parse_args(argv))
    engine.ensure_model_loaded()

    if a.http:
        serve_http(engine, a.model, a.device, a.host, a.port, a.token)
        return

    print(json.dumps({"ready": True, "model": a.model, "device": a.device}), flush=True)

    for raw in sys.stdin:
        line = raw.strip()
        if not line:
            continue
        req = None
        try:
            req = json.loads(line)
            out = predict_once(engine, req)
            out["id"] = req.get("id")
        except Exception as e:  # one bad request mustn't stop the bridge
            out = {"id": req.get("id") if isinstance(req, dict) else None, "error": str(e)}
        print(json.dumps(out), flush=True)


if __name__ == "__main__":
    main()

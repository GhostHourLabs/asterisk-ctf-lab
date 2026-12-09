#!/usr/bin/env python3
"""
Local stand-in for the Supabase collector, for testing without an account.

Speaks the two PostgREST calls the lab uses:
  POST /rest/v1/phonehome   body: [{"kid":..., "envelope":{...}}, ...]
  GET  /rest/v1/phonehome?select=...   -> stored rows (newest first)
Rows are kept in memory and appended to --store (JSONL). CORS is open so the
Pages dashboard can be tested against it from a local browser.

  python3 -I mock_collector.py --port 8787 --store /tmp/phonehome.jsonl
"""
import argparse
import datetime
import json
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

ROWS = []


class H(BaseHTTPRequestHandler):
    store = None

    def _cors(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Headers", "apikey, authorization, content-type, prefer, range")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")

    def do_OPTIONS(self):
        self.send_response(204)
        self._cors()
        self.end_headers()

    def do_POST(self):
        if not self.path.startswith("/rest/v1/phonehome") or not self.headers.get("apikey"):
            self.send_response(401 if not self.headers.get("apikey") else 404)
            self.end_headers()
            return
        body = json.loads(self.rfile.read(int(self.headers.get("Content-Length", 0))))
        rows = body if isinstance(body, list) else [body]
        for r in rows:
            env = r.get("envelope") or {}
            if len(r.get("kid", "")) != 16 or not all(k in env for k in ("ct", "ek", "iv")):
                self.send_response(400)
                self.end_headers()
                return
        now = datetime.datetime.utcnow().isoformat() + "Z"
        for r in rows:
            row = {"id": len(ROWS) + 1, "received_at": now, "kid": r["kid"], "envelope": r["envelope"]}
            ROWS.append(row)
            if self.store:
                with open(self.store, "a") as f:
                    f.write(json.dumps(row) + "\n")
        self.send_response(201)
        self._cors()
        self.end_headers()

    def do_GET(self):
        if not self.path.startswith("/rest/v1/phonehome"):
            self.send_response(404)
            self.end_headers()
            return
        data = json.dumps(list(reversed(ROWS))).encode()
        self.send_response(200)
        self._cors()
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def log_message(self, fmt, *a):
        print("[mock-collector] " + fmt % a, flush=True)


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--host", default="0.0.0.0")
    ap.add_argument("--port", type=int, default=8787)
    ap.add_argument("--store")
    a = ap.parse_args()
    H.store = a.store
    if a.store:  # survive restarts (the e2e test stops/starts the collector)
        try:
            with open(a.store) as f:
                ROWS.extend(json.loads(l) for l in f if l.strip())
        except FileNotFoundError:
            pass
    ThreadingHTTPServer((a.host, a.port), H).serve_forever()

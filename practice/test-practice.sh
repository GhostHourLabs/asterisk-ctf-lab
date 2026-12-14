#!/usr/bin/env bash
# One-command end-to-end test of the browser practice range.
# Serves practice/ on a local port, drives both tracks in headless Chromium,
# asserts every flag solves with zero JS errors, then tears the server down.
#
#   cd practice && ./test-practice.sh
#
# Requires: node, and Playwright chromium (npx playwright install chromium,
# or any pre-installed chromium — the test launches with --no-sandbox).
set -euo pipefail
cd "$(dirname "$0")"

PORT="${PORT:-8099}"
command -v node >/dev/null || { echo "node is required"; exit 2; }

echo "[*] serving practice/ on http://127.0.0.1:${PORT}"
python3 -m http.server "${PORT}" >/dev/null 2>&1 &
SRV=$!
trap 'kill ${SRV} 2>/dev/null || true' EXIT
sleep 1

BASE="http://127.0.0.1:${PORT}" node test-practice.js

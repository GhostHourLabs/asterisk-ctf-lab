#!/usr/bin/env bash
# One-command end-to-end test of the browser practice range.
# Serves the site on a local port, checks the prompt is usable (screen sizes,
# slow data, keyboard), drives both tracks in headless Chromium,
# asserts every flag solves with zero JS errors, then tears the server down.
#
#   cd practice && ./test-practice.sh
#
# Requires: node, and Playwright chromium (npx playwright install chromium,
# or any pre-installed chromium — the test launches with --no-sandbox).
set -euo pipefail
cd "$(dirname "$0")/.."   # repo root, same layout as GitHub Pages

PORT="${PORT:-8099}"
command -v node >/dev/null || { echo "node is required"; exit 2; }

echo "[*] serving the site on http://127.0.0.1:${PORT}"
python3 -m http.server "${PORT}" >/dev/null 2>&1 &
SRV=$!
trap 'kill ${SRV} 2>/dev/null || true' EXIT
sleep 1

export BASE="http://127.0.0.1:${PORT}/practice" LANDING="http://127.0.0.1:${PORT}/"
node practice/test-console.js
node practice/test-practice.js

#!/usr/bin/env bash
# =============================================================================
# 08-practice-site.sh — BROWSER PRACTICE RANGE smoke test.
# "Do the browser 'consoles' actually work — no dead windows, no JS errors, and
#  do the simulated tools produce their flag-bearing output?"
#
# This is the one end-to-end layer that runs with NO QEMU/KVM, so it is part of
# the default (static) run and of CI. It needs node + playwright (chromium);
# if those are missing it SKIPS cleanly.
#
# Static part: internal links/assets referenced by practice/index.html resolve.
# Headless part: practice-smoke.js serves the range over HTTP and drives it.
# =============================================================================
MODULE_NAME="08-practice-site"
. "$(dirname "${BASH_SOURCE[0]}")/lib-test.sh"

PRACTICE="$REPO_ROOT/practice"
[ -d "$PRACTICE" ] || { skip "practice range" "no practice/ dir"; module_summary; exit 0; }

section "range files + valid model"
chk "index.html present"            test -f "$PRACTICE/index.html"
chk "lab-data.json present"         test -f "$PRACTICE/lab-data.json"
chk "scoreboard present"            test -f "$PRACTICE/scoreboard/index.html"
chk "lab-data.json is valid JSON"   python3 -c "import json;json.load(open('$PRACTICE/lab-data.json'))"

section "every dock window referenced actually exists (no dead consoles)"
# Each dock button names a window via data-win / openWin('x'); assert win-x exists.
missing=""
while read -r id; do
  [ -z "$id" ] && continue
  grep -q "id=\"win-$id\"" "$PRACTICE/index.html" || missing+="$id "
done < <(grep -oE "data-win=\"[a-z0-9]+\"" "$PRACTICE/index.html" | sed -E 's/data-win="([a-z0-9]+)"/\1/' | sort -u)
if [ -z "$missing" ]; then ok "all dock windows have a matching win-<id> element"
else no "dock buttons with no window" "$missing"; fi

section "headless smoke (no JS errors, windows open, tools respond)"
if ! have node; then
  skip "headless smoke" "node not installed — run 'node tests/e2e/practice-smoke.js practice' where available"
  module_summary; exit 0
fi
OUT="$(node "$E2E_DIR/practice-smoke.js" "$PRACTICE" 2>/tmp/e2e-practice.err)"; rc=$?
echo "$OUT" | sed 's/^/    /'
case "$rc" in
  0) ok "practice range: no JS errors, all windows open, tools respond" ;;
  2) skip "headless smoke" "playwright/chromium not available in this environment" ;;
  *) no "practice range smoke failed" "see JSON above + /tmp/e2e-practice.err" ;;
esac

module_summary

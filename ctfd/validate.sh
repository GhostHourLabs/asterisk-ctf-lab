#!/usr/bin/env bash
# Static validation of the CTFd platform dir — no Docker, no network, no root.
# Checks: bash syntax, python syntax, YAML parses (compose + challenges), and
# that challenges.yaml is internally consistent (one flag + hints per stage,
# registration disabled). Safe to run anywhere python3 + pyyaml exist.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
fail=0
log() { printf '[ctfd-validate] %s\n' "$*"; }
bad() { printf '[ctfd-validate] FAIL: %s\n' "$*"; fail=1; }

log "bash -n"
while IFS= read -r f; do
  bash -n "$f" && echo "  ok   ${f#"$HERE"/}" || bad "${f#"$HERE"/} (bash)"
done < <(find "$HERE" -name '*.sh')

log "python -m py_compile"
while IFS= read -r f; do
  python3 -m py_compile "$f" 2>/dev/null && echo "  ok   ${f#"$HERE"/}" || bad "${f#"$HERE"/} (python)"
done < <(find "$HERE" -name '*.py')

log "flag derivation tests"
python3 "$HERE/setup/test_gen_flags.py" >/dev/null 2>&1 && echo "  ok   setup/test_gen_flags.py" \
  || bad "setup/test_gen_flags.py (run it for details)"

log "YAML + challenges.yaml consistency"
python3 -I "$HERE/validate_ctfd.py" "$HERE" || bad "challenges/compose validation"

[ "$fail" -eq 0 ] && { log "ALL CTFD STATIC CHECKS PASSED"; exit 0; } || { log "VALIDATION FAILED"; exit 1; }

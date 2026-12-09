#!/usr/bin/env bash
# Static validation of the whole lab tree — needs NO VM, NO root, NO qemu.
# Checks: shell syntax (bash -n), python syntax, cloud-init YAML parses and
# embedded scripts are sane, and (if available) shellcheck + cloud-init schema.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$HERE/.." && pwd)"
fail=0

log()  { printf '[validate] %s\n' "$*"; }
bad()  { printf '[validate] FAIL: %s\n' "$*"; fail=1; }

log "bash -n on all *.sh"
while IFS= read -r f; do
  bash -n "$f" 2>/dev/null && echo "  ok   ${f#"$ROOT"/}" || bad "${f#"$ROOT"/} (bash syntax)"
done < <(find "$ROOT" -name '*.sh' -not -path '*/images/*')

if command -v shellcheck >/dev/null 2>&1; then
  log "shellcheck (advisory)"
  find "$ROOT" -name '*.sh' -not -path '*/images/*' -exec shellcheck -S warning {} + || true
else
  log "shellcheck not installed — skipping (advisory only)"
fi

log "python + cloud-init YAML + embedded script checks"
python3 -I "$HERE/validate_ci.py" "$ROOT" || bad "cloud-init/python validation"

if command -v cloud-init >/dev/null 2>&1; then
  log "cloud-init schema"
  while IFS= read -r y; do
    cloud-init schema -c "$y" >/dev/null 2>&1 && echo "  ok   ${y#"$ROOT"/}" || bad "${y#"$ROOT"/} (cloud-init schema)"
  done < <(find "$ROOT" -name 'cloud-init-user-data.yaml')
else
  log "cloud-init not installed — skipping schema check (YAML still parsed above)"
fi

[ "$fail" -eq 0 ] && { log "ALL STATIC CHECKS PASSED"; exit 0; } || { log "VALIDATION FAILED"; exit 1; }

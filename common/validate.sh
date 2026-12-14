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

# Profile-aware VM-set check. The globs above already validate every
# cloud-init present; this asserts the active profile's VMs are actually here,
# so `LAB_PROFILE=fullchain ./lab.sh validate` flags a half-applied checkout.
LAB_PROFILE="${LAB_PROFILE:-voice-foothold}"
case "$LAB_PROFILE" in
  fullchain) profile_vms="target dumper attacker office01 voiceops01" ;;
  *)         profile_vms="target dumper attacker" ;;
esac
log "profile '$LAB_PROFILE' expects VMs: $profile_vms"
for vm in $profile_vms; do
  if [ -f "$ROOT/$vm/cloud-init-user-data.yaml" ]; then
    echo "  ok   $vm/cloud-init-user-data.yaml present"
  elif [ "$LAB_PROFILE" = fullchain ] && { [ "$vm" = office01 ] || [ "$vm" = voiceops01 ]; }; then
    log "  WARN $vm absent — fullchain profile selected but its pivot VMs are not in this checkout"
  else
    bad "$vm/cloud-init-user-data.yaml missing for profile '$LAB_PROFILE'"
  fi
done

if command -v cloud-init >/dev/null 2>&1; then
  log "cloud-init schema"
  while IFS= read -r y; do
    cloud-init schema -c "$y" >/dev/null 2>&1 && echo "  ok   ${y#"$ROOT"/}" || bad "${y#"$ROOT"/} (cloud-init schema)"
  done < <(find "$ROOT" -name 'cloud-init-user-data.yaml')
else
  log "cloud-init not installed — skipping schema check (YAML still parsed above)"
fi

[ "$fail" -eq 0 ] && { log "ALL STATIC CHECKS PASSED"; exit 0; } || { log "VALIDATION FAILED"; exit 1; }

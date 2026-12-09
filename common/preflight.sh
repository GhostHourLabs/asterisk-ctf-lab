#!/usr/bin/env bash
# Install + check the QEMU-host dependencies the lab needs. Debian/Ubuntu (apt).
# Safe to re-run. Other distros: install the equivalents listed under NEED.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
. "$HERE/lib.sh"

# Host packages: qemu + image tools + seed-ISO maker + monitor socket client.
NEED_PKGS=(qemu-system-x86 qemu-utils cloud-image-utils socat curl)
# Commands that must be present.
NEED_CMDS=(qemu-system-x86_64 qemu-img socat curl)
# Seed-ISO builder: make_seed() accepts ANY ONE of these, so we must not hard-
# require cloud-localds specifically (xorriso alone is enough).
SEED_CMDS=(cloud-localds genisoimage xorriso)

SUDO=""; [ "$(id -u)" -eq 0 ] || SUDO="sudo"

have_seed() { local c; for c in "${SEED_CMDS[@]}"; do command -v "$c" >/dev/null 2>&1 && return 0; done; return 1; }

# Only touch apt (and sudo) when something is actually missing, so `lab.sh all`
# is idempotent and runs non-interactively on a host that already has the tools.
missing_cmds=()
for c in "${NEED_CMDS[@]}"; do
  command -v "$c" >/dev/null 2>&1 || missing_cmds+=("$c")
done
have_seed || missing_cmds+=("a seed-ISO builder (${SEED_CMDS[*]})")

if [ "${#missing_cmds[@]}" -eq 0 ]; then
  log "all host tools already present; skipping package install."
elif command -v apt-get >/dev/null 2>&1; then
  log "installing host dependencies via apt (missing: ${missing_cmds[*]}): ${NEED_PKGS[*]}"
  $SUDO apt-get update -y
  $SUDO apt-get install -y "${NEED_PKGS[@]}"
else
  warn "no apt-get here. Install equivalents of: ${NEED_PKGS[*]}"
fi

missing=0
for c in "${NEED_CMDS[@]}"; do
  if command -v "$c" >/dev/null 2>&1; then
    printf '  ok   %s\n' "$c"
  else
    printf '  MISS %s\n' "$c"; missing=1
  fi
done
if have_seed; then
  printf '  ok   seed-ISO builder (%s)\n' "$(for c in "${SEED_CMDS[@]}"; do command -v "$c" >/dev/null 2>&1 && { echo "$c"; break; }; done)"
else
  printf '  MISS seed-ISO builder (need one of: %s)\n' "${SEED_CMDS[*]}"; missing=1
fi

if [ -w /dev/kvm ]; then
  log "KVM acceleration available (/dev/kvm writable)."
else
  warn "No usable /dev/kvm — VMs will run under slow TCG emulation."
  warn "On a Linux host: ensure virtualization is on and you're in the 'kvm' group."
fi

[ "$missing" -eq 0 ] || die "some host tools are still missing (see MISS above)."
log "host preflight OK."

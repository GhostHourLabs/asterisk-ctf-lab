#!/usr/bin/env bash
# Install + check the QEMU-host dependencies the lab needs. Debian/Ubuntu (apt).
# Safe to re-run. Other distros: install the equivalents listed under NEED.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
. "$HERE/lib.sh"

# Host packages: qemu + image tools + seed-ISO maker + monitor socket client.
NEED_PKGS=(qemu-system-x86 qemu-utils cloud-image-utils socat curl)
# Commands those packages should provide:
NEED_CMDS=(qemu-system-x86_64 qemu-img cloud-localds socat curl)

SUDO=""; [ "$(id -u)" -eq 0 ] || SUDO="sudo"

if command -v apt-get >/dev/null 2>&1; then
  log "installing host dependencies via apt: ${NEED_PKGS[*]}"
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

if [ -w /dev/kvm ]; then
  log "KVM acceleration available (/dev/kvm writable)."
else
  warn "No usable /dev/kvm — VMs will run under slow TCG emulation."
  warn "On a Linux host: ensure virtualization is on and you're in the 'kvm' group."
fi

[ "$missing" -eq 0 ] || die "some host tools are still missing (see MISS above)."
log "host preflight OK."

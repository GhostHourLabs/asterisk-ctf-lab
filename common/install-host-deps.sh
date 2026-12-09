#!/usr/bin/env bash
# =============================================================================
# install-host-deps.sh -- install everything the QEMU host needs to build/run
# the Asterisk CTF lab. Serves all three VMs (target, dumper, attacker).
#
# Debian/Ubuntu (apt) and Fedora/RHEL (dnf) are handled; otherwise it prints the
# package list to install by hand. Safe to re-run.
# =============================================================================
set -euo pipefail

# Tools needed: QEMU (system + img), a cloud-init seed builder, curl for the
# base image, and KVM for acceleration (optional but strongly recommended).
APT_PKGS="qemu-system-x86 qemu-utils cloud-image-utils genisoimage curl"
DNF_PKGS="qemu-system-x86 qemu-img cloud-utils genisoimage curl"

if command -v apt-get >/dev/null 2>&1; then
  echo "[host-deps] apt: installing $APT_PKGS"
  sudo apt-get update
  sudo apt-get install -y $APT_PKGS
elif command -v dnf >/dev/null 2>&1; then
  echo "[host-deps] dnf: installing $DNF_PKGS"
  sudo dnf install -y $DNF_PKGS
else
  echo "[host-deps] Unsupported package manager. Install manually:"
  echo "  qemu-system-x86_64, qemu-img, curl, and one of"
  echo "  cloud-localds (cloud-image-utils) / genisoimage / xorriso"
  exit 1
fi

echo
if [ -e /dev/kvm ]; then
  echo "[host-deps] /dev/kvm present -> hardware acceleration available."
  if [ ! -w /dev/kvm ]; then
    echo "[host-deps] NOTE: /dev/kvm not writable by you. Add yourself to the"
    echo "            'kvm' group:  sudo usermod -aG kvm \"$USER\"  (re-login)."
  fi
else
  echo "[host-deps] /dev/kvm NOT present -> VMs will run under slow TCG emulation."
  echo "            Enable VT-x/AMD-V in BIOS, or expect slower boots."
fi
echo "[host-deps] done. Next: common/download-base-image.sh"

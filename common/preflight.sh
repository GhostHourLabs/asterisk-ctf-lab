#!/usr/bin/env bash
# =============================================================================
# preflight.sh — validate the QEMU host and install the lab's host deps.
#
# Runs as the FIRST step of `lab.sh all` (via `lab.sh deps`), so everything is
# checked BEFORE a single VM boots:
#   1. resources — RAM, free disk, CPU, KVM acceleration
#   2. packages  — qemu + image tools + seed-ISO maker + socat + curl
#
# Debian/Ubuntu (apt) auto-install missing packages. Other distros: install the
# equivalents printed under "missing". Safe to re-run; only touches apt/sudo
# when something is actually missing.
#
# Profile-aware sizing (so the fullchain track is checked correctly):
#   LAB_PROFILE=voice-foothold  (default) -> 3 VMs
#   LAB_PROFILE=fullchain                  -> 5 VMs
#
# Env overrides:
#   LAB_ASSUME_YES=1          install without the confirmation prompt
#   LAB_SKIP_RESOURCE_CHECK=1 skip the RAM/disk/CPU checks (keep package + KVM)
#   VM_RAM_MB, PROVISION_RAM_MB, VM_DISK_SIZE, LAB_ROOT  (see common/lib.sh)
# =============================================================================
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
. "$HERE/lib.sh"

SUDO=""; [ "$(id -u)" -eq 0 ] || SUDO="sudo"

# --------------------------------------------------------------------------
# 1. Resource checks — sized from the lab's own config, profile-aware.
# --------------------------------------------------------------------------
# Provisioning boots ONE VM at a time (lab.sh waits for each to self-power-off
# before the next), so the provision-time RAM peak is a single VM at
# PROVISION_RAM_MB. Lab mode runs every VM at once, each at VM_RAM_MB.
PROFILE="${LAB_PROFILE:-voice-foothold}"
case "$PROFILE" in
  fullchain)            N_VMS=5 ;;
  voice-foothold|"")    N_VMS=3 ;;
  *)                    N_VMS=3; warn "unknown LAB_PROFILE='$PROFILE'; sizing for 3 VMs" ;;
esac
PROV_RAM="${PROVISION_RAM_MB:-3072}"      # peak: one build-heavy VM (whisper.cpp)
RUN_RAM=$(( N_VMS * VM_RAM_MB ))          # peak: all VMs up in lab mode
HEADROOM=1024                             # host OS / qemu overhead
NEED_RAM=$(( PROV_RAM > RUN_RAM ? PROV_RAM : RUN_RAM )); NEED_RAM=$(( NEED_RAM + HEADROOM ))

# Disk: shared base images (~1.2 GB: Debian genericcloud + Ubuntu noble) plus a
# realistic post-provision overlay footprint per VM (qcow2 is sparse but the
# attacker's whisper.cpp build is heavy). Budget conservatively.
NEED_DISK_MB=$(( 1200 + N_VMS * 2500 ))

resource_checks() {
  log "resource preflight (profile=$PROFILE, ${N_VMS} VMs)"

  # ---- RAM ----
  local mem_total_mb mem_avail_mb
  if [ -r /proc/meminfo ]; then
    mem_total_mb=$(( $(awk '/^MemTotal:/{print $2}' /proc/meminfo) / 1024 ))
    mem_avail_mb=$(( $(awk '/^MemAvailable:/{print $2}' /proc/meminfo) / 1024 ))
  else
    mem_total_mb=0; mem_avail_mb=0
  fi
  printf '  RAM    total=%s MB  available=%s MB  need~%s MB (provision peak %s MB / lab-run %s MB)\n' \
    "$mem_total_mb" "$mem_avail_mb" "$NEED_RAM" "$(( PROV_RAM + HEADROOM ))" "$(( RUN_RAM + HEADROOM ))"
  if [ "$mem_total_mb" -gt 0 ] && [ "$mem_total_mb" -lt "$NEED_RAM" ]; then
    warn "  host RAM ($mem_total_mb MB) is below the ~$NEED_RAM MB recommended for the '$PROFILE' profile."
    warn "  Options: provision/boot VMs one at a time (./lab.sh provision target; ./lab.sh up target ...),"
    warn "           or lower VM_RAM_MB (lab run) / PROVISION_RAM_MB (first boot build)."
  fi

  # ---- Disk (free space where overlays + images live) ----
  mkdir -p "$LAB_ROOT"
  local free_mb
  free_mb=$(df -Pm "$LAB_ROOT" 2>/dev/null | awk 'NR==2{print $4}')
  free_mb="${free_mb:-0}"
  printf '  DISK   free=%s MB at %s  need~%s MB\n' "$free_mb" "$LAB_ROOT" "$NEED_DISK_MB"
  if [ "$free_mb" -lt 1200 ]; then
    die "  only ${free_mb} MB free at $LAB_ROOT — not enough even for the base images (~1.2 GB). Free space or set LAB_ROOT to a bigger disk."
  elif [ "$free_mb" -lt "$NEED_DISK_MB" ]; then
    warn "  free disk (${free_mb} MB) is below the ~${NEED_DISK_MB} MB budget for ${N_VMS} VMs; overlays may fill up during provisioning."
  fi

  # ---- CPU ----
  local cpus; cpus="$(nproc 2>/dev/null || echo 1)"
  printf '  CPU    cores=%s  (each VM uses VM_CPUS=%s)\n' "$cpus" "$VM_CPUS"
  if [ "$cpus" -lt 2 ]; then
    warn "  only $cpus CPU core(s); first-boot builds (whisper.cpp) will be slow. 2+ recommended, 4 comfortable."
  fi
  return 0
}

if [ "${LAB_SKIP_RESOURCE_CHECK:-0}" = "1" ]; then
  log "resource checks skipped (LAB_SKIP_RESOURCE_CHECK=1)"
else
  resource_checks
fi

# --------------------------------------------------------------------------
# 2. Package checks + install.
# --------------------------------------------------------------------------
# Host packages: qemu + image tools + seed-ISO maker + monitor socket client.
NEED_PKGS=(qemu-system-x86 qemu-utils cloud-image-utils socat curl)
# Commands that must be present.
NEED_CMDS=(qemu-system-x86_64 qemu-img socat curl)
# Seed-ISO builder: make_seed() accepts ANY ONE of these, so we must not hard-
# require cloud-localds specifically (xorriso alone is enough).
SEED_CMDS=(cloud-localds genisoimage xorriso)

have_seed() { local c; for c in "${SEED_CMDS[@]}"; do command -v "$c" >/dev/null 2>&1 && return 0; done; return 1; }

# Prompt before touching apt/sudo, unless assume-yes or non-interactive (so the
# turnkey `lab.sh all` still runs unattended in CI / piped shells).
confirm_install() {
  local what="$1"
  [ "${LAB_ASSUME_YES:-0}" = "1" ] && return 0
  [ -t 0 ] || { log "non-interactive shell; proceeding with install (set LAB_ASSUME_YES=1 to silence)"; return 0; }
  local ans
  printf '[ctf] install missing host packages (%s) via %sapt-get? [Y/n] ' "$what" "${SUDO:+sudo }" >&2
  read -r ans || ans=""
  case "$ans" in n|N|no|NO) return 1;; *) return 0;; esac
}

# Only touch apt (and sudo) when something is actually missing.
missing_cmds=()
for c in "${NEED_CMDS[@]}"; do
  command -v "$c" >/dev/null 2>&1 || missing_cmds+=("$c")
done
have_seed || missing_cmds+=("a seed-ISO builder (${SEED_CMDS[*]})")

if [ "${#missing_cmds[@]}" -eq 0 ]; then
  log "all host tools already present; skipping package install."
elif command -v apt-get >/dev/null 2>&1; then
  if confirm_install "${missing_cmds[*]}"; then
    log "installing host dependencies via apt: ${NEED_PKGS[*]}"
    $SUDO apt-get update -y
    $SUDO apt-get install -y "${NEED_PKGS[@]}"
  else
    warn "install declined. Install these yourself, then re-run: ${NEED_PKGS[*]}"
  fi
else
  warn "no apt-get here. Install equivalents of: ${NEED_PKGS[*]}"
  warn "  (a seed-ISO builder = one of: ${SEED_CMDS[*]})"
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

# --------------------------------------------------------------------------
# 3. KVM acceleration (optional but strongly recommended).
# --------------------------------------------------------------------------
if [ -w /dev/kvm ]; then
  log "KVM acceleration available (/dev/kvm writable)."
elif [ -e /dev/kvm ]; then
  warn "/dev/kvm exists but is not writable by you — add yourself to the 'kvm' group:"
  warn "    $SUDO usermod -aG kvm \"\$USER\"   (then log out / back in)"
  warn "  Until then VMs run under slow TCG emulation."
else
  warn "No /dev/kvm — VMs will run under slow TCG emulation (first-boot builds will be very slow)."
  warn "  On a physical Linux host: enable VT-x/AMD-V in firmware. In a VM: enable nested virtualization."
fi

[ "$missing" -eq 0 ] || die "some host tools are still missing (see MISS above)."
log "host preflight OK."

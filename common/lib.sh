# shellcheck shell=bash
# Shared configuration + helpers for the Asterisk CTF lab.
# Source this from the per-VM run scripts:  . "$(dirname "$0")/../common/lib.sh"
#
# Everything here is deliberately self-contained and has NO internet route
# during a "lab" run. Package installation happens only in "provision" mode.

set -euo pipefail

# --------------------------------------------------------------------------
# Lab-wide conventions  (keep in sync with docs/TOPOLOGY.md and the target VM)
# --------------------------------------------------------------------------
LAB_NET_CIDR="10.13.37.0/24"
LAB_NET_PREFIX="10.13.37"
LAB_GW="10.13.37.1"           # unused in lab mode (no gateway); documented only

# Static addresses handed out by cloud-init per VM
IP_TARGET="10.13.37.10"       # Asterisk CTI/SIP frontend  (built in the target thread)
IP_DUMPER="10.13.37.20"       # capture / dumping server
IP_ATTACKER="10.13.37.30"     # red-team box

# Fixed MACs so cloud-init network-config and pcap filters are stable.
MAC_TARGET="52:54:00:13:37:10"
MAC_DUMPER="52:54:00:13:37:20"
MAC_ATTACKER="52:54:00:13:37:30"

# QEMU "socket multicast" network = a virtual Ethernet HUB. Every VM attached
# to the same mcast group/port sees every frame on the segment, which is what
# lets the dumper passively sniff SIP + SRTP between the other machines.
# This group is link-local only; it never leaves the host.
LAB_MCAST="230.13.37.1:13370"

# Base guest image (Debian 12 "bookworm" generic cloud, amd64).
BASE_IMAGE_URL="https://cloud.debian.org/images/cloud/bookworm/latest/debian-12-genericcloud-amd64.qcow2"
BASE_IMAGE_SHA_URL="https://cloud.debian.org/images/cloud/bookworm/latest/SHA512SUMS"
BASE_IMAGE="debian-12-genericcloud-amd64.qcow2"

# The target VM needs the distro "asterisk" package, which Debian 12 does not
# ship (not even in backports). Ubuntu 24.04 "noble" has it in universe, so the
# target boots from the Ubuntu cloud image; dumper/attacker stay on Debian.
TARGET_IMAGE_URL="https://cloud-images.ubuntu.com/noble/current/noble-server-cloudimg-amd64.img"
TARGET_IMAGE_SHA_URL="https://cloud-images.ubuntu.com/noble/current/SHA256SUMS"
TARGET_IMAGE="noble-server-cloudimg-amd64.img"   # qcow2 despite the .img name

vm_base() { case "$1" in target) echo "$TARGET_IMAGE";; *) echo "$BASE_IMAGE";; esac; }

# Resource sizing (modest; override via env before sourcing if you like)
VM_RAM_MB="${VM_RAM_MB:-1024}"
VM_CPUS="${VM_CPUS:-1}"
VM_DISK_SIZE="${VM_DISK_SIZE:-8G}"

# Where images / overlays / seeds live (persists on the QEMU host).
LAB_ROOT="${LAB_ROOT:-$HOME/asterisk-ctf}"
IMG_DIR="$LAB_ROOT/images"
RUN_DIR="${RUN_DIR:-$LAB_ROOT/run}"   # pidfiles, serial logs, monitor sockets

# --------------------------------------------------------------------------
# Helpers
# --------------------------------------------------------------------------
log()  { printf '\033[1;36m[ctf]\033[0m %s\n' "$*" >&2; }
warn() { printf '\033[1;33m[ctf]\033[0m %s\n' "$*" >&2; }
die()  { printf '\033[1;31m[ctf] ERROR:\033[0m %s\n' "$*" >&2; exit 1; }

need() { command -v "$1" >/dev/null 2>&1 || die "missing required tool: $1"; }

qemu_bin() {
  if command -v qemu-system-x86_64 >/dev/null 2>&1; then
    echo qemu-system-x86_64
  else
    die "qemu-system-x86_64 not found. Install qemu (e.g. apt install qemu-system-x86 qemu-utils)."
  fi
}

# KVM acceleration if the host supports it, otherwise fall back to TCG (slow).
accel_args() {
  if [ -w /dev/kvm ]; then
    echo "-enable-kvm -cpu host"
  else
    warn "/dev/kvm not available -> using slow TCG emulation"
    echo "-cpu max"
  fi
}

# Build the two netdev fragments.
#   lab      -> ONLY the isolated hub nic (fully sandboxed, no internet)
#   provision-> hub nic + a user-mode NAT nic (internet for apt/cloud-init)
# Usage: net_args <mac> <mode>
# WAN (provision-only NAT) nic MAC: lab MAC with 4th octet set to ee, so the
# seed's network-config can match it and enable DHCP on it.
wan_mac() { echo "$1" | sed 's/^\(..:..:..\):..:/\1:ee:/'; }

net_args() {
  local mac="$1" mode="$2"
  local hub="-device virtio-net-pci,netdev=lab,mac=${mac} \
            -netdev socket,id=lab,mcast=${LAB_MCAST}"
  case "$mode" in
    lab)       echo "$hub" ;;
    provision) echo "$hub -device virtio-net-pci,netdev=wan,mac=$(wan_mac "$mac") -netdev user,id=wan" ;;
    *)         die "unknown net mode: $mode (use 'lab' or 'provision')" ;;
  esac
}

ensure_dirs() { mkdir -p "$IMG_DIR" "$RUN_DIR"; }

# Per-VM identity lookups (used by the orchestrator).
vm_ip()  { case "$1" in target) echo "$IP_TARGET";; dumper) echo "$IP_DUMPER";; attacker) echo "$IP_ATTACKER";; *) die "unknown vm: $1";; esac; }
vm_mac() { case "$1" in target) echo "$MAC_TARGET";; dumper) echo "$MAC_DUMPER";; attacker) echo "$MAC_ATTACKER";; *) die "unknown vm: $1";; esac; }

# Create a persistent qcow2 overlay backed by the read-only base image.
# Usage: make_overlay <name>  -> prints the overlay path
make_overlay() {
  local name="$1" overlay="$IMG_DIR/$1.qcow2" base; base="$(vm_base "$1")"
  need qemu-img
  [ -f "$IMG_DIR/$base" ] || die "base image $base missing; run common/download-base-image.sh first"
  if [ ! -f "$overlay" ]; then
    log "creating overlay $overlay (backed by $base)"
    qemu-img create -q -f qcow2 -F qcow2 -b "$IMG_DIR/$base" "$overlay" "$VM_DISK_SIZE" >&2
  fi
  echo "$overlay"
}

# Build a NoCloud seed ISO from a user-data file + hostname/ip/mac.
# Uses cloud-localds if present, else genisoimage/xorriso.
# Usage: make_seed <name> <user-data-file> <hostname> <ip> <mac> -> prints seed path
make_seed() {
  local name="$1" udata="$2" host="$3" ip="$4" mac="$5"
  local seed="$IMG_DIR/$name-seed.iso"
  local tmp; tmp="$(mktemp -d)"

  # network-config v2: static address on the lab nic, no gateway in lab mode.
  cat >"$tmp/network-config" <<EOF
version: 2
ethernets:
  lab:
    match:
      macaddress: "$mac"
    set-name: lab0
    addresses: [ "$ip/24" ]
  wan:
    match:
      macaddress: "$(wan_mac "$mac")"
    set-name: wan0
    dhcp4: true
    optional: true
EOF

  cat >"$tmp/meta-data" <<EOF
instance-id: $name
local-hostname: $host
EOF
  cp "$udata" "$tmp/user-data"

  if command -v cloud-localds >/dev/null 2>&1; then
    cloud-localds --network-config="$tmp/network-config" "$seed" "$tmp/user-data" "$tmp/meta-data"
  elif command -v genisoimage >/dev/null 2>&1; then
    genisoimage -quiet -output "$seed" -volid cidata -joliet -rock \
      "$tmp/user-data" "$tmp/meta-data" "$tmp/network-config"
  elif command -v xorriso >/dev/null 2>&1; then
    xorriso -as genisoimage -output "$seed" -volid cidata -joliet -rock \
      "$tmp/user-data" "$tmp/meta-data" "$tmp/network-config"
  else
    die "need one of: cloud-localds (cloud-image-utils), genisoimage, or xorriso"
  fi
  rm -rf "$tmp"
  echo "$seed"
}

# Launch a VM. Usage: launch <name> <overlay> <seed> <mac> <mode> [extra qemu args...]
launch() {
  local name="$1" overlay="$2" seed="$3" mac="$4" mode="$5"; shift 5
  local qemu; qemu="$(qemu_bin)"
  log "booting $name (mode=$mode)  console: this terminal; login: ctf / ctf"
  # shellcheck disable=SC2046
  exec "$qemu" \
    $(accel_args) \
    -m "$VM_RAM_MB" -smp "$VM_CPUS" \
    -drive file="$overlay",if=virtio,format=qcow2 \
    -drive file="$seed",if=virtio,format=raw,readonly=on \
    $(net_args "$mac" "$mode") \
    -nographic \
    -name "$name" \
    "$@"
}

# Launch a VM in the background (daemonized): serial -> logfile, QEMU monitor on
# a unix socket, pidfile written. Used by the orchestrator (lab.sh).
# Usage: launch_bg <name> <overlay> <seed> <mac> <mode> [extra qemu args...]
launch_bg() {
  local name="$1" overlay="$2" seed="$3" mac="$4" mode="$5"; shift 5
  local qemu; qemu="$(qemu_bin)"
  local slog="$RUN_DIR/$name.serial.log" pid="$RUN_DIR/$name.pid" mon="$RUN_DIR/$name.mon"
  ensure_dirs; : > "$slog"; rm -f "$mon" "$pid"
  log "booting $name (mode=$mode) [bg]  serial: $slog"
  # shellcheck disable=SC2046
  "$qemu" \
    $(accel_args) \
    -m "$VM_RAM_MB" -smp "$VM_CPUS" \
    -drive file="$overlay",if=virtio,format=qcow2 \
    -drive file="$seed",if=virtio,format=raw,readonly=on \
    $(net_args "$mac" "$mode") \
    -display none -serial "file:$slog" \
    -monitor "unix:$mon,server,nowait" \
    -pidfile "$pid" -daemonize \
    -name "$name" "$@"
}

vm_pid()     { cat "$RUN_DIR/$1.pid" 2>/dev/null; }
vm_running() { local p; p="$(vm_pid "$1")"; [ -n "$p" ] && kill -0 "$p" 2>/dev/null; }

# Graceful ACPI powerdown via the monitor socket, else SIGTERM.
vm_stop() {
  local name="$1"; local mon="$RUN_DIR/$name.mon" p; p="$(vm_pid "$name")"
  vm_running "$name" || { log "$name not running"; rm -f "$RUN_DIR/$name.pid"; return 0; }
  if command -v socat >/dev/null 2>&1 && [ -S "$mon" ]; then
    printf 'system_powerdown\n' | socat - "UNIX-CONNECT:$mon" >/dev/null 2>&1 || true
  fi
  local i; for i in $(seq 1 30); do vm_running "$name" || break; sleep 1; done
  if vm_running "$name"; then warn "$name did not power down; killing"; kill "$p" 2>/dev/null || true; fi
  rm -f "$RUN_DIR/$name.pid"
}

# Wait for a provisioning boot to self-terminate (cloud-init power_state:poweroff).
# Usage: wait_provision <name> [timeout-secs]
wait_provision() {
  local name="$1" timeout="${2:-900}" p waited=0; p="$(vm_pid "$name")"
  [ -n "$p" ] || { warn "no pid for $name"; return 1; }
  while kill -0 "$p" 2>/dev/null; do
    sleep 5; waited=$((waited+5))
    [ "$waited" -ge "$timeout" ] && { warn "$name provision timed out (${timeout}s); killing"; kill "$p" 2>/dev/null||true; rm -f "$RUN_DIR/$name.pid"; return 1; }
  done
  rm -f "$RUN_DIR/$name.pid"; return 0
}

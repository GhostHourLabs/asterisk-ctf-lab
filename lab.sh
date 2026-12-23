#!/usr/bin/env bash
# =============================================================================
# lab.sh — one-command orchestrator for the Asterisk CTF lab.
# Zero to running lab:   ./lab.sh all
#
#   deps                 install host dependencies (qemu, image tools, socat)
#   fetch                download + verify the minimal Debian base image
#   validate             static-check every script/config (no VM, no root)
#   provision [vm...]    first-boot each VM; cloud-init installs tools, then the
#                        VM powers itself off. Confirms the in-guest self-test.
#   up [vm...]           boot VMs in sandboxed lab mode (background)
#   status               show which VMs are running
#   down [vm...]         graceful shutdown (ACPI), then kill if needed
#   verify               re-check provision self-tests from the serial logs
#   audit                check the running VMs are sealed off from the host
#                        and LAN (see docs/SECURITY.md)
#   clean                remove overlays, seeds, run state (keeps base image)
#   all                  deps -> fetch -> validate -> provision -> verify -> up
#                        (turnkey: ends with every VM running in lab mode)
#
# VMs are auto-discovered: any of {target,dumper,attacker} that has a
# cloud-init-user-data.yaml here. Default order: target dumper attacker.
# =============================================================================
set -euo pipefail
ROOT="$(cd "$(dirname "$0")" && pwd)"
. "$ROOT/common/lib.sh"

DEFAULT_ORDER="target dumper attacker"

discover() {   # prints present VMs in canonical order
  local v; for v in $DEFAULT_ORDER; do
    [ -f "$ROOT/$v/cloud-init-user-data.yaml" ] && echo "$v"
  done
}
pick() { if [ "$#" -gt 0 ]; then printf '%s\n' "$@"; else discover; fi; }

# Resolve the cloud-init user-data for a VM. When LAB_INSTANCE_SEED is set, the
# target's planted flags are rotated to per-instance values so a flag copied
# from a classmate — or produced by an AI from someone else's writeup — does not
# validate on this lab. Rotation is baked in at `provision` time; use the SAME
# seed when loading CTFd (`CTF_COHORT_SEED=$LAB_INSTANCE_SEED ./run-ctfd.sh
# rotate <id>`). Other VMs and the no-seed default are unchanged. See
# docs/ANTI-AI.md.
udata_for() {
  local vm="$1" base="$ROOT/$vm/cloud-init-user-data.yaml"
  if [ "$vm" = target ] && [ -n "${LAB_INSTANCE_SEED:-}" ]; then
    ensure_dirs
    local sed_script="$RUN_DIR/instance-flags.sed" out="$RUN_DIR/target.instance.user-data"
    python3 -I "$ROOT/common/derive-flags.py" --seed "$LAB_INSTANCE_SEED" --sed >"$sed_script" \
      || die "could not derive per-instance flags (need python3)"
    sed -f "$sed_script" "$base" >"$out"
    log "per-instance flags applied to target (anti-copy; docs/ANTI-AI.md)"
    echo "$out"
  else
    echo "$base"
  fi
}

# Provisioning compiles whisper.cpp on the attacker, which is the long pole;
# give first boot plenty of head-room before declaring a timeout.
PROV_TIMEOUT="${PROV_TIMEOUT:-1800}"

# Wait for a provision boot to finish: either the qemu process exits
# (power_state:poweroff) or the self-test sentinel appears in the serial log.
_wait_provision() {
  local vm="$1" slog="$RUN_DIR/$vm.serial.log" waited=0
  while :; do
    if ! vm_running "$vm"; then return 0; fi
    if grep -q "CTF-SELFTEST $vm RESULT=" "$slog" 2>/dev/null; then
      sleep 5; vm_running "$vm" && { log "$vm self-test done; shutting it down"; vm_stop "$vm"; }
      return 0
    fi
    sleep 5; waited=$((waited+5))
    [ "$waited" -ge "$PROV_TIMEOUT" ] && { warn "$vm provision timed out (${PROV_TIMEOUT}s)"; vm_stop "$vm"; return 1; }
  done
}

cmd_deps()     { bash "$ROOT/common/preflight.sh"; }
cmd_fetch()    { bash "$ROOT/common/download-base-image.sh"; }
cmd_validate() { bash "$ROOT/common/validate.sh"; }

cmd_provision() {
  ensure_dirs
  # First boot builds whisper.cpp on the attacker; cc1plus is OOM-killed at the
  # 1 GB runtime default, so provision with >=3 GB (override: PROVISION_RAM_MB).
  # This shadows VM_RAM_MB for the launch_bg calls below (dynamic scope) without
  # changing the lighter default used by `up`.
  local VM_RAM_MB="${PROVISION_RAM_MB:-3072}"
  local vm overlay seed rc=0
  for vm in $(pick "$@"); do
    log "=== provisioning $vm ==="
    overlay="$(make_overlay "$vm")"
    seed="$(make_seed "$vm" "$(udata_for "$vm")" "$vm" "$(vm_ip "$vm")" "$(vm_mac "$vm")")"
    launch_bg "$vm" "$overlay" "$seed" "$(vm_mac "$vm")" provision
    _wait_provision "$vm" || rc=1
    _report "$vm" || rc=1
  done
  return "$rc"
}

_report() {   # inspect a serial log for the self-test verdict
  local vm="$1" slog="$RUN_DIR/$vm.serial.log"
  local line; line="$(grep "CTF-SELFTEST $vm RESULT=" "$slog" 2>/dev/null | tail -n1 || true)"
  if   echo "$line" | grep -q "RESULT=OK";   then log "SELF-TEST $vm: OK"; return 0
  elif echo "$line" | grep -q "RESULT=FAIL"; then warn "SELF-TEST $vm: FAIL — missing deps:"; grep -e "$vm-dep .*MISSING" -e "sandbox .*=FAIL" "$slog" || true; return 1
  else warn "SELF-TEST $vm: no verdict in serial log ($slog). Did cloud-init run? (target may lack the self-test/power_state yet)"; return 1
  fi
}

cmd_up() {
  ensure_dirs
  local vm overlay seed
  for vm in $(pick "$@"); do
    vm_running "$vm" && { log "$vm already running (pid $(vm_pid "$vm"))"; continue; }
    overlay="$(make_overlay "$vm")"
    seed="$(make_seed "$vm" "$(udata_for "$vm")" "$vm" "$(vm_ip "$vm")" "$(vm_mac "$vm")")"
    launch_bg "$vm" "$overlay" "$seed" "$(vm_mac "$vm")" lab
  done
  cmd_status
  cmd_audit || true
}

cmd_down()   { local vm; for vm in $(pick "$@"); do vm_stop "$vm"; done; }
cmd_status() {
  local vm; for vm in $(discover); do
    if vm_running "$vm"; then printf '  %-9s RUNNING  pid=%s  ip=%s\n' "$vm" "$(vm_pid "$vm")" "$(vm_ip "$vm")"
    else printf '  %-9s stopped\n' "$vm"; fi
  done
}
cmd_verify() { local vm rc=0; for vm in $(discover); do _report "$vm" || rc=1; done; return "$rc"; }

# Host-side isolation audit of the RUNNING VMs (Linux hosts). Checks what the
# student's machine actually exposes, not just what the scripts intend.
cmd_audit() {
  local vm p cl rc=0 any=0
  ok()  { printf '  \033[1;32mok\033[0m    %s\n' "$*"; }
  bad() { printf '  \033[1;31mFAIL\033[0m  %s\n' "$*"; rc=1; }
  log "isolation audit (docs/SECURITY.md)"
  for vm in $(discover); do
    vm_running "$vm" || continue; any=1; p="$(vm_pid "$vm")"
    cl="$(tr '\0' ' ' <"/proc/$p/cmdline" 2>/dev/null || true)"
    [ "$(stat -c %u "/proc/$p")" != 0 ] && ok "$vm: QEMU runs as an unprivileged user" \
                                         || bad "$vm: QEMU runs as root"
    if echo "$cl" | grep -Eq -- '-netdev (user|tap|bridge)|-nic |netdev=wan'; then
      bad "$vm: has a host-reaching NIC (provision mode?) -> ./lab.sh down $vm && ./lab.sh up $vm"
    else ok "$vm: only the lab hub NIC (no NAT/tap/bridge)"; fi
    echo "$cl" | grep -q "localaddr=${LAB_MCAST_LOCALADDR}" \
      && ok "$vm: hub pinned to host loopback" || bad "$vm: hub NOT pinned to loopback (frames reach your LAN)"
    grep -q '^Seccomp:[[:space:]]*2' "/proc/$p/status" 2>/dev/null \
      && ok "$vm: QEMU seccomp sandbox active" || bad "$vm: QEMU seccomp sandbox not active"
  done
  [ "$any" = 1 ] || { log "no VMs running (start them with: $0 up)"; return 0; }
  if [ -r /proc/net/igmp ]; then
    # 230.13.37.1 as it appears in /proc/net/igmp (little-endian hex)
    local ifs; ifs="$(awk '/^[0-9]/{d=$2} /01250DE6/{print d}' /proc/net/igmp | sort -u | tr '\n' ' ')"
    if [ "$ifs" = "lo " ]; then ok "host: lab multicast group joined on loopback only"
    else bad "host: lab multicast group joined on: ${ifs:-none} (expected: lo)"; fi
  fi
  [ "$(stat -c %a "$RUN_DIR")" = 700 ] && ok "host: $RUN_DIR (monitor sockets, logs) is private" \
                                      || bad "host: $RUN_DIR is not mode 700"
  [ "$rc" = 0 ] && log "audit: VMs are sealed off from the host and LAN" || warn "audit: problems found (see above)"
  return "$rc"
}

cmd_clean() {
  local vm; for vm in $(discover); do vm_running "$vm" && vm_stop "$vm"; done
  rm -f "$IMG_DIR"/{target,dumper,attacker}.qcow2 "$IMG_DIR"/*-seed.iso "$RUN_DIR"/* 2>/dev/null || true
  log "removed overlays, seeds, run state (base image kept in $IMG_DIR)"
}

cmd_all() {
  cmd_deps; cmd_fetch; cmd_validate
  cmd_provision || warn "provisioning reported problems (see self-tests above)"
  cmd_verify    || warn "verify reported problems (see above)"
  cmd_up            # boot all VMs in sandboxed lab mode -> turnkey running lab
  log "lab ready and running. Check: $0 status"
  log "No system is safe: verify the sandbox yourself -> docs/SECURITY.md (Verify it yourself)"
}

main() {
  local c="${1:-}"; shift || true
  case "$c" in
    deps) cmd_deps;; fetch) cmd_fetch;; validate) cmd_validate;;
    provision) cmd_provision "$@";; up) cmd_up "$@";; down) cmd_down "$@";;
    status) cmd_status;; verify) cmd_verify;; audit) cmd_audit;; clean) cmd_clean;; all) cmd_all;;
    ""|-h|--help|help) sed -n '2,23p' "$0";;
    *) die "unknown command: $c (try: $0 help)";;
  esac
}
main "$@"

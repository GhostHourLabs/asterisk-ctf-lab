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
#   clean                remove overlays, seeds, run state (keeps base image)
#   all                  deps -> fetch -> validate -> provision -> verify -> up
#                        (turnkey: ends with every VM running in lab mode)
#
# PROFILES (which VMs make up the lab):
#   voice-foothold  (default)  target dumper attacker   — direct-access voice lab
#   fullchain                  + office01 voiceops01     — assumed-breach pivot
#                                                          chain (office -> bastion
#                                                          -> PBX). See docs/SCENARIOS.md.
# Select with:  LAB_PROFILE=fullchain ./lab.sh all      or   ./lab.sh --profile fullchain all
#
# VMs are auto-discovered: any VM in the active profile that has a
# cloud-init-user-data.yaml here.
# =============================================================================
set -euo pipefail
ROOT="$(cd "$(dirname "$0")" && pwd)"

# Parse an optional leading profile selector before the command, so it is set
# before common/lib.sh (which reads LAB_PROFILE) is sourced.
case "${1:-}" in
  --profile|-p) export LAB_PROFILE="${2:?--profile needs a value}"; shift 2 ;;
esac
. "$ROOT/common/lib.sh"

VOICE_ORDER="target dumper attacker"
FULLCHAIN_ORDER="target dumper attacker office01 voiceops01"
profile_order() { case "$LAB_PROFILE" in fullchain) echo "$FULLCHAIN_ORDER";; *) echo "$VOICE_ORDER";; esac; }

discover() {   # prints present VMs of the active profile, in canonical order
  local v; for v in $(profile_order); do
    [ -f "$ROOT/$v/cloud-init-user-data.yaml" ] && echo "$v"
  done
}
pick() { if [ "$#" -gt 0 ]; then printf '%s\n' "$@"; else discover; fi; }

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
    seed="$(make_seed "$vm" "$ROOT/$vm/cloud-init-user-data.yaml" "$vm" "$(vm_ip "$vm")" "$(vm_mac "$vm")")"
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
  elif echo "$line" | grep -q "RESULT=FAIL"; then warn "SELF-TEST $vm: FAIL — missing deps:"; grep "$vm-dep .*MISSING" "$slog" || true; return 1
  else warn "SELF-TEST $vm: no verdict in serial log ($slog). Did cloud-init run? (target may lack the self-test/power_state yet)"; return 1
  fi
}

cmd_up() {
  ensure_dirs
  local vm overlay seed
  for vm in $(pick "$@"); do
    vm_running "$vm" && { log "$vm already running (pid $(vm_pid "$vm"))"; continue; }
    overlay="$(make_overlay "$vm")"
    seed="$(make_seed "$vm" "$ROOT/$vm/cloud-init-user-data.yaml" "$vm" "$(vm_ip "$vm")" "$(vm_mac "$vm")")"
    launch_bg "$vm" "$overlay" "$seed" "$(vm_mac "$vm")" lab
  done
  cmd_status
}

cmd_down()   { local vm; for vm in $(pick "$@"); do vm_stop "$vm"; done; }
cmd_status() {
  local vm; for vm in $(discover); do
    if vm_running "$vm"; then printf '  %-9s RUNNING  pid=%s  ip=%s\n' "$vm" "$(vm_pid "$vm")" "$(vm_ip "$vm")"
    else printf '  %-9s stopped\n' "$vm"; fi
  done
}
cmd_verify() { local vm rc=0; for vm in $(discover); do _report "$vm" || rc=1; done; return "$rc"; }

cmd_clean() {
  local vm; for vm in $(discover); do vm_running "$vm" && vm_stop "$vm"; done
  rm -f "$IMG_DIR"/{target,dumper,attacker,office01,voiceops01}.qcow2 "$IMG_DIR"/*-seed.iso "$RUN_DIR"/* 2>/dev/null || true
  log "removed overlays, seeds, run state (base image kept in $IMG_DIR)"
}

cmd_all() {
  log "profile: $LAB_PROFILE  (VMs: $(discover | tr '\n' ' '))"
  cmd_deps; cmd_fetch; cmd_validate
  cmd_provision || warn "provisioning reported problems (see self-tests above)"
  cmd_verify    || warn "verify reported problems (see above)"
  cmd_up            # boot all VMs in sandboxed lab mode -> turnkey running lab
  log "lab ready and running. Check: $0 status"
}

main() {
  local c="${1:-}"; shift || true
  case "$c" in
    deps) cmd_deps;; fetch) cmd_fetch;; validate) cmd_validate;;
    provision) cmd_provision "$@";; up) cmd_up "$@";; down) cmd_down "$@";;
    status) cmd_status;; verify) cmd_verify;; clean) cmd_clean;; all) cmd_all;;
    ""|-h|--help|help) sed -n '2,28p' "$0";;
    *) die "unknown command: $c (try: $0 help)";;
  esac
}
main "$@"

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
#   rotate               new flag secret: rebuild the target VM with new flags
#                        (then reload the scoreboard: ctfd/run-ctfd.sh load)
#   flags                print this lab's flags (INSTRUCTOR ONLY)
#   clean                remove overlays, seeds, run state (keeps base image)
#   all                  deps -> fetch -> validate -> provision -> verify -> up
#                        (turnkey: ends with every VM running in lab mode)
#
# Flags are derived from a secret, never stored in this repo. Give your own with
# --secret KEY, LAB_SECRET=KEY or a LAB_SECRET line in .env (gitignored);
# otherwise a random one is generated and saved in .env. Prefer .env: command
# lines end up in shell history. See docs/ANTI-AI.md.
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
    if has_flags "$ROOT/$vm/cloud-init-user-data.yaml"; then prepare_flags "$vm"; fi
    overlay="$(make_overlay "$vm")"
    seed="$(make_seed "$vm" "$ROOT/$vm/cloud-init-user-data.yaml" "$vm" "$(vm_ip "$vm")" "$(vm_mac "$vm")" provision)" \
      || die "could not build the seed for $vm"
    launch_bg "$vm" "$overlay" "$seed" "$(vm_mac "$vm")" provision
    _wait_provision "$vm" || rc=1
    rm -f "$seed"    # held the real flags; "up" builds a seed without them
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
    seed="$(make_seed "$vm" "$ROOT/$vm/cloud-init-user-data.yaml" "$vm" "$(vm_ip "$vm")" "$(vm_mac "$vm")")"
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

# New secret -> new flags. The flags live on the target's disk, so that disk is
# rebuilt; the dumper and attacker VMs (and any captures on them) are untouched.
cmd_rotate() {
  if [ -z "${LAB_SECRET:-}" ]; then LAB_SECRET="$(gen_flags new-secret)"; export LAB_SECRET; fi
  gen_flags check || die "unusable secret; nothing was changed"
  [ -f "$IMG_DIR/$(vm_base target)" ] || die "no base image yet; run: $0 fetch"
  if [ "$(cat "$IMG_DIR/target.key-id" 2>/dev/null || true)" = "$(gen_flags key-id)" ]; then
    warn "this is the secret already in use, so the flags will stay the same (unset LAB_SECRET for a new random one)"
  fi
  local was_up=0
  if vm_running target; then was_up=1; vm_stop target; fi
  save_secret
  rm -f "$IMG_DIR/target.qcow2" "$IMG_DIR/target-seed.iso" "$IMG_DIR/target.key-id"
  cmd_provision target || die "target rebuild failed; fix the problem above and run: $0 provision target"
  if [ "$was_up" = 1 ]; then cmd_up target; fi
  log "flags rotated. Now reload the scoreboard: (cd ctfd && ./run-ctfd.sh load)"
}

cmd_flags() {
  resolve_secret
  # shellcheck disable=SC2046
  gen_flags show $(sed -n 's/^.*@@CTF_FLAG:\([a-z0-9_]*\)@@.*$/\1/p' "$ROOT/ctfd/setup/challenges.yaml")
}

cmd_clean() {
  local vm; for vm in $(discover); do vm_running "$vm" && vm_stop "$vm"; done
  rm -f "$IMG_DIR"/{target,dumper,attacker}.qcow2 "$IMG_DIR"/*-seed.iso "$IMG_DIR"/*.key-id "$RUN_DIR"/* 2>/dev/null || true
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
  local args=()
  while [ "$#" -gt 0 ]; do
    case "$1" in
      --secret)   [ -n "${2:-}" ] || die "--secret needs a value"; LAB_SECRET="$2"; shift 2;;
      --secret=*) LAB_SECRET="${1#--secret=}"; [ -n "$LAB_SECRET" ] || die "--secret needs a value"; shift;;
      *)          args+=("$1"); shift;;
    esac
  done
  [ -z "${LAB_SECRET:-}" ] || export LAB_SECRET
  set -- ${args[@]+"${args[@]}"}
  local c="${1:-}"; shift || true
  case "$c" in
    deps) cmd_deps;; fetch) cmd_fetch;; validate) cmd_validate;;
    provision) cmd_provision "$@";; up) cmd_up "$@";; down) cmd_down "$@";;
    status) cmd_status;; verify) cmd_verify;; audit) cmd_audit;;
    rotate) cmd_rotate;; flags) cmd_flags;; clean) cmd_clean;; all) cmd_all;;
    ""|-h|--help|help) sed -n '2,31p' "$0";;
    *) die "unknown command: $c (try: $0 help)";;
  esac
}
main "$@"

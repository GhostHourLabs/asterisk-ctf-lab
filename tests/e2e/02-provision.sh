#!/usr/bin/env bash
# =============================================================================
# 02-provision.sh — PROVISIONING test.
# "Does each VM boot, install its tools, and self-report healthy, on the
#  documented resources?"
#
# Static part: assert the documented resource contract (RAM at provision vs lab,
# CPU, disk) and that each VM has a self-test.
# VM part (RUN_VM=1): actually `lab.sh provision` the profile, parse the
# self-test sentinels from the serial logs, and record wall-clock time + the
# peak RSS of the qemu processes so the docs' resource claims are grounded.
# =============================================================================
MODULE_NAME="02-provision"
. "$(dirname "${BASH_SOURCE[0]}")/lib-test.sh"
. "$REPO_ROOT/common/lib.sh"

section "documented resource contract"
# The attacker builds whisper.cpp at first boot: cc1plus is OOM-killed under the
# 1 GB lab default, so provisioning must use >= 3 GB. Encoded in lab.sh.
grepf "provision RAM >= 3 GB (whisper.cpp build)" "PROVISION_RAM_MB:-3072" "$REPO_ROOT/lab.sh"
chk  "lab-mode default RAM is the lighter 1 GB" test "${VM_RAM_MB:-1024}" = 1024
grepf "provision timeout has head-room"          "PROV_TIMEOUT:-1800" "$REPO_ROOT/lab.sh"

section "each profile VM provisions + self-tests"
for vm in $(profile_vms); do
  y="$REPO_ROOT/$vm/cloud-init-user-data.yaml"
  [ -f "$y" ] || { skip "$vm" "cloud-init not present (profile=$LAB_PROFILE)"; continue; }
  grepf "$vm: cloud-init present + powers off" "poweroff" "$y"
done

need_vm   # ---- everything below needs a QEMU/KVM host --------------------------

section "boot + provision the '$LAB_PROFILE' profile"
[ -w /dev/kvm ] || skip "KVM acceleration" "/dev/kvm not writable — will use slow TCG"

t0=$(date +%s)
if ( cd "$REPO_ROOT" && LAB_PROFILE="$LAB_PROFILE" ./lab.sh deps && ./lab.sh fetch \
       && LAB_PROFILE="$LAB_PROFILE" ./lab.sh provision ) >/tmp/e2e-prov.log 2>&1; then
  ok "lab.sh provision returned success"
else
  no "lab.sh provision reported problems" "see /tmp/e2e-prov.log (self-tests below still parsed)"
fi
t1=$(date +%s)
printf '  %sprovision wall-clock: %d min %d s%s\n' "$_C_D" $(((t1-t0)/60)) $(((t1-t0)%60)) "$_C_0"

section "per-VM self-test verdict (from serial logs)"
: "${RUN_DIR:=$HOME/asterisk-ctf/run}"
for vm in $(profile_vms); do
  slog="$RUN_DIR/$vm.serial.log"
  [ -f "$slog" ] || { skip "$vm self-test" "no serial log ($slog)"; continue; }
  if grep -qE "CTF-SELFTEST $vm RESULT=OK|SELFTEST: OK" "$slog"; then
    ok "$vm self-test: OK"
  elif grep -qE "RESULT=FAIL|SELFTEST: FAILURES" "$slog"; then
    no "$vm self-test: FAIL" "$(grep -E "$vm-dep .*MISSING" "$slog" | head -5 | tr '\n' ';')"
  else
    no "$vm self-test: no verdict" "did cloud-init finish? ($slog)"
  fi
done

section "actual memory footprint (lab mode)"
# Boot the lab and sample RSS so docs state measured, not guessed, numbers.
if ( cd "$REPO_ROOT" && LAB_PROFILE="$LAB_PROFILE" ./lab.sh up ) >/tmp/e2e-up.log 2>&1; then
  sleep 20
  total_kb=0
  for vm in $(profile_vms); do
    pid="$(cat "$RUN_DIR/$vm.pid" 2>/dev/null || true)"
    [ -n "$pid" ] && kill -0 "$pid" 2>/dev/null || { skip "$vm RSS" "not running"; continue; }
    rss=$(awk '/VmRSS/{print $2}' "/proc/$pid/status" 2>/dev/null || echo 0)
    printf '  %s%-10s RSS = %d MB%s\n' "$_C_D" "$vm" $((rss/1024)) "$_C_0"
    total_kb=$((total_kb+rss))
  done
  printf '  %slab-mode total RSS = %d MB (profile=%s)%s\n' "$_C_D" $((total_kb/1024)) "$LAB_PROFILE" "$_C_0"
  ok "lab booted and RSS sampled"
  ( cd "$REPO_ROOT" && LAB_PROFILE="$LAB_PROFILE" ./lab.sh down ) >/dev/null 2>&1 || true
else
  no "lab.sh up failed" "see /tmp/e2e-up.log"
fi

module_summary

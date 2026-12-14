#!/usr/bin/env bash
# =============================================================================
# 06-reset.sh — RESET / IDEMPOTENCY test.
# "Can an instructor restore the scenario to a pristine state and get identical
#  results on a re-run — and what does that cost in time and memory?"
#
# Static part: `lab.sh clean` removes the right overlays/seeds/run-state for the
# active profile and keeps the (expensive) base image.
# VM part (RUN_VM=1): clean -> re-provision -> compare the per-VM self-test
# verdicts across runs (must be identical), and record the reset wall-clock.
# =============================================================================
MODULE_NAME="06-reset"
. "$(dirname "${BASH_SOURCE[0]}")/lib-test.sh"
. "$REPO_ROOT/common/lib.sh"

section "clean is scoped + preserves the base image"
grepf "clean removes qcow2 overlays"      '.qcow2' "$REPO_ROOT/lab.sh"
grepf "clean removes seed ISOs"           '-seed.iso' "$REPO_ROOT/lab.sh"
grepf "clean keeps the base image"        'base image kept' "$REPO_ROOT/lab.sh"
# overlays are backed by a read-only base, so a rebuild is cheap + deterministic.
grepf "overlays are backed by the base (not copies)" 'qemu-img create' "$REPO_ROOT/common/lib.sh"

need_vm   # ---- the real reset-and-compare needs a QEMU/KVM host --------------

: "${RUN_DIR:=$HOME/asterisk-ctf/run}"

snapshot_verdicts() {   # -> "vm=OK vm=FAIL ..." for the active profile
  local out="" vm slog line v
  for vm in $(profile_vms); do
    slog="$RUN_DIR/$vm.serial.log"
    if   grep -qE "RESULT=OK|SELFTEST: OK" "$slog" 2>/dev/null; then v=OK
    elif grep -qE "RESULT=FAIL|SELFTEST: FAILURES" "$slog" 2>/dev/null; then v=FAIL
    else v=NONE; fi
    out+="$vm=$v "
  done
  echo "${out% }"
}

section "run 1: provision + record verdicts"
( cd "$REPO_ROOT" && LAB_PROFILE="$LAB_PROFILE" ./lab.sh fetch \
    && LAB_PROFILE="$LAB_PROFILE" ./lab.sh provision ) >/tmp/e2e-reset1.log 2>&1 || true
V1="$(snapshot_verdicts)"; printf '  %srun 1: %s%s\n' "$_C_D" "$V1" "$_C_0"

section "reset: lab.sh clean (timed)"
t0=$(date +%s)
( cd "$REPO_ROOT" && LAB_PROFILE="$LAB_PROFILE" ./lab.sh clean ) >/tmp/e2e-clean.log 2>&1 \
  && ok "lab.sh clean succeeded" || no "lab.sh clean failed" "see /tmp/e2e-clean.log"
# the base image must survive the clean
if ls "$HOME/asterisk-ctf/images/"*.qcow2 "$HOME/asterisk-ctf/images/"*.img >/dev/null 2>&1; then
  ok "base image preserved across clean"
else
  no "base image gone after clean" "a reset should not force a re-download"
fi

section "run 2: re-provision + compare"
( cd "$REPO_ROOT" && LAB_PROFILE="$LAB_PROFILE" ./lab.sh provision ) >/tmp/e2e-reset2.log 2>&1 || true
V2="$(snapshot_verdicts)"
t1=$(date +%s)
printf '  %srun 2: %s%s\n' "$_C_D" "$V2" "$_C_0"
printf '  %sreset+reprovision wall-clock: %d min %d s%s\n' "$_C_D" $(((t1-t0)/60)) $(((t1-t0)%60)) "$_C_0"

if [ "$V1" = "$V2" ]; then ok "identical self-test verdicts across reset"
else no "verdicts differ across reset" "run1[$V1] != run2[$V2]"; fi

module_summary

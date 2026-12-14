# shellcheck shell=bash
# =============================================================================
# lib-test.sh — tiny shared harness for the end-to-end test modules.
#
# Each module sources this, then uses:
#   section "name"         start a logical group
#   ok   "desc"            record a pass
#   no   "desc" [detail]   record a fail (detail printed indented)
#   skip "desc" [why]      record a skip (not counted as failure)
#   chk  "desc" cmd...     run cmd; pass if exit 0, else fail
#   chkf "desc" cmd...     run cmd; pass if exit != 0 (expect-failure)
#   have tool              true if tool is on PATH
#   need_vm                skip the whole module unless RUN_VM=1
#   module_summary         print PASS/FAIL/SKIP tallies, set module exit code
#
# Counters are exported so run-tests.sh can total them across modules via a
# results file ($E2E_RESULTS). No bashisms beyond bash 4; no external deps.
# =============================================================================
set -uo pipefail

# Colours only on a tty.
if [ -t 1 ]; then
  _C_G=$'\033[1;32m'; _C_R=$'\033[1;31m'; _C_Y=$'\033[1;33m'
  _C_C=$'\033[1;36m'; _C_D=$'\033[2m'; _C_0=$'\033[0m'
else
  _C_G=""; _C_R=""; _C_Y=""; _C_C=""; _C_D=""; _C_0=""
fi

T_PASS=0; T_FAIL=0; T_SKIP=0
: "${MODULE_NAME:=module}"
: "${RUN_VM:=0}"                 # 1 = allow VM/boot-level checks
: "${LAB_PROFILE:=voice-foothold}"
: "${E2E_RESULTS:=}"             # optional file to append a one-line tally to

# Repo root = two levels up from this file (tests/e2e/ -> repo).
E2E_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$E2E_DIR/../.." && pwd)"

section() { printf '\n%s--- %s ---%s\n' "$_C_C" "$*" "$_C_0"; }

ok()   { printf '  %sPASS%s %s\n' "$_C_G" "$_C_0" "$1"; T_PASS=$((T_PASS+1)); }
no()   {
  printf '  %sFAIL%s %s\n' "$_C_R" "$_C_0" "$1"; T_FAIL=$((T_FAIL+1))
  [ "$#" -gt 1 ] && printf '       %s%s%s\n' "$_C_D" "$2" "$_C_0" || true
}
skip() {
  printf '  %sSKIP%s %s' "$_C_Y" "$_C_0" "$1"; T_SKIP=$((T_SKIP+1))
  [ "$#" -gt 1 ] && printf ' %s(%s)%s' "$_C_D" "$2" "$_C_0" || true
  printf '\n'
}

chk()  { local d="$1"; shift; if "$@" >/dev/null 2>&1; then ok "$d"; else no "$d" "cmd: $*"; fi; }
chkf() { local d="$1"; shift; if "$@" >/dev/null 2>&1; then no "$d" "expected non-zero from: $*"; else ok "$d"; fi; }

have() { command -v "$1" >/dev/null 2>&1; }

# Pass if the file contains the (literal) string.
grepf() { local d="$1" needle="$2" file="$3"
  if [ -f "$file" ] && grep -qF -- "$needle" "$file"; then ok "$d"
  else no "$d" "missing '$needle' in ${file#"$REPO_ROOT"/}"; fi; }

# Skip the rest of a VM-only module unless RUN_VM=1.
need_vm() {
  if [ "$RUN_VM" != 1 ]; then
    skip "boot-level checks for $MODULE_NAME" "set RUN_VM=1 on a QEMU/KVM host"
    module_summary; exit 0
  fi
  if ! have qemu-system-x86_64; then
    skip "boot-level checks for $MODULE_NAME" "qemu-system-x86_64 not installed"
    module_summary; exit 0
  fi
}

module_summary() {
  printf '\n  %s%s%s: %sPASS %d%s / %sFAIL %d%s / %sSKIP %d%s\n' \
    "$_C_C" "$MODULE_NAME" "$_C_0" \
    "$_C_G" "$T_PASS" "$_C_0" "$_C_R" "$T_FAIL" "$_C_0" "$_C_Y" "$T_SKIP" "$_C_0"
  if [ -n "$E2E_RESULTS" ]; then
    printf '%s\t%d\t%d\t%d\n' "$MODULE_NAME" "$T_PASS" "$T_FAIL" "$T_SKIP" >>"$E2E_RESULTS"
  fi
  [ "$T_FAIL" -eq 0 ]
}

# VMs that make up the active profile (mirrors lab.sh; kept tolerant so the
# suite works whether or not the fullchain VMs are present yet).
profile_vms() {
  case "$LAB_PROFILE" in
    fullchain) echo "target dumper attacker office01 voiceops01" ;;
    *)         echo "target dumper attacker" ;;
  esac
}

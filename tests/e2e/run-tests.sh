#!/usr/bin/env bash
# =============================================================================
# run-tests.sh — master runner for the end-to-end lab test suite.
#
#   ./tests/e2e/run-tests.sh [options] [module-number ...]
#
# Options:
#   --static            run only the no-VM layers (default; CI-safe)
#   --vm                also run the boot-level layers (needs QEMU/KVM)   [RUN_VM=1]
#   --fetch             allow real base-image download + checksum verify  [RUN_FETCH=1]
#   --profile <name>    voice-foothold (default) | fullchain
#   -h, --help          this help
#
# With no module numbers, all modules run. Examples:
#   ./tests/e2e/run-tests.sh                 # fast static gate (what CI runs)
#   ./tests/e2e/run-tests.sh --vm            # full boot-level run on a KVM host
#   ./tests/e2e/run-tests.sh --profile fullchain --vm
#   ./tests/e2e/run-tests.sh 01 08           # just build + practice-site
#
# Exit non-zero if any module reports a FAIL. SKIPs never fail the run.
# =============================================================================
set -uo pipefail
E2E_DIR="$(cd "$(dirname "$0")" && pwd)"
export LAB_PROFILE="${LAB_PROFILE:-voice-foothold}"
export RUN_VM="${RUN_VM:-0}"
export RUN_FETCH="${RUN_FETCH:-0}"

want=()
while [ "$#" -gt 0 ]; do
  case "$1" in
    --static) RUN_VM=0 ;;
    --vm)     RUN_VM=1 ;;
    --fetch)  RUN_FETCH=1 ;;
    --profile) LAB_PROFILE="${2:?--profile needs a value}"; shift ;;
    -h|--help) sed -n '2,28p' "$0"; exit 0 ;;
    [0-9]*)   want+=("$1") ;;
    *) echo "unknown option: $1 (try --help)"; exit 2 ;;
  esac
  shift
done
export RUN_VM RUN_FETCH

E2E_RESULTS="$(mktemp)"; export E2E_RESULTS

modules=()
while IFS= read -r m; do modules+=("$m"); done < <(find "$E2E_DIR" -maxdepth 1 -name '[0-9][0-9]-*.sh' | sort)

selected=()
if [ "${#want[@]}" -eq 0 ]; then
  selected=("${modules[@]}")
else
  for n in "${want[@]}"; do
    for m in "${modules[@]}"; do
      [ "$(basename "$m" | cut -c1-2)" = "$(printf '%02d' "$((10#$n))" 2>/dev/null || echo "$n")" ] && selected+=("$m")
    done
  done
fi

echo "============================================================"
echo " Asterisk CTF lab — end-to-end test suite"
echo " profile = $LAB_PROFILE   VM layers = $([ "$RUN_VM" = 1 ] && echo ON || echo off)"
echo " modules: $(printf '%s ' "${selected[@]##*/}")"
echo "============================================================"

rc=0
for m in "${selected[@]}"; do
  bash "$m" || rc=1
done

echo
echo "============================================================"
echo " SUMMARY ($LAB_PROFILE)"
printf ' %-18s %6s %6s %6s\n' module PASS FAIL SKIP
tp=0; tf=0; ts=0
while IFS=$'\t' read -r name p f s; do
  printf ' %-18s %6s %6s %6s\n' "$name" "$p" "$f" "$s"
  tp=$((tp+p)); tf=$((tf+f)); ts=$((ts+s))
done <"$E2E_RESULTS"
printf ' %-18s %6s %6s %6s\n' TOTAL "$tp" "$tf" "$ts"
echo "============================================================"
rm -f "$E2E_RESULTS"

if [ "$tf" -eq 0 ]; then echo " RESULT: PASS"; else echo " RESULT: FAIL ($tf failing checks)"; fi
exit "$rc"

#!/usr/bin/env bash
# Boot office01 (fullchain profile only). Set LAB_PROFILE=fullchain so the office
# segment and dual-homed bastion addressing are selected.
#   ./run-office01.sh provision   # first boot: NAT online, cloud-init installs tools
#   ./run-office01.sh lab         # exercise run: isolated hub nic(s) only (sandboxed)
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
export LAB_PROFILE=fullchain
. "$HERE/../common/lib.sh"

MODE="${1:-lab}"
ensure_dirs
OVERLAY="$(make_overlay office01)"
SEED="$(make_seed office01 "$HERE/cloud-init-user-data.yaml" office01 "$(vm_ip office01)" "$(vm_mac office01)")"
launch office01 "$OVERLAY" "$SEED" "$(vm_mac office01)" "$MODE"

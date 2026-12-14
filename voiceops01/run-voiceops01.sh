#!/usr/bin/env bash
# Boot voiceops01 (fullchain profile only). Set LAB_PROFILE=fullchain so the office
# segment and dual-homed bastion addressing are selected.
#   ./run-voiceops01.sh provision   # first boot: NAT online, cloud-init installs tools
#   ./run-voiceops01.sh lab         # exercise run: isolated hub nic(s) only (sandboxed)
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
export LAB_PROFILE=fullchain
. "$HERE/../common/lib.sh"

MODE="${1:-lab}"
ensure_dirs
OVERLAY="$(make_overlay voiceops01)"
SEED="$(make_seed voiceops01 "$HERE/cloud-init-user-data.yaml" voiceops01 "$(vm_ip voiceops01)" "$(vm_mac voiceops01)")"
launch voiceops01 "$OVERLAY" "$SEED" "$(vm_mac voiceops01)" "$MODE"

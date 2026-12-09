#!/usr/bin/env bash
# Boot the attacker / red-team box.
#   ./run-attacker.sh provision   # first boot: NAT online, installs toolkit
#   ./run-attacker.sh lab         # exercise run: isolated hub nic only (sandboxed)
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
. "$HERE/../common/lib.sh"

MODE="${1:-lab}"
ensure_dirs
OVERLAY="$(make_overlay attacker)"
SEED="$(make_seed attacker "$HERE/cloud-init-user-data.yaml" attacker "$IP_ATTACKER" "$MAC_ATTACKER")"
launch attacker "$OVERLAY" "$SEED" "$MAC_ATTACKER" "$MODE"

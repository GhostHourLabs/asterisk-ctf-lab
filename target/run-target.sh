#!/usr/bin/env bash
# Boot the exploitable Asterisk CTI/SIP target.
#   ./run-target.sh provision   # first boot: NAT online, cloud-init installs Asterisk
#   ./run-target.sh lab         # exercise run: isolated hub nic only (sandboxed)
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
. "$HERE/../common/lib.sh"

MODE="${1:-lab}"
ensure_dirs
[ "$MODE" != provision ] || prepare_flags target
OVERLAY="$(make_overlay target)"
SEED="$(make_seed target "$HERE/cloud-init-user-data.yaml" target "$IP_TARGET" "$MAC_TARGET" "$MODE")"
launch target "$OVERLAY" "$SEED" "$MAC_TARGET" "$MODE"

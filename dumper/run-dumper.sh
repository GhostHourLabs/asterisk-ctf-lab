#!/usr/bin/env bash
# Boot the dumping / capture server.
#   ./run-dumper.sh provision   # first boot: NAT online, cloud-init installs tools
#   ./run-dumper.sh lab         # exercise run: isolated hub nic only (sandboxed)
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
. "$HERE/../common/lib.sh"

MODE="${1:-lab}"
ensure_dirs
OVERLAY="$(make_overlay dumper)"
SEED="$(make_seed dumper "$HERE/cloud-init-user-data.yaml" dumper "$IP_DUMPER" "$MAC_DUMPER")"
launch dumper "$OVERLAY" "$SEED" "$MAC_DUMPER" "$MODE"

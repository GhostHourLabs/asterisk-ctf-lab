#!/usr/bin/env bash
# =============================================================================
# victim-call.sh -- place periodic SRTP "victim" calls to the target so the
# dumper can passively capture them.
#
# >>> Deploy on the DUMPER VM (10.13.37.20), NOT the target: the encrypted
#     media must cross the lab hub to be sniffable. A call placed on the target
#     itself would stay on loopback. <<<
#
# Requires: baresip. Install the config first:
#     sudo apt-get install -y baresip
#     sudo mkdir -p /etc/ctf-baresip
#     sudo cp baresip-accounts /etc/ctf-baresip/accounts
#     sudo cp baresip-config   /etc/ctf-baresip/config
# Then run on a timer (clone the target's cti-beacon.timer, ExecStart this).
#
# Arg: sdes | dtls | both   (default both)
# =============================================================================
set -euo pipefail
CONF_DIR="${BARESIP_CONF:-/etc/ctf-baresip}"
WHICH="${1:-both}"
CALL_SECS=25   # 700/701 play the flag twice (~12s) then the dialplan hangs up

dial() {  # dial <ext>
  echo "[victim-call] dialing $1@10.13.37.10"
  baresip -f "$CONF_DIR" -e "/dial $1@10.13.37.10" >/tmp/victim-$1.log 2>&1 &
  local p=$!; sleep "$CALL_SECS"; kill "$p" 2>/dev/null || true; wait "$p" 2>/dev/null || true
}

case "$WHICH" in
  sdes) dial 700 ;;
  dtls) dial 701 ;;
  both) dial 700; sleep 3; dial 701 ;;
  *) echo "usage: $0 [sdes|dtls|both]" >&2; exit 1 ;;
esac
echo "[victim-call] done"

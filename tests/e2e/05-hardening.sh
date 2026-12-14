#!/usr/bin/env bash
# =============================================================================
# 05-hardening.sh — NEGATIVE / HARDENING test.
# "In the hardened posture, does the SAME attack now fail — and fail for the
#  RIGHT reason (not because a tool broke)?"
#
# The hardening surface today is the fullchain bastion: voiceops-firewall.sh
# (vulnerable: SSH open to the whole office LAN, which is what makes the pivot
# possible) vs voiceops-harden.sh (SSH restricted to a mgmt host, which closes
# it). We assert the two profiles differ in exactly that way.
#
# Static part: the harden script removes the office-LAN SSH accept that the
# vulnerable script grants; FORWARD stays dropped in both.
# VM part (RUN_VM=1, LAB_UP=1): apply harden, then prove the pivot SSH from
# office01 is refused, while the legitimate mgmt host still works.
# =============================================================================
MODULE_NAME="05-hardening"
. "$(dirname "${BASH_SOURCE[0]}")/lib-test.sh"
. "$REPO_ROOT/common/lib.sh"

VOPS="$REPO_ROOT/voiceops01/cloud-init-user-data.yaml"

if [ ! -f "$VOPS" ]; then
  skip "hardening/negative test" "voiceops01 absent (fullchain not merged yet)"
  cat <<'NOTE'
  When the fullchain track (PR #5) lands, this module asserts:
    - voiceops-firewall.sh (vulnerable): SSH accepted from the whole office LAN.
    - voiceops-harden.sh    (hardened):  SSH accepted only from the mgmt host.
    - FORWARD policy stays 'drop' in BOTH (the bastion never routes).
    - (VM) after harden, office01 -> bastion SSH is REFUSED; mgmt host still works.
NOTE
  module_summary; exit 0
fi

section "vulnerable vs hardened firewall profiles differ correctly"
grepf "vulnerable: SSH open to the whole office LAN" 'iifname "office0" tcp dport 22 accept' "$VOPS"
grepf "hardened: SSH restricted to a mgmt host"      'ip saddr $MGMT_HOST tcp dport 22 accept' "$VOPS"
grepf "mgmt host is NOT office01 (dedicated jump)"   "10.13.20.9" "$VOPS"
# FORWARD must be dropped in both profiles (bastion never routes office<->voice).
fwd_drops=$(grep -c 'chain forward.*policy drop' "$VOPS" || true)
if [ "${fwd_drops:-0}" -ge 2 ]; then ok "FORWARD policy=drop in both profiles ($fwd_drops)"
else no "FORWARD not dropped in both profiles" "found $fwd_drops 'forward ... policy drop' chains"; fi
grepf "bastion does not IP-forward" "ip_forward" "$VOPS"

section "the harden script closes what the vulnerable one opens"
# The office-LAN SSH accept appears in the vulnerable profile and must NOT be
# reproduced by the harden profile's ruleset.
if grep -A40 'voiceops-harden.sh' "$VOPS" | grep -q 'iifname "office0" tcp dport 22 accept'; then
  no "harden profile still accepts office-LAN SSH" "pivot would remain open"
else
  ok "harden profile no longer accepts office-LAN SSH"
fi

need_vm   # ---- proving the attack now fails needs the lab up -----------------

cat <<'RUNBOOK'

  Live negative test (QEMU host, fullchain lab up):

    # baseline (vulnerable): the pivot works
    ssh -i id_voiceops svcdeploy@10.13.20.40 true && echo "pivot OPEN (expected, vuln)"

    # apply the fix on the bastion, then retry from office01 — must be REFUSED
    ssh ... 'sudo /opt/ctf/voiceops-harden.sh'
    ssh -i id_voiceops svcdeploy@10.13.20.40 true ; echo "exit=$?  (expect non-zero: connection refused/timeout)"

    # the legitimate mgmt host (10.13.20.9) must STILL work
    ssh -i id_voiceops -o BindAddress=10.13.20.9 svcdeploy@10.13.20.40 true && echo "mgmt still OK"
RUNBOOK
skip "automated live negative asserts" "run on the QEMU host with the fullchain lab up + LAB_UP=1"

module_summary

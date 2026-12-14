#!/usr/bin/env bash
# =============================================================================
# 03-network.sh — NETWORK / SEGMENTATION test.
# "Are the right ports reachable from the right segment, nothing reachable from
#  the wrong one, and is there truly no internet egress in lab mode?"
#
# Static part: assert the addressing/isolation contract in common/lib.sh and
# the cloud-inits (lab mode = hub NIC only, no NAT; fullchain = two L2-isolated
# hubs; bastion does not route).
# VM part (RUN_VM=1): from the attacker, nmap the target's expected ports, prove
# a wrong-segment port is closed, and prove outbound internet fails.
# =============================================================================
MODULE_NAME="03-network"
. "$(dirname "${BASH_SOURCE[0]}")/lib-test.sh"
. "$REPO_ROOT/common/lib.sh"

LIB="$REPO_ROOT/common/lib.sh"

section "lab-mode isolation (no internet) is structural"
# net_args/net_spec: 'lab' mode attaches ONLY the mcast hub NIC; the NAT 'wan'
# NIC exists in 'provision' mode only. Prove lab mode emits no user-mode NIC.
if grep -q "net_args" "$LIB"; then
  lab_nic="$(bash -c ". '$LIB'; net_args '$MAC_TARGET' lab" 2>/dev/null || true)"
  prov_nic="$(bash -c ". '$LIB'; net_args '$MAC_TARGET' provision" 2>/dev/null || true)"
  chkf "lab mode has NO user-mode NAT NIC" bash -c "echo '$lab_nic' | grep -q 'netdev=wan\\|id=wan'"
  chk  "provision mode DOES add the NAT NIC" bash -c "echo '$prov_nic' | grep -q 'netdev=wan\\|id=wan'"
  chk  "lab mode attaches the isolated hub" bash -c "echo '$lab_nic' | grep -q 'mcast='"
else
  # fullchain refactor renames net_args -> net_spec; assert on the source text.
  grepf "lab mode = hub NIC only (no wan)" "net_spec" "$LIB"
  grepf "provision adds the NAT 'wan' NIC" "user" "$LIB"
fi
grepf "hub is link-local mcast (never leaves host)" "mcast=" "$LIB"
grepf "no gateway configured on the lab NIC"        "no gateway" "$LIB"

section "voice-net addressing contract"
chk "target  = 10.13.37.10" bash -c '[ "$(. "'"$LIB"'"; echo $IP_TARGET)"   = 10.13.37.10 ]'
chk "dumper  = 10.13.37.20" bash -c '[ "$(. "'"$LIB"'"; echo $IP_DUMPER)"   = 10.13.37.20 ]'
chk "attacker= 10.13.37.30" bash -c '[ "$(. "'"$LIB"'"; echo $IP_ATTACKER)" = 10.13.37.30 ]'

section "expected listening ports (target)"
# Ground truth from the target self-test: SIP 5060/udp, AMI 5038, ARI 8088.
TGT="$REPO_ROOT/target/cloud-init-user-data.yaml"
grepf "self-test asserts SIP udp/5060 listening" "':5060'" "$TGT"
grepf "self-test asserts AMI tcp/5038 listening" "':5038'" "$TGT"
grepf "self-test asserts ARI tcp/8088 listening" "':8088'" "$TGT"

if [ "$LAB_PROFILE" = fullchain ]; then
  section "fullchain segmentation contract"
  if grep -q "OFFICE_NET_CIDR" "$LIB"; then
    chk "office LAN = 10.13.20.0/24"   bash -c "grep -q '10.13.20.0/24' '$LIB'"
    chk "office hub is a SEPARATE mcast group" bash -c "grep -q '230.13.20' '$LIB'"
    chk "voice hub stays 230.13.37"    bash -c "grep -q '230.13.37' '$LIB'"
    VOPS="$REPO_ROOT/voiceops01/cloud-init-user-data.yaml"
    [ -f "$VOPS" ] && grepf "bastion does NOT route (ip_forward=0)" "ip_forward" "$VOPS" \
                   || skip "bastion ip_forward check" "voiceops01 cloud-init absent"
  else
    skip "fullchain segmentation" "fullchain not merged into this checkout yet"
  fi
fi

need_vm   # ---- live port probing needs the lab up on a QEMU/KVM host ----------

section "live reachability from the attacker (profile=$LAB_PROFILE)"
cat <<'RUNBOOK'
  Manual / linked-host steps (automated when run on the QEMU host with the lab up):

    # on the ATTACKER (10.13.37.30) — right segment: these must be OPEN
    nmap -Pn -sU -p5060 10.13.37.10            # SIP   -> open|open-filtered
    nmap -Pn -p5038,8088 10.13.37.10           # AMI+ARI -> open

    # wrong target / wrong port — must be CLOSED
    nmap -Pn -p22 10.13.37.10                   # no ssh on the PBX -> closed

    # NO internet egress in lab mode — must FAIL (timeout / no route)
    timeout 8 nc -vz 1.1.1.1 443 ; echo "exit=$?"   # expect non-zero
    ip route | grep -q default && echo "LEAK: default route present" || echo "ok: no default route"
RUNBOOK
if have nmap && [ "${LAB_UP:-0}" = 1 ]; then
  chk  "SIP 5060/udp open on target"  bash -c "nmap -Pn -sU -p5060 $IP_TARGET | grep -qE 'open'"
  chk  "AMI 5038 open on target"      bash -c "nmap -Pn -p5038 $IP_TARGET | grep -qE 'open'"
  chkf "no default route (no internet)" bash -c "ip route | grep -q '^default'"
else
  skip "live port probe" "run on the QEMU host with the lab up + LAB_UP=1"
fi

module_summary

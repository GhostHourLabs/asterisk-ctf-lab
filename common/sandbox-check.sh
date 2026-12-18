#!/usr/bin/env bash
# In-guest sandbox check, run by every VM's provisioning self-test.
# Source of truth: common/sandbox-check.sh (inlined by make_seed).
# Prints "sandbox <check>=ok|FAIL" lines; exits non-zero if any check fails.
ok=1
c() { local n="$1"; shift; if "$@" >/dev/null 2>&1; then echo "sandbox $n=ok"; else echo "sandbox $n=FAIL"; ok=0; fi; }
c firewall-unit-enabled systemctl is-enabled --quiet ctf-sandbox-firewall.service
c firewall-unit-active  systemctl is-active  --quiet ctf-sandbox-firewall.service
c ruleset-loaded        nft list table inet ctf_sandbox
for ch in input forward output; do
  c "policy-$ch-drop"   bash -c "nft list chain inet ctf_sandbox $ch | grep -q 'policy drop'"
done
# Only the lab segments may be reachable without a gateway; in lab mode
# (no provisioning NIC) there must be no default route at all.
if ! ip link show wan0 >/dev/null 2>&1; then
  c no-default-route    bash -c '! ip -4 route show default | grep -q .'
fi
[ "$ok" = 1 ]

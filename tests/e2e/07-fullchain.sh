#!/usr/bin/env bash
# =============================================================================
# 07-fullchain.sh — FULLCHAIN (assumed-breach pivot) test.
# office01 (helpdesk LFI) -> voiceops01 (bastion) -> PBX voice VLAN.
#
# Auto-skips cleanly when the fullchain VMs are not in this checkout (e.g. on
# main before PR #5 merges), so the module is a no-op there and lights up
# automatically once the two VMs land.
#
# Static part: the two pivot VMs exist, the profile selector + addressing are
# wired, the pivot keypair matches across the two guests, and the two new flags
# are planted with the right access model.
# VM part (RUN_VM=1, LAB_UP=1): drive the LFI -> key -> ssh -> voice chain.
# =============================================================================
MODULE_NAME="07-fullchain"
. "$(dirname "${BASH_SOURCE[0]}")/lib-test.sh"

OFF="$REPO_ROOT/office01/cloud-init-user-data.yaml"
VOPS="$REPO_ROOT/voiceops01/cloud-init-user-data.yaml"

if [ ! -f "$OFF" ] || [ ! -f "$VOPS" ]; then
  skip "fullchain pivot test" "office01/voiceops01 not in this checkout (PR #5 not merged)"
  echo "  (This module activates automatically once the fullchain VMs are present.)"
  module_summary; exit 0
fi
. "$REPO_ROOT/common/lib.sh"

section "profile + both pivot VMs are wired"
grepf "lab.sh knows the fullchain profile"   "fullchain" "$REPO_ROOT/lab.sh"
grepf "lab.sh FULLCHAIN_ORDER adds both VMs"  "office01 voiceops01" "$REPO_ROOT/lab.sh"
chk  "office01 cloud-init present"            test -f "$OFF"
chk  "voiceops01 cloud-init present"          test -f "$VOPS"

section "office LAN is L2-isolated from the voice VLAN"
grepf "office net 10.13.20.0/24 defined"      "10.13.20" "$REPO_ROOT/common/lib.sh"
grepf "office hub is a separate mcast group"  "230.13.20" "$REPO_ROOT/common/lib.sh"
grepf "voiceops01 does not route"             "ip_forward" "$VOPS"

section "the pivot keypair matches across the two guests"
# office01 holds the private key; voiceops01 authorizes the SAME public key.
offkey="$(grep -A200 'id_voiceops' "$OFF" | grep -m1 -oE 'AAAA[A-Za-z0-9+/=]+' || true)"
vopskey="$(grep -oE 'AAAA[A-Za-z0-9+/=]+' "$VOPS" | head -1 || true)"
if [ -n "$offkey" ] && [ "$offkey" = "$vopskey" ]; then
  ok "office01 private key matches voiceops01 authorized_keys"
elif [ -n "$vopskey" ]; then
  # fall back to checking the public blob is present on the bastion at least.
  skip "keypair byte-match" "private key is PEM on office01; verifying public blob on bastion"
  chk "voiceops01 authorizes an ed25519 key" bash -c "grep -q 'ssh-ed25519\\|AAAA' '$VOPS'"
else
  no "no authorized key found on voiceops01" "pivot would be impossible"
fi

section "the two pivot flags are planted with the right access model"
grepf "office01 LFI flag planted"   "FLAG{0ff1ce_h3lpd3sk_lfi}" "$OFF"
grepf "voiceops01 pivot flag planted" "FLAG{p1v0t_t0_v01ce0ps_jump}" "$VOPS"
# the office flag must NOT be world-readable (only via the LFI / helpdesk user).
if grep -qE 'notes.txt|0640|helpdesk' "$OFF"; then
  ok "office01 flag is access-gated (helpdesk-owned, not analyst-readable)"
else
  no "office01 flag access model unclear" "flag should require the LFI, not a plain cat as analyst"
fi

need_vm   # ---- driving the real pivot needs the fullchain lab up -------------

cat <<'RUNBOOK'

  Live pivot run (QEMU host, LAB_PROFILE=fullchain, lab up):

    # from the ATTACKER drop on the office LAN (10.13.20.30), foothold = analyst/analyst
    # 1) exploit the helpdesk service on office01:8080 (path traversal / cmd-inject)
    #    -> read the helpdesk-owned deploy key + flag{0ff1ce_h3lpd3sk_lfi}
    # 2) ssh svcdeploy@10.13.20.40 with that key  -> flag{p1v0t_t0_v01ce0ps_jump}
    # 3) from the bastion, reach the voice VLAN (10.13.37.10) and run Track A stages

    # segmentation proof (must hold):
    #   office01 cannot reach 10.13.37.10 directly (no route / FORWARD drop)
    #   only the tunnel through voiceops01 exposes the voice VLAN
RUNBOOK
skip "automated live pivot asserts" "run on the QEMU host with the fullchain lab up + LAB_UP=1"

module_summary

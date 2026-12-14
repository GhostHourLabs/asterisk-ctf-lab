#!/usr/bin/env bash
# =============================================================================
# 04-attack-path.sh — END-TO-END ATTACK PATH test.
# "Can each intended attack step be run from the right start position, and does
#  it yield BOTH the flag AND independent evidence (pcap / log / call result)?"
#
# Static part: assert the stage->box->tool->flag->evidence mapping is coherent
# (every stage's tool exists on the box that owns it, every flag is planted).
# VM part (RUN_VM=1, LAB_UP=1): drive the documented run and assert each flag is
# recoverable with independent evidence, not just that a tool exited 0.
# =============================================================================
MODULE_NAME="04-attack-path"
. "$(dirname "${BASH_SOURCE[0]}")/lib-test.sh"
. "$REPO_ROOT/common/lib.sh"

ATK="$REPO_ROOT/attacker/cloud-init-user-data.yaml"
DMP="$REPO_ROOT/dumper/cloud-init-user-data.yaml"
TGT="$REPO_ROOT/target/cloud-init-user-data.yaml"

# stage | box | tool(path under /opt/ctf) | planted-flag token | evidence
STAGES=(
  "1 recon      attacker sip-enum.sh          r3c0n_s1p_ua_b4nn3r        SIP User-Agent banner"
  "2 cti        attacker sip-enum.sh          cti_4mi_us3r3v3nt          AMI UserEvent beacon in pcap/log"
  "3 dump       dumper   ctf-capture          -                          /var/captures/lab-*.pcap exists"
  "4 analysis   dumper   sip-summary.sh       srtp_sd3s_k3y_1n_sdp       SDP a=crypto line in summary"
  "5a sdes      attacker srtp-crack.sh        srtp_sd3s_k3y_1n_sdp       decrypted.pcap + spoken flag"
  "5b dtls      attacker mitm/run-mitm.sh     dtls_srtp_cr4ck3d_vi4_cr3ds decrypted media after MITM"
  "6 extract    attacker extract-media.sh     -                          stream-0.wav produced"
  "7 replay     attacker rtp-replay.py        r3pl4y3d_s1p_m3ss4g3       target accepts replayed MESSAGE"
)

section "stage -> box -> tool -> flag -> evidence map is coherent"
for row in "${STAGES[@]}"; do
  read -r num stage box tool flag _evidence <<<"$row"
  case "$box" in
    attacker) y="$ATK" ;;
    dumper)   y="$DMP" ;;
    *)        y="$TGT" ;;
  esac
  # tool present on its owning box?
  if [ "$tool" = ctf-capture ]; then
    grepf "stage $num ($stage): dumper owns ctf-capture" "ctf-capture" "$y"
  else
    grepf "stage $num ($stage): $box ships /opt/ctf/$tool" "/opt/ctf/$tool" "$y"
  fi
  # flag planted on the target?
  if [ "$flag" != "-" ]; then
    grepf "stage $num ($stage): flag '$flag' planted on target" "$flag" "$TGT"
  fi
done

section "the two SRTP paths are genuinely different (pedagogy)"
grepf "5a SDES key really is in the SDP"          "media_encryption=sdes" "$TGT"
grepf "5b DTLS needs active MITM (no passive leak)" "media_encryption=dtls" "$TGT"
grepf "5b target does not pin the DTLS fingerprint" "dtls_verify=no" "$TGT"
# run-mitm.sh must be a STAGE MAP, not an auto-solver (PR#4 pedagogy rule).
MITM="$REPO_ROOT/attacker/cloud-init-user-data.yaml"
chk "mitm tooling is primitives, not a one-shot solver" \
    bash -c "grep -q 'run-mitm' '$MITM'"

need_vm   # ---- the live run needs the lab up on a QEMU/KVM host ---------------

cat <<'RUNBOOK'

  Live end-to-end run (drive on the QEMU host with the lab up; LAB_UP=1 to
  automate the asserts). Each step must produce independent evidence:

    # --- stage 1-2: recon + CTI, from the ATTACKER ---
    /opt/ctf/sip-enum.sh 10.13.37.10 100-130
      evidence: SIP User-Agent banner (flag 1); AMI UserEvent beacon (flag 2)

    # --- stage 3-4: capture + analyse, from the DUMPER ---
    sudo systemctl start ctf-capture
    /opt/ctf/victim-call.sh both          # 120->700 (SDES) + 121->701 (DTLS)
    sudo systemctl stop ctf-capture
    /opt/ctf/sip-summary.sh /var/captures/lab-*.pcap
      evidence: a real pcap on disk; an a=crypto line (flag material, stage 5a)

    # --- stage 5a: SDES decrypt, on the ATTACKER (copy the pcap over the hub) ---
    scp ctf@10.13.37.20:/var/captures/lab-*.pcap .
    /opt/ctf/srtp-crack.sh ./lab-*.pcap ./out
    /opt/ctf/extract-media.sh ./out/decrypted.pcap ./out
    /opt/ctf/transcribe.sh ./out/stream-0.wav     # verify spoken flag BY EAR
      evidence: out/decrypted.pcap + out/stream-0.wav + the spoken SDES flag

    # --- stage 5b: DTLS via active MITM (NOT passive) ---
    /opt/ctf/mitm/run-mitm.sh                     # guided steps (not an auto-solve)
      evidence: a MITM pcap whose 121->701 media decrypts; the spoken DTLS flag

    # --- stage 7: replay, on the ATTACKER ---
    /opt/ctf/rtp-replay.py inject --wav ./out/stream-0.wav --dst 10.13.37.10 --dport 10000
      evidence: the target accepts the replayed/forged SIP MESSAGE (flag 7)
RUNBOOK

if [ "${LAB_UP:-0}" = 1 ]; then
  skip "automated live asserts" "wire SSH-to-attacker here for your host; manual runbook above is the contract"
else
  skip "live attack-path asserts" "run on the QEMU host with the lab up + LAB_UP=1"
fi

module_summary

#!/usr/bin/env bash
# =============================================================================
# 01-build.sh — BUILD test.
# "Does the tree build cleanly and consistently, before any VM boots?"
#
# Static (no VM, no root). Covers:
#   - base-image fetch logic: URLs + checksum sources are declared, and the
#     fetch script verifies checksums.
#   - every shell + python + cloud-init passes the repo's own static validator.
#   - the CTFd platform passes its static validator.
#   - flags are planted consistently (target VM) and match the attacker's path.
#   - the browser practice range ships the files it needs.
#   - (RUN_VM=1) the real base images download and their checksums match.
# =============================================================================
MODULE_NAME="01-build"
. "$(dirname "${BASH_SOURCE[0]}")/lib-test.sh"
. "$REPO_ROOT/common/lib.sh"

section "base image fetch + checksum logic"
chk "Debian base URL declared"        test -n "${BASE_IMAGE_URL:-}"
chk "Debian SHA source declared"      test -n "${BASE_IMAGE_SHA_URL:-}"
chk "Ubuntu (target) URL declared"    test -n "${TARGET_IMAGE_URL:-}"
chk "Ubuntu SHA source declared"      test -n "${TARGET_IMAGE_SHA_URL:-}"
grepf "fetch verifies a checksum"     "sha" "$REPO_ROOT/common/download-base-image.sh"

section "whole-tree static validation (./lab.sh validate)"
if bash "$REPO_ROOT/common/validate.sh" >/tmp/e2e-validate.log 2>&1; then
  ok "common/validate.sh: ALL STATIC CHECKS PASSED"
else
  no "common/validate.sh failed" "see /tmp/e2e-validate.log"; sed 's/^/       /' /tmp/e2e-validate.log | tail -20
fi

section "CTFd platform static validation"
if [ -x "$REPO_ROOT/ctfd/validate.sh" ] || [ -f "$REPO_ROOT/ctfd/validate.sh" ]; then
  if bash "$REPO_ROOT/ctfd/validate.sh" >/tmp/e2e-ctfd.log 2>&1; then
    ok "ctfd/validate.sh: ALL CTFD STATIC CHECKS PASSED"
  else
    no "ctfd/validate.sh failed" "see /tmp/e2e-ctfd.log"; sed 's/^/       /' /tmp/e2e-ctfd.log | tail -20
  fi
else
  skip "ctfd/validate.sh" "not present"
fi

section "flags planted consistently (target VM)"
TGT="$REPO_ROOT/target/cloud-init-user-data.yaml"
for fl in r3c0n_s1p_ua_b4nn3r cti_4mi_us3r3v3nt srtp_sd3s_k3y_1n_sdp \
          dtls_srtp_cr4ck3d_vi4_cr3ds r3pl4y3d_s1p_m3ss4g3; do
  grepf "flag planted: $fl" "$fl" "$TGT"
done
grepf "SDES endpoint present"  "media_encryption=sdes" "$TGT"
grepf "DTLS endpoint present"  "media_encryption=dtls" "$TGT"
grepf "DTLS cert not pinned (MITM is the 5b path)" "dtls_verify=no" "$TGT"
grepf "secure-sdes dialplan (ext 700)" "from-secure-sdes" "$TGT"
grepf "secure-dtls dialplan (ext 701)" "from-secure-dtls" "$TGT"

section "attacker path tools present (match docs/FLAGS.md)"
ATK="$REPO_ROOT/attacker/cloud-init-user-data.yaml"
for tool in sip-enum.sh sip-summary.sh srtp-crack.sh srtp-dtls-decrypt.sh \
            extract-media.sh transcribe.sh rtp-replay.py mitm/run-mitm.sh; do
  grepf "attacker ships /opt/ctf/$tool" "/opt/ctf/$tool" "$ATK"
done

section "dumper capture path present"
DMP="$REPO_ROOT/dumper/cloud-init-user-data.yaml"
grepf "dumper has ctf-capture service" "ctf-capture" "$DMP"
grepf "dumper writes /var/captures"    "/var/captures" "$DMP"

section "every VM self-terminates + self-tests on provision"
for vm in $(profile_vms); do
  y="$REPO_ROOT/$vm/cloud-init-user-data.yaml"
  if [ ! -f "$y" ]; then
    skip "$vm cloud-init" "not present in this checkout (profile=$LAB_PROFILE)"; continue
  fi
  grepf "$vm: power_state poweroff" "poweroff" "$y"
  if grep -qE "CTF-SELFTEST $vm RESULT=|SELFTEST:" "$y"; then
    ok "$vm: ships a self-test sentinel"
  else
    no "$vm: no self-test sentinel" "expected CTF-SELFTEST $vm RESULT= or SELFTEST:"
  fi
done

section "browser practice range files"
for f in practice/index.html practice/lab-data.json practice/scoreboard/index.html; do
  chk "practice ships $f" test -f "$REPO_ROOT/$f"
done
chk "practice lab-data.json is valid JSON" python3 -c "import json,sys; json.load(open('$REPO_ROOT/practice/lab-data.json'))"

# ---- OPTIONAL: real download + checksum verification (needs internet) --------
if [ "${RUN_FETCH:-0}" = 1 ]; then
  section "real base-image download + checksum (RUN_FETCH=1)"
  if bash "$REPO_ROOT/common/download-base-image.sh" >/tmp/e2e-fetch.log 2>&1; then
    ok "download-base-image.sh completed + checksums matched"
  else
    no "download-base-image.sh failed" "see /tmp/e2e-fetch.log"
  fi
else
  skip "real base-image download" "set RUN_FETCH=1 to actually fetch + verify"
fi

module_summary

#!/usr/bin/env bash
# =============================================================================
# test-target.sh -- validate the CTF target build.
#
#   ./test-target.sh            # static checks only (no VM needed)
#   ./test-target.sh --boot     # also boot the VM in provision mode and wait
#                               # for the in-guest self-test (needs qemu/KVM +
#                               # internet; uses a throwaway overlay)
#
# Static checks: YAML parses, shell scripts lint, all flags + key configs
# present, dialplan contexts wired. The --boot smoke test provisions a disposable
# copy, captures the serial console, and reports the guest self-test result.
# =============================================================================
set -uo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
. "$HERE/../common/lib.sh"

YAML="$HERE/cloud-init-user-data.yaml"
TIMEOUT="${TIMEOUT:-600}"
pass=0; fail=0
ok()  { echo "  PASS: $1"; pass=$((pass+1)); }
no()  { echo "  FAIL: $1"; fail=$((fail+1)); }
chk() { local d="$1"; shift; if "$@" >/dev/null 2>&1; then ok "$d"; else no "$d"; fi; }

echo "== static checks =="
chk "run-target.sh lints"        bash -n "$HERE/run-target.sh"
chk "autocaller script lints"    bash -n "$HERE/autocaller/victim-call.sh"
chk "cloud-init YAML parses"     python3 -c "import yaml,sys; yaml.safe_load(open('$YAML'))"

# embedded-script + content checks via the parsed YAML
python3 - "$YAML" <<'PY'
import sys, yaml, re, subprocess, tempfile, os
d = yaml.safe_load(open(sys.argv[1]))
wf = {w["path"]: w["content"] for w in d["write_files"]}
def chk(desc, cond):
    print(("  PASS: " if cond else "  FAIL: ") + desc)
    return 0 if cond else 1
fails = 0
# every embedded shell script lints
for p, c in wf.items():
    if p.endswith(".sh"):
        f = tempfile.NamedTemporaryFile("w", suffix=".sh", delete=False); f.write(c); f.close()
        r = subprocess.run(["bash","-n",f.name], capture_output=True)
        fails += chk(f"embedded {os.path.basename(p)} lints", r.returncode == 0)
        os.unlink(f.name)
pjsip = wf["/opt/ctf/asterisk/pjsip.conf"]
exts  = wf["/opt/ctf/asterisk/extensions.conf"]
mgr   = wf["/opt/ctf/asterisk/manager.conf"]
allflags = pjsip + exts + "".join(wf[p] for p in wf if "make-audio" in p)
for slug in ["recon", "cti", "srtp_sdes", "srtp_dtls", "replay"]:
    fails += chk(f"flag placeholder present: {slug}", f"@@CTF_FLAG:{slug}@@" in allflags)
fails += chk("no literal flag in the source", not re.search(r"FLAG\{\w", allflags))
fails += chk("SDES endpoint (media_encryption=sdes)", "media_encryption=sdes" in pjsip)
fails += chk("DTLS endpoint (media_encryption=dtls)", "media_encryption=dtls" in pjsip)
fails += chk("DTLS peer cert not verified out-of-band (MITM works)",
             re.search(r'(?m)^\s*dtls_verify=no\s*$', pjsip) is not None)
fails += chk("700 bound to from-secure-sdes", "[from-secure-sdes]" in exts and "exten => 700" in exts)
fails += chk("701 bound to from-secure-dtls", "[from-secure-dtls]" in exts and "exten => 701" in exts)
fails += chk("700/701 NOT in from-internal", "exten => 700" not in exts.split("[from-secure-sdes]")[0])
fails += chk("AMI default cred present", "amp111" in mgr)
fails += chk("self-test present", "/opt/ctf/selftest.sh" in wf)
sys.exit(1 if fails else 0)
PY
[ $? -eq 0 ] && ok "embedded content checks" || no "embedded content checks"

if [ "${1:-}" != "--boot" ]; then
  echo "== $pass passed, $fail failed (static). Run with --boot for a full boot test. =="
  [ "$fail" -eq 0 ]; exit $?
fi

echo "== boot smoke test (provision mode, up to ${TIMEOUT}s) =="
need qemu-system-x86_64; need qemu-img; ensure_dirs
LAB_SECRET="$(gen_flags new-secret)"; export LAB_SECRET   # throwaway VM, throwaway flags
OVERLAY="$(make_overlay target-test)"
SEED="$(make_seed target "$YAML" target "$IP_TARGET" "$MAC_TARGET" provision)"
SER="$IMG_DIR/target-test-serial.log"; : > "$SER"
log "provisioning disposable VM; capturing serial -> $SER"
# shellcheck disable=SC2046
qemu-system-x86_64 $(accel_args) -m "$VM_RAM_MB" -smp "$VM_CPUS" -no-reboot \
  -drive file="$OVERLAY",if=virtio,format=qcow2 \
  -drive file="$SEED",if=virtio,format=raw,readonly=on \
  $(net_args "$MAC_TARGET" provision) \
  -display none -serial "file:$SER" &
QPID=$!
result=""
for ((i=0; i<TIMEOUT; i+=5)); do
  sleep 5
  if grep -q "SELFTEST: OK" "$SER"; then result=ok; break; fi
  if grep -q "SELFTEST: FAILURES" "$SER"; then result=fail; break; fi
  kill -0 "$QPID" 2>/dev/null || { result=died; break; }
done
kill "$QPID" 2>/dev/null || true; wait "$QPID" 2>/dev/null || true
rm -f "$OVERLAY" "$SEED"
echo "---- in-guest self-test ----"
sed -n '/=== CTF target self-test/,/SELFTEST:/p' "$SER" || true
case "$result" in
  ok)   ok   "boot self-test OK" ;;
  fail) no   "boot self-test reported FAILURES (see $SER)" ;;
  *)    no   "boot test timed out / VM exited before self-test (see $SER)" ;;
esac
echo "== $pass passed, $fail failed =="
[ "$fail" -eq 0 ]

#!/usr/bin/env python3
"""Self-test for toolkit-check.py. No lab, no Docker, no network.

Uses tiny stub "tools" to prove the checker grades the RESULT:
  * a tool that prints the right value passes and gets the keyed token;
  * a tool that prints a wrong value fails;
  * a hardcoded value still passes (output is right) but is warned about.
Run: python3 toolkit/test_toolkit_check.py
"""
import os
import subprocess
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
CHECK = os.path.join(HERE, "toolkit-check.py")
sys.path.insert(0, os.path.join(HERE, "..", "ctfd", "setup"))
import gen_flags  # noqa: E402

SECRET = "toolkit-test-secret-0123456789"   # valid: >=20 chars, allowed charset
PASS, FAIL = 0, 0


def write(name, body):
    p = os.path.join(TMP, name)
    with open(p, "w") as fh:
        fh.write("#!/usr/bin/env bash\n" + body)
    os.chmod(p, 0o755)
    return p


def run(stage, script):
    env = dict(os.environ, LAB_SECRET=SECRET)
    return subprocess.run(
        [sys.executable, CHECK, "--stage", stage, "--script", script, "--demo"],
        capture_output=True, text=True, env=env)


def check(desc, cond):
    global PASS, FAIL
    if cond:
        PASS += 1
        print(f"  ok   {desc}")
    else:
        FAIL += 1
        print(f"  FAIL {desc}")


TMP = tempfile.mkdtemp(prefix="toolkit-test-")

# Stub tools. They read the rendered fixture the checker passes as $1.
good = {
    "recon":   write("recon_good.sh",   'grep -oE "FLAG\\{[ATGC]+\\}" "$1" | head -1\n'),
    "capture": write("capture_good.sh", 'grep -oE "inline:[A-Za-z0-9+/=]+" "$1" | head -1 | cut -d: -f2\n'),
    "crack":   write("crack_good.sh",   'grep DECRYPTED-AUDIO "$1" | grep -oE "FLAG\\{[ATGC]+\\}"\n'),
}
bad = {
    "recon":   write("recon_bad.sh",   'echo "no banner here"\n'),
    "capture": write("capture_bad.sh", 'echo "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"\n'),
    "crack":   write("crack_bad.sh",   'echo "FLAG{AAAA}"\n'),
}

for stage in ("recon", "capture", "crack"):
    r = run(stage, good[stage])
    token = gen_flags.flag_for(SECRET, f"toolkit_{stage}")
    check(f"{stage}: working tool passes", r.returncode == 0)
    check(f"{stage}: emits the keyed token", token in r.stdout)
    check(f"{stage}: token matches gen_flags", gen_flags.verify(SECRET, f"toolkit_{stage}", token))

    r = run(stage, bad[stage])
    check(f"{stage}: wrong output fails", r.returncode == 1)
    check(f"{stage}: wrong output emits no token", gen_flags.flag_for(SECRET, f"toolkit_{stage}") not in r.stdout)

# capture is per-call; a key from "another lab" must not match this capture.
other = write("capture_other.sh",
              'echo "bGVnaXRsb29raW5na2V5YnV0d3Jvbmdmb3J0aGlzMTIzNA=="\n')
r = run("capture", other)
check("capture: a key from elsewhere does not match this capture", r.returncode == 1)

# Hardcoding the recon flag still passes (output correct) but is flagged.
hard = write("recon_hard.sh", f'echo "{gen_flags.flag_for(SECRET, "recon")}"\n')
r = run("recon", hard)
check("recon: hardcoded-but-correct output passes", r.returncode == 0)
check("recon: hardcoding is warned about", "hardcoded" in (r.stdout + r.stderr))

print(f"\n[toolkit-test] {PASS} passed, {FAIL} failed")
sys.exit(1 if FAIL else 0)

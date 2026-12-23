#!/usr/bin/env python3
"""
Checker for the "Build your toolkit" track.

Students write their own small attack scripts (recon.sh, capture.sh, crack.sh)
instead of being handed finished ones. This checker RUNS a student's script and
grades the RESULT it produces — never the code — so any working tool counts and
there is no single "correct" solution. When the result is right it prints the
flag to submit on the scoreboard.

  toolkit-check.py --stage recon   --script recon.sh   --pcap capture.pcap
  toolkit-check.py --stage capture --script capture.sh --pcap capture.pcap
  toolkit-check.py --stage crack   --script crack.sh   --pcap capture.pcap

  toolkit-check.py --stage recon --script recon.sh --demo     # offline self-test

How a result is graded (output only, so multiple valid solutions pass):
  recon    your tool's stdout must contain the PBX's service-banner flag.
  capture  your tool's stdout must contain the SDES master key that was
           negotiated in THIS capture's signaling. The checker recovers the
           ground-truth key from the same capture and compares — so a key copied
           from a writeup or another lab (an AI cannot know a per-call key) fails.
  crack    your tool's stdout must contain the flag spoken in the encrypted call,
           written as FLAG{...} or spelled phonetically (alpha/tango/golf/charlie).

The flag the checker emits on success is keyed to the lab secret
(HMAC-SHA256(LAB_SECRET, "toolkit_<stage>"), via gen_flags.py), exactly like the
planted flags. It is per-instance and only exists once your tool actually works,
so it cannot be pasted from anyone — or any model — who did not run the attack on
*this* lab. See docs/ANTI-AI.md.

Run it on the attacker or dumper VM, where tshark and the SRTP tools live. The
live stages (--pcap) need tshark; --demo needs only python3.
"""
import argparse
import os
import re
import subprocess
import sys
import tempfile

# Keep in sync with the toolkit challenges in ctfd/setup/challenges.yaml
# (track: toolkit). common/validate_ci.py asserts the two agree.
TOOLKIT_SLUGS = ("toolkit_recon", "toolkit_capture", "toolkit_crack")
STAGE_SLUG = {"recon": "toolkit_recon", "capture": "toolkit_capture", "crack": "toolkit_crack"}

# A fixed, long-enough secret for --demo so a practice token can be derived
# without the real lab secret. Demo tokens never score on a real scoreboard.
DEMO_SECRET = "DEMO-TOOLKIT-PRACTICE-SECRET-000"

HERE = os.path.dirname(os.path.abspath(__file__))
# gen_flags.py is the single flag implementation, shared with the VM build and
# the scoreboard loader.
sys.path.insert(0, os.path.join(HERE, "..", "ctfd", "setup"))
import gen_flags  # noqa: E402

PHONETIC = {"alpha": "A", "tango": "T", "golf": "G", "charlie": "C"}
INLINE_RE = re.compile(r"inline:([A-Za-z0-9+/]{40,})(?:[|=]|\b)")
FLAG_RE = re.compile(r"FLAG\{([ATGC]{4,})\}", re.I)


def info(msg):
    print(f"[toolkit] {msg}")


def resolve_secret(demo):
    """The live token must match the scoreboard, so use the lab secret; in demo
    fall back to a fixed practice secret."""
    secret = os.environ.get("LAB_SECRET", "")
    if not secret:
        env = os.path.join(HERE, "..", ".env")
        if os.path.isfile(env):
            with open(env) as fh:
                for line in fh:
                    if line.startswith("LAB_SECRET="):
                        secret = line.split("=", 1)[1].strip()
    if not secret and demo:
        return DEMO_SECRET, True
    try:
        gen_flags.check_secret(secret)
    except ValueError as e:
        sys.exit(f"[toolkit] {e}\n[toolkit] Run this where the lab secret is set "
                 "(the lab host/attacker), or add --demo to practice offline.")
    return secret, False


def run_script(script, args, workdir):
    """Execute the student's script and capture its stdout. The script is the
    student's own; it runs with a clean cwd and a time limit."""
    if not os.path.isfile(script):
        sys.exit(f"[toolkit] no such script: {script}")
    env = {"PATH": os.environ.get("PATH", "/usr/bin:/bin"),
           "HOME": workdir, "LANG": "C", "LC_ALL": "C"}
    try:
        p = subprocess.run(["bash", script, *args], cwd=workdir, env=env,
                           capture_output=True, text=True, timeout=180)
    except subprocess.TimeoutExpired:
        info("your script ran longer than 180s and was stopped.")
        return "", "timeout", 124
    return p.stdout, p.stderr, p.returncode


def dna_of(text):
    """Pull the DNA strand out of either FLAG{...} or a phonetic spelling."""
    m = FLAG_RE.search(text)
    if m:
        return m.group(1).upper()
    words = re.findall(r"[a-zA-Z]+", text.lower())
    return "".join(PHONETIC[w] for w in words if w in PHONETIC)


def demo_input(secret):
    """Render the placeholder fixture with the active secret into a temp file so
    the recovered value is per-secret (never committed to the repo)."""
    src = os.path.join(HERE, "fixtures", "demo-signaling.txt")
    with open(src) as fh:
        rendered = gen_flags.render(fh.read(), secret)
    fd, path = tempfile.mkstemp(suffix=".capture", prefix="toolkit-demo-")
    with os.fdopen(fd, "w") as fh:
        fh.write(rendered)
    return path


def truth_sdes_key(pcap, demo):
    """Recover the ground-truth SDES master key from the input itself (not from a
    stored answer), so the student must derive it from THIS capture."""
    if demo:
        with open(pcap) as fh:
            m = INLINE_RE.search(fh.read())
        return m.group(1) if m else None
    # live: read it out of the signaling with tshark, the same source the
    # student's tool must read.
    try:
        out = subprocess.run(
            ["tshark", "-r", pcap, "-Y", "sdp", "-V"],
            capture_output=True, text=True, timeout=120).stdout
    except FileNotFoundError:
        sys.exit("[toolkit] tshark not found. Run this on the attacker or dumper VM.")
    except subprocess.TimeoutExpired:
        out = ""
    m = INLINE_RE.search(out)
    return m.group(1) if m else None


def grade(stage, stdout, secret, pcap, demo):
    """Return (passed, message). Grades output only."""
    if stage == "recon":
        want = gen_flags.flag_for(secret, "recon")
        if want in stdout or dna_of(want) and dna_of(want) == dna_of(stdout):
            return True, "your tool recovered the PBX service banner."
        return False, ("the service-banner flag was not in your tool's output. "
                       "Your tool must read the capture and PRINT the value it "
                       "finds. See skeletons/01-recon.sh and `man tshark`.")
    if stage == "capture":
        key = truth_sdes_key(pcap, demo)
        if not key:
            sys.exit("[toolkit] no SDES key is present in this capture — is it a "
                     "capture of the 'secure SDES' call? (the easy encrypted one)")
        if key in stdout:
            return True, "your tool recovered the SDES master key from the signaling."
        return False, ("the SDES master key for THIS capture was not in your "
                       "output. It is carried in one SDP attribute, in the clear. "
                       "Print exactly that value. See skeletons/02-capture.sh.")
    if stage == "crack":
        want = dna_of(gen_flags.flag_for(secret, "srtp_sdes"))
        if want and want in dna_of(stdout):
            return True, "your tool decrypted the call and surfaced the spoken flag."
        return False, ("the flag spoken in the call was not in your output. Turn "
                       "the capture into the decrypted audio and print the flag "
                       "(FLAG{...} or alpha/tango/golf/charlie). See "
                       "skeletons/03-crack.sh.")
    sys.exit(f"[toolkit] unknown stage: {stage}")


def warn_hardcoded(stage, script, secret):
    """Soft warning: on a graded lab the flag differs per instance, so a value
    baked into the script will not score there."""
    if stage == "capture":
        return  # the key is per-call random; hardcoding cannot survive anyway
    want = gen_flags.flag_for(secret, "recon" if stage == "recon" else "srtp_sdes")
    try:
        with open(script) as fh:
            body = fh.read()
    except OSError:
        return
    if want in body or (dna_of(want) and dna_of(want) in dna_of(body)):
        info("note: the flag appears literally in your script. That passes here, "
             "but on a graded lab every instance has a different flag, so a "
             "hardcoded value will not score — derive it from the capture.")


def main():
    ap = argparse.ArgumentParser(description="Grade a student-written toolkit script by its output.")
    ap.add_argument("--stage", required=True, choices=["recon", "capture", "crack"])
    ap.add_argument("--script", required=True, help="your script (e.g. recon.sh)")
    ap.add_argument("--pcap", help="a capture from your lab (live grading)")
    ap.add_argument("--demo", action="store_true", help="offline self-test with the bundled fixture")
    args = ap.parse_args()

    secret, is_demo = resolve_secret(args.demo)
    workdir = tempfile.mkdtemp(prefix="toolkit-run-")

    if args.demo:
        if args.pcap:
            sys.exit("[toolkit] use --pcap for live grading or --demo for the offline self-test, not both.")
        pcap = demo_input(secret)
    else:
        if not args.pcap:
            sys.exit("[toolkit] --pcap <your-capture> is required for live grading (or use --demo).")
        pcap = args.pcap

    info(f"stage={args.stage} script={os.path.basename(args.script)}"
         + ("  [demo/practice]" if is_demo else ""))
    info("running your script (it grades the output, not your code) ...")
    stdout, stderr, rc = run_script(args.script, [pcap], workdir)
    print("--- your script output " + "-" * 32)
    sys.stdout.write(stdout if stdout.endswith("\n") or not stdout else stdout + "\n")
    print("-" * 56)
    if rc != 0:
        info(f"(your script exited {rc}; stderr: {stderr.strip()[:300]})")

    passed, msg = grade(args.stage, stdout, secret, pcap, args.demo)
    if passed:
        warn_hardcoded(args.stage, args.script, secret)
        token = gen_flags.flag_for(secret, STAGE_SLUG[args.stage])
        print()
        info(f"PASS — {msg}")
        if is_demo:
            info("This is a PRACTICE token (demo secret); it does not score on the real scoreboard:")
        else:
            info("Submit this flag on the scoreboard (Build your toolkit):")
        print(token)
        return 0
    print()
    info(f"FAIL — {msg}")
    return 1


if __name__ == "__main__":
    sys.exit(main())

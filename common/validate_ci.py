#!/usr/bin/env python3
"""Validate cloud-init YAML files and their embedded scripts. No VM needed.

For each cloud-init-user-data.yaml under ROOT:
  - the file parses as YAML and starts with the #cloud-config tag
  - every write_files entry decodes
  - embedded .py pass ast.parse; embedded .sh pass `bash -n`
  - `#@ctf-include common/<file>` lines are expanded exactly as make_seed does
  - every VM carries the sandbox firewall (nftables pkg, ruleset, unit, check,
    enabled as the FIRST runcmd step, sandbox check in the self-test)
that no flag value is committed and the target plants exactly the flags CTFd
scores, and that common/lib.sh keeps lab mode isolated (loopback-pinned socket hub;
no user/tap/bridge networking outside the one-off provision NIC).
Exit non-zero on any failure.
"""
import ast, glob, os, re, subprocess, sys, tempfile
try:
    import yaml
except ImportError:
    sys.exit("PyYAML missing: pip install pyyaml (or apt install python3-yaml)")

root = sys.argv[1] if len(sys.argv) > 1 else "."
rc = 0

def check_sh(text):
    with tempfile.NamedTemporaryFile("w", suffix=".sh", delete=False) as t:
        t.write(text); p = t.name
    try:
        r = subprocess.run(["bash", "-n", p], capture_output=True, text=True)
        return r.returncode == 0, r.stderr.strip()
    finally:
        os.unlink(p)

INC = re.compile(r"^( *)#@ctf-include (\S+)$")

def expand(raw, rel):
    """Mirror of expand_includes() in common/lib.sh."""
    global rc
    out = []
    for line in raw.split("\n"):
        m = INC.match(line)
        if not m:
            out.append(line); continue
        ind, inc = m.groups()
        path = os.path.join(root, inc)
        if not re.fullmatch(r"common/[A-Za-z0-9._-]+", inc) or not os.path.isfile(path):
            print(f"  FAIL {rel}: bad include {inc}"); rc = 1; continue
        with open(path) as fh:
            out += [(ind + l) if l else "" for l in fh.read().rstrip("\n").split("\n")]
    return "\n".join(out)

SANDBOX_FILES = {
    "/etc/ctf/sandbox.nft": "common/guest-firewall.nft",
    "/etc/systemd/system/ctf-sandbox-firewall.service": "common/ctf-sandbox-firewall.service",
    "/opt/ctf/sandbox-check.sh": "common/sandbox-check.sh",
}

def check_sandbox(rel, raw, d):
    global rc
    def fail(msg):
        global rc
        print(f"  FAIL {rel}: sandbox: {msg}"); rc = 1
    if "nftables" not in (d.get("packages") or []):
        fail("'nftables' not in packages")
    for path, inc in SANDBOX_FILES.items():
        if f"#@ctf-include {inc}" not in raw:
            fail(f"{path} must be '#@ctf-include {inc}'")
    first = (d.get("runcmd") or [None])[0]
    if "enable --now ctf-sandbox-firewall.service" not in str(first):
        fail("first runcmd step must enable ctf-sandbox-firewall.service")
    st = [w.get("content", "") for w in (d.get("write_files") or []) if w.get("path") == "/opt/ctf/selftest.sh"]
    if not st or "/opt/ctf/sandbox-check.sh" not in st[0]:
        fail("selftest.sh must run /opt/ctf/sandbox-check.sh")

def check_isolation():
    """Lab-mode QEMU networking must be loopback-pinned socket mcast only."""
    global rc
    lib = open(os.path.join(root, "common", "lib.sh")).read()
    def fail(msg):
        global rc
        print(f"  FAIL common/lib.sh: isolation: {msg}"); rc = 1
    if not re.search(r'^LAB_MCAST_LOCALADDR="127\.0\.0\.1"$', lib, re.M):
        fail('LAB_MCAST_LOCALADDR must be "127.0.0.1" (else the hub leaks onto the host LAN)')
    for m in re.finditer(r"mcast=[^ \"']*", lib):
        if "localaddr=${LAB_MCAST_LOCALADDR}" not in m.group(0) and "localaddr=" not in m.group(0):
            fail(f"socket hub without localaddr: {m.group(0)}")
    for n, line in enumerate(lib.split("\n"), 1):
        code = line.split("#", 1)[0]
        if re.search(r"-netdev\s+(user|tap|bridge|vde|l2tpv3|stream)\b|-nic\b|\bnetdev=user", code) \
           and not code.lstrip().startswith("provision)"):
            fail(f"line {n}: host-reaching netdev outside the provision branch: {line.strip()}")
    if any("-daemonize" in l.split("#", 1)[0] for l in lib.split("\n")):
        fail("launch_bg must not use -daemonize (incompatible with -sandbox)")
    if "hardening_args" not in lib or "elevateprivileges=deny" not in lib:
        fail("QEMU seccomp sandbox (-sandbox ...) missing")
    # Every per-VM run script must go through lib.sh's launch helpers.
    for rs in glob.glob(os.path.join(root, "*", "run-*.sh")):
        txt = open(rs).read()
        if re.search(r"qemu-system|-netdev|-nic\b", txt):
            print(f"  FAIL {os.path.relpath(rs, root)}: calls QEMU directly; use launch/launch_bg"); rc = 1
    if rc == 0:
        print("  ok   lab-mode isolation: loopback-pinned hub, no user/tap/bridge, seccomp on")

def check_flags():
    """Only placeholders in the sources; both sides must use the same slugs."""
    global rc
    ok = True
    literal = re.compile(r"FLAG\{(?!__redacted__)\w{6,}\}")
    # practice/ is the unscored browser demo: its flags are public by nature.
    skip = {".git", ".venv", "practice", "images", "run"}
    for base, dirs, files in os.walk(root):
        dirs[:] = [x for x in dirs if x not in skip]
        for name in files:
            path = os.path.join(base, name)
            with open(path, errors="ignore") as fh:
                for n, line in enumerate(fh, 1):
                    if literal.search(line):
                        print(f"  FAIL {os.path.relpath(path, root)}:{n}: literal flag committed"); rc = 1; ok = False
    def slugs(rel):
        with open(os.path.join(root, rel)) as fh:
            return set(re.findall(r"@@CTF_FLAG:([a-z0-9_]+)@@", fh.read()))
    planted = slugs("target/cloud-init-user-data.yaml")
    scored = slugs("ctfd/setup/challenges.yaml")
    # The "Build your toolkit" track (track: toolkit in challenges.yaml) is scored
    # but NOT planted on the target VM — its flags are emitted by the local checker
    # (toolkit/toolkit-check.py) when a student's script produces the right result.
    # So those slugs are exempt from the planted==scored rule, but they must match
    # the checker's declared set, and the checker must stay the single authority.
    cpath = os.path.join(root, "ctfd", "setup", "challenges.yaml")
    toolkit_scored = set()
    try:
        cfg = yaml.safe_load(open(cpath))
        for ch in (cfg.get("challenges") or []):
            if ch.get("track") == "toolkit" and ch.get("slug"):
                toolkit_scored.add(ch["slug"])
    except Exception as e:
        print(f"  FAIL flags: cannot read challenges.yaml track info: {e}"); rc = 1; ok = False
    checker = os.path.join(root, "toolkit", "toolkit-check.py")
    if toolkit_scored:
        if not os.path.isfile(checker):
            print("  FAIL flags: toolkit challenges exist but toolkit/toolkit-check.py is missing"); rc = 1; ok = False
        else:
            declared = set(re.findall(r'"(toolkit_[a-z]+)"', open(checker).read()))
            if declared != toolkit_scored:
                print(f"  FAIL flags: toolkit checker slugs {sorted(declared)} != scored {sorted(toolkit_scored)}"); rc = 1; ok = False
    if (scored - toolkit_scored) != planted or not planted:
        print(f"  FAIL flags: planted {sorted(planted)} != scored-minus-toolkit {sorted(scored - toolkit_scored)}"); rc = 1; ok = False
    if ok:
        extra = f" (+{len(toolkit_scored)} checker-emitted toolkit)" if toolkit_scored else ""
        print(f"  ok   flags: no literal values; {len(planted)} placeholders planted and scored{extra}")

check_isolation()
check_flags()

for f in sorted(glob.glob(os.path.join(root, "**", "cloud-init-user-data.yaml"), recursive=True)):
    rel = os.path.relpath(f, root)
    with open(f) as fh:
        first = fh.readline()
        fh.seek(0)
        unexpanded = fh.read()
    raw = expand(unexpanded, rel)
    if not first.strip().startswith("#cloud-config"):
        print(f"  FAIL {rel}: missing '#cloud-config' first line"); rc = 1
    try:
        d = yaml.safe_load(raw)
    except Exception as e:
        print(f"  FAIL {rel}: YAML parse: {e}"); rc = 1; continue
    n_ok = 0
    for wf in (d.get("write_files") or []):
        path = wf.get("path", "?"); content = wf.get("content", "")
        if path.endswith(".py"):
            try:
                ast.parse(content); n_ok += 1
            except SyntaxError as e:
                print(f"  FAIL {rel}: {path} python: {e}"); rc = 1
        elif path.endswith(".sh"):
            ok, err = check_sh(content)
            if ok: n_ok += 1
            else:
                print(f"  FAIL {rel}: {path} bash: {err}"); rc = 1
        else:
            n_ok += 1
    check_sandbox(rel, unexpanded, d)
    if d.get("power_state", {}).get("mode") != "poweroff":
        print(f"  WARN {rel}: no power_state:poweroff (orchestrated provision won't self-terminate)")
    print(f"  ok   {rel}: {len(d.get('write_files') or [])} write_files, {n_ok} scripts valid")

sys.exit(rc)

#!/usr/bin/env python3
"""Validate cloud-init YAML files and their embedded scripts. No VM needed.

For each cloud-init-user-data.yaml under ROOT:
  - the file parses as YAML and starts with the #cloud-config tag
  - every write_files entry decodes
  - embedded .py pass ast.parse; embedded .sh pass `bash -n`
Exit non-zero on any failure.
"""
import ast, glob, os, subprocess, sys, tempfile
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

for f in sorted(glob.glob(os.path.join(root, "**", "cloud-init-user-data.yaml"), recursive=True)):
    rel = os.path.relpath(f, root)
    with open(f) as fh:
        first = fh.readline()
        fh.seek(0)
        raw = fh.read()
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
    if d.get("power_state", {}).get("mode") != "poweroff":
        print(f"  WARN {rel}: no power_state:poweroff (orchestrated provision won't self-terminate)")
    print(f"  ok   {rel}: {len(d.get('write_files') or [])} write_files, {n_ok} scripts valid")

sys.exit(rc)

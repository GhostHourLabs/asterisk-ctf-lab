#!/usr/bin/env python3
"""Validate the CTFd platform configs. No Docker/network needed.

Checks:
  - docker-compose.yml and analyzer compose parse as YAML and define services.
  - challenges.yaml: each challenge has a unique slug/name, a flag placeholder
    (never a literal flag), a
    dynamic score triple (initial>=minimum, decay>0), ordered hints with costs,
    and that self-registration is disabled (the anti-farming control).
Exit non-zero on any failure.
"""
import glob
import os
import sys

try:
    import yaml
except ImportError:
    sys.exit("PyYAML missing: pip install pyyaml")

root = sys.argv[1] if len(sys.argv) > 1 else "."
rc = 0


def fail(msg):
    global rc
    print(f"  FAIL: {msg}")
    rc = 1


# --- compose files ---------------------------------------------------------
for cf in sorted(glob.glob(os.path.join(root, "**", "*compose*.yml"), recursive=True)):
    rel = os.path.relpath(cf, root)
    try:
        d = yaml.safe_load(open(cf))
    except Exception as e:
        fail(f"{rel}: YAML parse: {e}")
        continue
    if not isinstance(d, dict) or not d.get("services"):
        fail(f"{rel}: no services defined")
    else:
        print(f"  ok   {rel}: {len(d['services'])} services")

# --- challenges.yaml -------------------------------------------------------
cpath = os.path.join(root, "setup", "challenges.yaml")
if not os.path.exists(cpath):
    fail("setup/challenges.yaml missing")
    sys.exit(rc)

cfg = yaml.safe_load(open(cpath))
conf = cfg.get("config", {})
if conf.get("registration_visibility") != "private":
    fail("config.registration_visibility must be 'private' (anti-hint-farming control)")
else:
    print("  ok   registration disabled (registration_visibility=private)")

slugs, names = set(), set()
chs = cfg.get("challenges", [])
if not chs:
    fail("no challenges defined")
for ch in chs:
    slug = ch.get("slug", "?")
    if slug in slugs:
        fail(f"duplicate slug: {slug}")
    slugs.add(slug)
    if ch.get("name") in names:
        fail(f"duplicate challenge name: {ch.get('name')}")
    names.add(ch.get("name"))
    if ch.get("flag") != f"@@CTF_FLAG:{slug}@@":
        fail(f"{slug}: flag must be the placeholder @@CTF_FLAG:{slug}@@, never a real value")
    init = ch.get("initial", ch.get("value"))
    mini = ch.get("minimum")
    decay = ch.get("decay")
    if ch.get("type") == "dynamic":
        if init is None or mini is None or decay is None:
            fail(f"{slug}: dynamic challenge needs initial/minimum/decay")
        elif not (init >= mini and decay > 0):
            fail(f"{slug}: bad decay triple initial={init} minimum={mini} decay={decay}")
    hints = ch.get("hints", [])
    if not hints:
        fail(f"{slug}: no hints (hint system requires graduated hints)")
    for h in hints:
        if not h.get("content"):
            fail(f"{slug}: hint with no content")
        if int(h.get("cost", 0)) <= 0:
            fail(f"{slug}: hint cost must be > 0 (hints must deduct points)")
    print(f"  ok   {slug}: flag + {len(hints)} costed hints, "
          f"dynamic {init}->{mini} decay {decay}")

if rc == 0:
    print(f"  ok   {len(chs)} challenges consistent")
sys.exit(rc)

#!/usr/bin/env python3
"""
Per-cohort flag rotation.

A dumped answer key from a previous class is useless if each cohort gets its own
flag values. This derives a fresh flag per challenge from a single secret
COHORT SEED, deterministically, and writes two things:

  1. challenges.<cohort>.yaml  — a copy of challenges.yaml with rotated flags,
     ready for   load.py --challenges challenges.<cohort>.yaml
  2. target-flags.<cohort>.env — stage=flag mapping the TARGET VM build must
     plant for this cohort (hand this to the target thread / build).

Because both sides derive from the same seed, the planted flags and the CTFd
flags match automatically. Keep the seed secret and per-cohort.

The rotation appends a short deterministic suffix to each base flag, preserving
the human-readable stem (so FLAG{r3c0n_s1p_ua_b4nn3r} -> FLAG{r3c0n_s1p_ua_b4nn3r_a1b2c3}).
This keeps every solve path identical; only the exact string changes.

Usage:
  python3 -I gen_flags.py --seed "autumn-2026-cohort-A" \
      --cohort 2026A --challenges challenges.yaml

Omit --seed to use $CTF_COHORT_SEED.
"""
import argparse
import hashlib
import hmac
import os
import re
import sys

try:
    import yaml
except ImportError:
    sys.exit("PyYAML is required: pip install pyyaml")

FLAG_RE = re.compile(r"^(?P<prefix>.*?)(?P<close>\}?)$")


def suffix_for(seed, slug, nbytes=3):
    mac = hmac.new(seed.encode(), slug.encode(), hashlib.sha256).hexdigest()
    return mac[: nbytes * 2]


def rotate(flag, suffix):
    # Insert the suffix before a trailing '}' if present, else append.
    if flag.endswith("}"):
        return flag[:-1] + "_" + suffix + "}"
    return flag + "_" + suffix


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--seed", default=os.environ.get("CTF_COHORT_SEED"))
    ap.add_argument("--cohort", required=True, help="label, e.g. 2026A")
    ap.add_argument("--challenges", default=os.path.join(os.path.dirname(__file__), "challenges.yaml"))
    ap.add_argument("--outdir", default=os.path.dirname(__file__) or ".")
    args = ap.parse_args()

    if not args.seed:
        sys.exit("Provide --seed or set CTF_COHORT_SEED (keep it secret, per cohort).")

    with open(args.challenges) as fh:
        cfg = yaml.safe_load(fh)

    env_lines = [f"# Target flag plant values for cohort {args.cohort}",
                 "# Feed these to the target VM build so planted flags match CTFd.\n"]
    for ch in cfg["challenges"]:
        suf = suffix_for(args.seed, ch["slug"])
        new = rotate(ch["flag"], suf)
        ch["flag"] = new
        env_lines.append(f"CTF_FLAG_{ch['slug'].upper()}={new}")

    yaml_out = os.path.join(args.outdir, f"challenges.{args.cohort}.yaml")
    env_out = os.path.join(args.outdir, f"target-flags.{args.cohort}.env")
    with open(yaml_out, "w") as fh:
        yaml.safe_dump(cfg, fh, sort_keys=False, default_flow_style=False, width=100)
    with open(env_out, "w") as fh:
        fh.write("\n".join(env_lines) + "\n")

    print(f"Wrote {yaml_out}")
    print(f"Wrote {env_out}")
    print("\nNext:")
    print(f"  1. Give {os.path.basename(env_out)} to the target build (plant these flags).")
    print(f"  2. Load CTFd:  python3 -I load.py --challenges {os.path.basename(yaml_out)} ...")
    print("Keep the seed secret; a new seed per cohort invalidates any leaked key.")


if __name__ == "__main__":
    main()

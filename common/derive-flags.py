#!/usr/bin/env python3
"""
Per-instance flag derivation for the Asterisk PBX CTF (anti-AI / anti-copy).

Given a secret per-instance seed, deterministically derive a fresh value for
every planted flag. Each lab instance that is built with a different seed plants
different flags, so a flag that an AI produced from someone else's writeup — or a
flag a classmate hands over — does not validate on your own lab.

This MUST agree, byte-for-byte, with ctfd/setup/gen_flags.py so the flags planted
on the target match the flags CTFd expects. Both use:

    suffix = HMAC-SHA256(seed, slug).hexdigest()[:6]
    rotated = FLAG{...}  ->  FLAG{..._<suffix>}

The base flags and their CTFd slugs are fixed by the lab and listed below; keep
them in sync with ctfd/setup/challenges.yaml and target/FLAGS.md. No third-party
dependency (unlike gen_flags.py) so it runs on the plain QEMU host.

Modes:
  --sed   print a sed script (base -> rotated) to rewrite the target user-data
  --env   print CTF_FLAG_<SLUG>=<rotated> lines (shell-sourceable)

Usage:
  python3 -I common/derive-flags.py --seed "<secret>" --sed
  python3 -I common/derive-flags.py --seed "<secret>" --env
Seed falls back to $LAB_INSTANCE_SEED.
"""
import argparse
import hashlib
import hmac
import os
import sys

# slug -> base flag.  Keep in lockstep with ctfd/setup/challenges.yaml.
BASE_FLAGS = {
    "recon": "FLAG{r3c0n_s1p_ua_b4nn3r}",
    "cti": "FLAG{cti_4mi_us3r3v3nt}",
    "srtp_sdes": "FLAG{srtp_sd3s_k3y_1n_sdp}",
    "srtp_dtls": "FLAG{dtls_srtp_cr4ck3d_vi4_cr3ds}",
    "replay": "FLAG{r3pl4y3d_s1p_m3ss4g3}",
}


def suffix_for(seed, slug, nbytes=3):
    return hmac.new(seed.encode(), slug.encode(), hashlib.sha256).hexdigest()[: nbytes * 2]


def rotate(flag, suffix):
    if flag.endswith("}"):
        return flag[:-1] + "_" + suffix + "}"
    return flag + "_" + suffix


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--seed", default=os.environ.get("LAB_INSTANCE_SEED"))
    mode = ap.add_mutually_exclusive_group(required=True)
    mode.add_argument("--sed", action="store_true", help="emit a base->rotated sed script")
    mode.add_argument("--env", action="store_true", help="emit CTF_FLAG_<SLUG>=... lines")
    args = ap.parse_args()

    if not args.seed:
        sys.exit("Provide --seed or set LAB_INSTANCE_SEED (keep it secret, per instance).")

    for slug, base in BASE_FLAGS.items():
        new = rotate(base, suffix_for(args.seed, slug))
        if args.sed:
            # '|' is safe: flag values never contain it.
            print(f"s|{base}|{new}|g")
        else:
            print(f"CTF_FLAG_{slug.upper()}={new}")


if __name__ == "__main__":
    main()

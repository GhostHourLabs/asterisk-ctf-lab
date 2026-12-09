#!/usr/bin/env python3
"""
Decrypt GhostHourSec phone-home reports with the PRIVATE key (offline).

  # from a JSONL dump (mock collector store, or a Supabase CSV->JSON export)
  python3 -I decrypt.py --key ~/secure/ghs-phonehome-private.pem rows.jsonl
  # straight from the collector
  python3 -I decrypt.py --key KEY.pem --url https://X.supabase.co/rest/v1/phonehome --apikey ANON
"""
import argparse
import json
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "plugins", "ghosthour_phonehome"))
from cryptography.hazmat.primitives import serialization  # noqa: E402
from envelope import open_envelope  # noqa: E402


def rows_from(args):
    if args.url:
        import requests
        r = requests.get(args.url, params={"select": "*", "order": "id.desc"},
                         headers={"apikey": args.apikey, "Authorization": "Bearer " + args.apikey}, timeout=30)
        r.raise_for_status()
        return r.json()
    out = []
    with open(args.file) as f:
        for line in f:
            if line.strip():
                out.append(json.loads(line))
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--key", required=True)
    ap.add_argument("--url")
    ap.add_argument("--apikey", default="")
    ap.add_argument("file", nargs="?")
    a = ap.parse_args()
    with open(a.key, "rb") as f:
        key = serialization.load_pem_private_key(f.read(), password=None)
    bad = 0
    for row in rows_from(a):
        env = row.get("envelope", row)
        try:
            print(json.dumps(open_envelope(key, env), sort_keys=True))
        except Exception as e:
            bad += 1
            print("# could not decrypt row %s: %s" % (row.get("id"), e), file=sys.stderr)
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()

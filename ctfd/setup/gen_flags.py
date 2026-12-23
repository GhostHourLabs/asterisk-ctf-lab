#!/usr/bin/env python3
"""
Keyed DNA flags for the Asterisk PBX CTF. No flag value is stored in this repo.

Sources only contain placeholders, @@CTF_FLAG:<slug>@@. The real value exists
once an instructor supplies LAB_SECRET:

    mac    = HMAC-SHA256(LAB_SECRET, slug)
    strand = mac as DNA, two bits per base   (00=A 01=T 10=G 11=C)
    flag   = FLAG{ first 24 bases, mutated } (48 bits)

Mutation, counting bases from 1:
    every 5th base is complemented           (A<->T, G<->C)
    every 8th base undergoes a transition    (A<->G, T<->C)
A base that is both (40th, 80th, ...) gets both, which still always changes it.

The secret is what protects the flags. The DNA alphabet and the mutation are a
reversible encoding with public rules; they add no secrecy of their own.

The target build (common/lib.sh) and the scoreboard (load.py) both use this
file, so planted and expected flags cannot drift apart. Standard library only:
it has to run on a plain QEMU host.

Usage (LAB_SECRET is read from the environment, never from the command line,
where other local users could see it):
  gen_flags.py new-secret         print a fresh random secret
  gen_flags.py check              exit non-zero if LAB_SECRET is unusable
  gen_flags.py key-id             short id, to tell two secrets apart locally
  gen_flags.py render             stdin -> stdout, placeholders -> flags
  gen_flags.py blank              stdin -> stdout, placeholders -> neutral text
  gen_flags.py show SLUG...       print flags (INSTRUCTOR ONLY)
  gen_flags.py verify SLUG FLAG   exit 0 if FLAG is correct for SLUG
"""
import hashlib
import hmac
import os
import re
import secrets
import sys

BASES = "ATGC"          # index = the two bits it encodes
FLAG_BASES = 24
MIN_SECRET = 20
SECRET_RE = re.compile(r"[A-Za-z0-9._+/=-]+")
PLACEHOLDER_RE = re.compile(r"@@CTF_FLAG:([a-z0-9_]+)@@")
FLAG_RE = re.compile(r"FLAG\{([ATGC]+)\}")


def check_secret(secret):
    """Reject secrets that are missing, guessable or unsafe in a .env file.

    Length matters: the algorithm is public, so a student holding one flag can
    test guesses offline and, with the right guess, compute every other flag.
    """
    if not secret:
        raise ValueError("LAB_SECRET is not set")
    if len(secret) < MIN_SECRET:
        raise ValueError(f"LAB_SECRET is too short: use at least {MIN_SECRET} random characters "
                         "(gen_flags.py new-secret makes one)")
    if not SECRET_RE.fullmatch(secret):
        raise ValueError("LAB_SECRET may only contain letters, digits and . _ + / = -")
    return secret


def encode(data):
    """Bytes -> DNA, most significant bit pair first."""
    return "".join(BASES[(byte >> s) & 3] for byte in data for s in (6, 4, 2, 0))


def decode(strand):
    """DNA -> bytes. Inverse of encode()."""
    out = bytearray()
    for i in range(0, len(strand), 4):
        byte = 0
        for base in strand[i:i + 4]:
            byte = byte << 2 | BASES.index(base)
        out.append(byte)
    return bytes(out)


def mutate(strand):
    """Mutate every 5th and 8th base. Applying it twice gives the original."""
    out = []
    for pos, base in enumerate(strand, 1):
        i = BASES.index(base)
        if pos % 5 == 0:
            i ^= 1
        if pos % 8 == 0:
            i ^= 2
        out.append(BASES[i])
    return "".join(out)


def _mac(secret, label):
    return hmac.new(secret.encode(), label.encode(), hashlib.sha256).digest()


def flag_for(secret, slug):
    strand = encode(_mac(check_secret(secret), slug))[:FLAG_BASES]
    return "FLAG{" + mutate(strand) + "}"


def verify(secret, slug, flag):
    """Undo the mutation, decode, and compare with the keyed value."""
    m = FLAG_RE.fullmatch(flag.strip())
    if not m or len(m.group(1)) != FLAG_BASES:
        return False
    got = decode(mutate(m.group(1)))
    return hmac.compare_digest(got, _mac(check_secret(secret), slug)[:len(got)])


def key_id(secret):
    # The ':' keeps this label out of the slug namespace.
    return _mac(check_secret(secret), "key-id:v1").hex()[:12]


def render(text, secret):
    check_secret(secret)
    return PLACEHOLDER_RE.sub(lambda m: flag_for(secret, m.group(1)), text)


def blank(text):
    return PLACEHOLDER_RE.sub("not-provisioned", text)


def main(argv):
    cmd, args = (argv[0] if argv else ""), argv[1:]
    secret = os.environ.get("LAB_SECRET", "")
    if cmd == "new-secret":
        print(secrets.token_hex(24))
    elif cmd == "check":
        check_secret(secret)
    elif cmd == "key-id":
        print(key_id(secret))
    elif cmd == "render":
        sys.stdout.write(render(sys.stdin.read(), secret))
    elif cmd == "blank":
        sys.stdout.write(blank(sys.stdin.read()))
    elif cmd == "show" and args:
        for slug in args:
            print(f"{slug:<12} {flag_for(secret, slug)}")
    elif cmd == "verify" and len(args) == 2:
        ok = verify(secret, *args)
        print("correct" if ok else "wrong")
        return 0 if ok else 1
    else:
        print(__doc__.strip(), file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main(sys.argv[1:]))
    except ValueError as e:
        sys.exit(f"gen_flags: {e}")

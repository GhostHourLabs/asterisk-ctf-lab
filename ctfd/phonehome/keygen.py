#!/usr/bin/env python3
"""
Rotate the GhostHourSec phone-home keypair.

Writes the PUBLIC key into the plugin (commit it) and the PRIVATE key to the
path you give (never commit it; keep it in a password manager).

  python3 -I keygen.py --private-out ~/secure/ghs-phonehome-private.pem
"""
import argparse
import os

from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import rsa

HERE = os.path.dirname(os.path.abspath(__file__))
PUB = os.path.join(HERE, "..", "plugins", "ghosthour_phonehome", "pubkey.pem")

ap = argparse.ArgumentParser()
ap.add_argument("--private-out", required=True)
a = ap.parse_args()
k = rsa.generate_private_key(public_exponent=65537, key_size=3072)
fd = os.open(a.private_out, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
with os.fdopen(fd, "wb") as f:
    f.write(k.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8,
                            serialization.NoEncryption()))
with open(PUB, "wb") as f:
    f.write(k.public_key().public_bytes(serialization.Encoding.PEM,
                                        serialization.PublicFormat.SubjectPublicKeyInfo))
print("private key ->", a.private_out)
print("public key  ->", os.path.normpath(PUB), "(commit this)")

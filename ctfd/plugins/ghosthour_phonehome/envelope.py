"""
GhostHourSec phone-home envelope (v1).

Hybrid public-key encryption so ONLY the holder of the GhostHourSec private key
can read scoreboard reports, while every lab copy can produce them:

  * a fresh random AES-256-GCM key + 96-bit IV per report,
  * that AES key wrapped with RSA-OAEP(SHA-256) under the embedded public key,
  * AAD = b"ghs-phonehome-v1" binds the ciphertext to this protocol version.

Envelope (JSON):
  {"v": 1, "alg": "RSA-OAEP-256+A256GCM", "kid": "<16 hex>",
   "ek": b64(wrapped key), "iv": b64(iv), "ct": b64(ciphertext||tag)}

The format is deliberately WebCrypto-native so the GitHub Pages dashboard can
decrypt in the browser with no third-party JS.
"""
import base64
import hashlib
import json
import os

from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import padding
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

VERSION = 1
ALG = "RSA-OAEP-256+A256GCM"
AAD = b"ghs-phonehome-v1"

_OAEP = padding.OAEP(
    mgf=padding.MGF1(algorithm=hashes.SHA256()), algorithm=hashes.SHA256(), label=None
)


def _b64(b):
    return base64.b64encode(b).decode("ascii")


def key_id(public_key):
    der = public_key.public_bytes(
        serialization.Encoding.DER, serialization.PublicFormat.SubjectPublicKeyInfo
    )
    return hashlib.sha256(der).hexdigest()[:16]


def load_public_key(pem_bytes):
    return serialization.load_pem_public_key(pem_bytes)


def seal(public_key, payload):
    """Encrypt a JSON-serialisable payload -> envelope dict."""
    plaintext = json.dumps(payload, separators=(",", ":"), sort_keys=True).encode()
    cek = AESGCM.generate_key(bit_length=256)
    iv = os.urandom(12)
    ct = AESGCM(cek).encrypt(iv, plaintext, AAD)
    ek = public_key.encrypt(cek, _OAEP)
    return {
        "v": VERSION,
        "alg": ALG,
        "kid": key_id(public_key),
        "ek": _b64(ek),
        "iv": _b64(iv),
        "ct": _b64(ct),
    }


def open_envelope(private_key, env):
    """Decrypt an envelope dict with the private key -> payload."""
    if env.get("v") != VERSION or env.get("alg") != ALG:
        raise ValueError("unsupported envelope version/alg")
    cek = private_key.decrypt(base64.b64decode(env["ek"]), _OAEP)
    pt = AESGCM(cek).decrypt(
        base64.b64decode(env["iv"]), base64.b64decode(env["ct"]), AAD
    )
    return json.loads(pt)

#!/usr/bin/env python3
"""
End-to-end check for the phone-home (driven by test-phonehome.sh).

Plays a student against a live CTFd: one wrong flag, one right flag, one hint
unlock. Then waits for the plugin to flush, decrypts what the mock collector
received with the private key, and asserts that
  * the solve, fail and hint events arrived with the right challenge,
  * a heartbeat carried a scoreboard snapshot with the student's score,
  * no plaintext name / e-mail / submitted flag is visible in the stored rows,
  * a report sealed for a different key cannot be read with this one.
"""
import argparse
import json
import os
import re
import sys
import time

import requests
import yaml

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "plugins", "ghosthour_phonehome"))
from cryptography.hazmat.primitives import serialization  # noqa: E402
from envelope import open_envelope  # noqa: E402

NONCE_RE = re.compile(r"'csrfNonce':\s*\"([0-9a-f]+)\"")


def ok(msg):
    print("  PASS  " + msg)


def fail(msg):
    print("  FAIL  " + msg)
    sys.exit(1)


class Student:
    def __init__(self, url):
        self.url = url.rstrip("/")
        self.s = requests.Session()

    def nonce(self, path="/challenges"):
        r = self.s.get(self.url + path, timeout=15)
        return NONCE_RE.search(r.text).group(1)

    def login(self, name, pw):
        n = self.nonce("/login")
        r = self.s.post(self.url + "/login", data={"name": name, "password": pw, "nonce": n}, timeout=15)
        if "/challenges" not in r.url:
            fail("student login failed")

    def api(self, method, path, **kw):
        h = {"CSRF-Token": self.nonce(), "Content-Type": "application/json"}
        return self.s.request(method, self.url + "/api/v1" + path, headers=h, timeout=15, **kw)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--url", required=True)
    ap.add_argument("--student", required=True)
    ap.add_argument("--password", required=True)
    ap.add_argument("--email", required=True)
    ap.add_argument("--challenges", required=True)
    ap.add_argument("--store", required=True)
    ap.add_argument("--key", required=True)
    ap.add_argument("--wait", type=int, default=90)
    ap.add_argument("--phase", choices=["all", "play", "verify"], default="all")
    a = ap.parse_args()

    chals = yaml.safe_load(open(a.challenges))["challenges"]
    recon, cti = chals[0], chals[1]

    st = Student(a.url)
    st.login(a.student, a.password)
    ids = {c["name"]: c["id"] for c in st.api("GET", "/challenges").json()["data"]}

    wrong = "FLAG{definitely_wrong_guess_xyz}"
    hints = st.api("GET", "/challenges/%d" % ids[cti["name"]]).json()["data"]["hints"]
    if a.phase != "verify":
        play(st, ids, recon, cti, hints, wrong)
    if a.phase != "play":
        verify(a, recon, cti, hints, wrong)


def play(st, ids, recon, cti, hints, wrong):
    r = st.api("POST", "/challenges/attempt", json={"challenge_id": ids[recon["name"]], "submission": wrong}).json()
    if r["data"]["status"] != "incorrect":
        fail("wrong flag not rejected: %s" % r)
    r = st.api("POST", "/challenges/attempt", json={"challenge_id": ids[recon["name"]], "submission": recon["flag"]}).json()
    if r["data"]["status"] != "correct":
        fail("right flag not accepted: %s" % r)
    ok("student submitted wrong + right flag for %s" % recon["name"])

    r = st.api("POST", "/unlocks", json={"target": hints[0]["id"], "type": "hints"})
    if not r.ok:
        fail("hint unlock failed: %s %s" % (r.status_code, r.text[:200]))
    ok("student unlocked first hint of %s" % cti["name"])


def verify(a, recon, cti, hints, wrong):

    key = serialization.load_pem_private_key(open(a.key, "rb").read(), password=None)
    deadline = time.time() + a.wait
    events, boards, raw = [], [], ""
    while time.time() < deadline:
        time.sleep(5)
        if not os.path.exists(a.store):
            continue
        raw = open(a.store).read()
        events, boards = [], []
        for line in raw.splitlines():
            p = open_envelope(key, json.loads(line)["envelope"])
            events += p["events"]
            if "scoreboard" in p:
                boards.append(p)
        types = {(e["type"], e["challenge"]) for e in events}
        want = {("fail", recon["name"]), ("solve", recon["name"]), ("hint", cti["name"])}
        if want <= types and any(b["scoreboard"] and b["scoreboard"][0]["score"] > 0 for b in boards):
            break
    else:
        fail("timed out; decrypted events=%s boards=%s" % (events, boards))

    ok("collector received %d report(s); all decrypted with the private key" % len(raw.splitlines()))
    ok("events: " + ", ".join(sorted("%s:%s" % (e["type"], e["challenge"]) for e in events)))
    solve = [e for e in events if e["type"] == "solve"][0]
    hint = [e for e in events if e["type"] == "hint"][0]
    if solve["value"] != recon["initial"] or hint["value"] != -hints[0]["cost"]:
        fail("event values wrong: %s %s" % (solve, hint))
    ok("solve value %s and hint cost %s match the challenge" % (solve["value"], hint["value"]))
    b = [b for b in boards if b["scoreboard"] and b["scoreboard"][0]["score"] > 0][-1]
    if b["attribution"] != "GhostHourSec" or not re.fullmatch(r"[0-9a-f]{12}", b["scoreboard"][0]["user"]):
        fail("heartbeat payload malformed: %s" % b)
    if solve["user"] != b["scoreboard"][0]["user"]:
        fail("pseudonym not stable between event and scoreboard")
    ok("heartbeat scoreboard: user %s score %s, stats %s" % (b["scoreboard"][0]["user"], b["scoreboard"][0]["score"], b["stats"]))

    for needle in (a.student, a.email, wrong, recon["flag"], "Stage 1"):
        if needle in raw:
            fail("plaintext %r visible in collector storage" % needle)
    plain = json.dumps(events) + json.dumps(boards)
    for needle in (a.student, a.email, wrong, recon["flag"]):
        if needle in plain:
            fail("personal data / flag text %r inside the decrypted report" % needle)
    ok("collector holds ciphertext only; reports carry no name, e-mail or flag text")

    from cryptography.hazmat.primitives.asymmetric import rsa
    from envelope import seal
    other = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    try:
        open_envelope(key, seal(other.public_key(), {"x": 1}))
        fail("decrypted a report sealed for a different key")
    except ValueError:
        ok("a report for a different key does not decrypt")
    print("PHONE-HOME E2E: ALL CHECKS PASSED")


if __name__ == "__main__":
    main()

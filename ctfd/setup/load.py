#!/usr/bin/env python3
"""
Load the Asterisk CTF into a running CTFd instance, idempotently.

What it does:
  1. Runs the first-run /setup wizard if CTFd is not yet configured (creates the
     admin, names the CTF, and applies the anti-abuse visibility config).
  2. Applies platform config (registration DISABLED, etc.) via /api/v1/configs.
  3. Creates each challenge as a *dynamic* (decaying-score) challenge, attaches a
     static case-sensitive flag, and adds the graduated, point-costing hints with
     prerequisites so cheaper hints must be unlocked before the revealing ones.

Idempotent: re-running updates existing challenges/flags/hints instead of
duplicating them (matched by challenge name).

Usage:
  python3 load.py --url http://localhost:8000 \
                  --admin-user admin --admin-pass "$CTFD_ADMIN_PASSWORD" \
                  --admin-email admin@ctf.local \
                  --challenges challenges.yaml

Flag values are derived from LAB_SECRET (environment only) by gen_flags.py; use
the same secret the target VM was provisioned with.

Env fallbacks: CTFD_URL, CTFD_ADMIN_USER, CTFD_ADMIN_PASSWORD, CTFD_ADMIN_EMAIL.
Run with -I (isolated) since it may sit next to untrusted lab files:
  python3 -I load.py ...
"""
import argparse
import os
import re
import sys
import time

try:
    import requests
except ImportError:
    sys.exit("The 'requests' package is required: pip install requests")
try:
    import yaml
except ImportError:
    sys.exit("PyYAML is required: pip install pyyaml")

# -I drops this script's own directory from sys.path; add back just that one.
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import gen_flags  # noqa: E402

NONCE_RE = re.compile(r"'csrfNonce':\s*\"([0-9a-f]+)\"")


class CTFd:
    def __init__(self, url):
        self.url = url.rstrip("/")
        self.s = requests.Session()
        self.nonce = None

    # -- low level -----------------------------------------------------------
    def _refresh_nonce(self, path="/"):
        r = self.s.get(self.url + path, timeout=15)
        m = NONCE_RE.search(r.text)
        if m:
            self.nonce = m.group(1)
        return r

    def _headers(self):
        return {"CSRF-Token": self.nonce, "Content-Type": "application/json"}

    def api(self, method, path, **kw):
        if self.nonce is None:
            self._refresh_nonce()
        kw.setdefault("timeout", 20)
        r = self.s.request(
            method, self.url + "/api/v1" + path, headers=self._headers(), **kw
        )
        if r.status_code == 403:  # stale nonce -> refresh once and retry
            self._refresh_nonce()
            r = self.s.request(
                method, self.url + "/api/v1" + path, headers=self._headers(), **kw
            )
        return r

    # -- lifecycle -----------------------------------------------------------
    def wait_up(self, tries=60, delay=2):
        for i in range(tries):
            try:
                self.s.get(self.url + "/", timeout=5)
                return True
            except requests.RequestException:
                time.sleep(delay)
        raise SystemExit(f"CTFd never came up at {self.url}")

    def is_setup(self):
        # /setup redirects to / once configured.
        r = self.s.get(self.url + "/setup", allow_redirects=False, timeout=15)
        return r.status_code in (301, 302)

    def run_setup(self, cfg, admin_user, admin_email, admin_pass):
        r = self._refresh_nonce("/setup")
        if "name=\"nonce\"" in r.text:
            m = re.search(r'name="nonce"[^>]*value="([^"]+)"', r.text)
            if m:
                self.nonce = m.group(1)
        data = {
            "ctf_name": cfg["ctf"]["name"],
            "ctf_description": cfg["ctf"].get("description", ""),
            "user_mode": cfg["config"].get("user_mode", "users"),
            "challenge_visibility": cfg["config"].get("challenge_visibility", "private"),
            "account_visibility": cfg["config"].get("account_visibility", "private"),
            "score_visibility": cfg["config"].get("score_visibility", "private"),
            "registration_visibility": cfg["config"].get("registration_visibility", "private"),
            "verify_emails": "false",
            "name": admin_user,
            "email": admin_email,
            "password": admin_pass,
            "ctf_theme": "core-beta",
            "ctf_logo": "",
            "ctf_banner": "",
            "ctf_small_icon": "",
            "nonce": self.nonce,
        }
        # /setup is a classic form POST (multipart), not JSON.
        r = self.s.post(self.url + "/setup", data=data, timeout=30)
        r.raise_for_status()

    def login(self, user, password):
        self._refresh_nonce("/login")
        r = self.s.get(self.url + "/login", timeout=15)
        m = re.search(r'name="nonce"[^>]*value="([^"]+)"', r.text)
        nonce = m.group(1) if m else self.nonce
        r = self.s.post(
            self.url + "/login",
            data={"name": user, "password": password, "nonce": nonce},
            timeout=20,
        )
        self._refresh_nonce("/admin/statistics")

    # -- config --------------------------------------------------------------
    def apply_config(self, cfg):
        payload = {
            "registration_visibility": cfg["config"].get("registration_visibility", "private"),
            "challenge_visibility": cfg["config"].get("challenge_visibility", "private"),
            "account_visibility": cfg["config"].get("account_visibility", "private"),
            "score_visibility": cfg["config"].get("score_visibility", "private"),
        }
        if not cfg["config"].get("hints_free_public_access", False):
            payload["hints_free_public_access"] = False
        r = self.api("PATCH", "/configs", json=payload)
        if not r.ok:
            print(f"  WARN: config PATCH -> {r.status_code} {r.text[:200]}")
        else:
            print("  config applied (registration =",
                  payload["registration_visibility"] + ")")

    # -- challenges ----------------------------------------------------------
    def existing_challenges(self):
        r = self.api("GET", "/challenges?view=admin")
        if not r.ok:
            return {}
        return {c["name"]: c for c in r.json().get("data", [])}

    def upsert_challenge(self, ch, existing):
        body = {
            "name": ch["name"],
            "category": ch.get("category", "misc"),
            "description": ch.get("description", ""),
            "value": ch.get("initial", ch.get("value", 100)),
            "initial": ch.get("initial", ch.get("value", 100)),
            "minimum": ch.get("minimum", 1),
            "decay": ch.get("decay", 20),
            "function": ch.get("function", "logarithmic"),
            "type": ch.get("type", "dynamic"),
            "state": "visible",
        }
        if ch["name"] in existing:
            cid = existing[ch["name"]]["id"]
            r = self.api("PATCH", f"/challenges/{cid}", json=body)
            action = "updated"
        else:
            r = self.api("POST", "/challenges", json=body)
            action = "created"
        if not r.ok:
            raise SystemExit(f"challenge {ch['name']}: {r.status_code} {r.text[:300]}")
        cid = r.json()["data"]["id"]
        print(f"  {action}: {ch['name']} (id {cid})")
        return cid

    def set_flag(self, cid, value):
        # remove existing flags on this challenge, then add the canonical one
        r = self.api("GET", f"/challenges/{cid}/flags")
        if r.ok:
            for fl in r.json().get("data", []):
                self.api("DELETE", f"/flags/{fl['id']}")
        r = self.api("POST", "/flags", json={
            "challenge_id": cid, "content": value,
            "type": "static", "data": "",  # data="" => case sensitive
        })
        if not r.ok:
            raise SystemExit(f"flag for {cid}: {r.status_code} {r.text[:200]}")

    def set_hints(self, cid, hints):
        # clear this challenge's hints, then re-add in order with prerequisites
        r = self.api("GET", "/hints?challenge_id=%d" % cid)
        if r.ok:
            for h in r.json().get("data", []):
                if h.get("challenge_id") == cid:
                    self.api("DELETE", f"/hints/{h['id']}")
        prev_id = None
        for h in hints:
            body = {
                "challenge_id": cid,
                "content": h["content"],
                "cost": int(h.get("cost", 0)),
                "type": "standard",
            }
            if prev_id is not None:
                body["requirements"] = {"prerequisites": [prev_id]}
            r = self.api("POST", "/hints", json=body)
            if not r.ok:
                raise SystemExit(f"hint on {cid}: {r.status_code} {r.text[:200]}")
            prev_id = r.json()["data"]["id"]
        print(f"    + {len(hints)} graduated hints")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--url", default=os.environ.get("CTFD_URL", "http://localhost:8000"))
    ap.add_argument("--admin-user", default=os.environ.get("CTFD_ADMIN_USER", "admin"))
    ap.add_argument("--admin-email", default=os.environ.get("CTFD_ADMIN_EMAIL", "admin@ctf.local"))
    ap.add_argument("--admin-pass", default=os.environ.get("CTFD_ADMIN_PASSWORD"))
    ap.add_argument("--challenges", default=os.path.join(os.path.dirname(__file__), "challenges.yaml"))
    args = ap.parse_args()

    if not args.admin_pass:
        sys.exit("Set --admin-pass or CTFD_ADMIN_PASSWORD (do not hardcode).")

    with open(args.challenges) as fh:
        text = fh.read()
    try:
        cfg = yaml.safe_load(gen_flags.render(text, os.environ.get("LAB_SECRET", "")))
    except ValueError as e:
        sys.exit(f"cannot derive flags: {e}")

    c = CTFd(args.url)
    print(f"[load] waiting for CTFd at {args.url} ...")
    c.wait_up()

    if not c.is_setup():
        print("[load] running first-run setup wizard")
        c.run_setup(cfg, args.admin_user, args.admin_email, args.admin_pass)
    else:
        print("[load] CTFd already set up")

    print("[load] logging in as admin")
    c.login(args.admin_user, args.admin_pass)

    print("[load] applying platform config")
    c.apply_config(cfg)

    print("[load] loading challenges")
    existing = c.existing_challenges()
    for ch in cfg["challenges"]:
        cid = c.upsert_challenge(ch, existing)
        c.set_flag(cid, ch["flag"])
        c.set_hints(cid, ch.get("hints", []))

    print("[load] done. Self-registration is DISABLED — provision accounts with "
          "provision_users.py.")


if __name__ == "__main__":
    main()

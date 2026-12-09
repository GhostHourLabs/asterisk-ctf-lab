#!/usr/bin/env python3
"""
Bulk-provision CTFd student accounts from a roster CSV.

This is the ANTI-HINT-FARMING primary control: self-registration is disabled in
CTFd, so students cannot mint their own identity. The instructor creates every
account here. A student who burns hints then wants a "clean" account can't make
one — the hint penalty is tied to the single account you give them.

Roster CSV columns (header required):  name,email[,password]
If password is blank, a strong random one is generated and written to the
--credentials-out file (hand each student their row, over a private channel).

Usage:
  python3 -I provision_users.py \
      --url http://localhost:8000 \
      --admin-user admin --admin-pass "$CTFD_ADMIN_PASSWORD" \
      --roster roster.csv \
      --credentials-out credentials.cohort-2026a.csv

Re-running skips users that already exist (matched by email/name), so it is safe
to top up a cohort.
"""
import argparse
import csv
import os
import re
import secrets
import string
import sys

try:
    import requests
except ImportError:
    sys.exit("The 'requests' package is required: pip install requests")

NONCE_RE = re.compile(r"'csrfNonce':\s*\"([0-9a-f]+)\"")
ALPHABET = string.ascii_letters + string.digits


def gen_password(n=14):
    return "".join(secrets.choice(ALPHABET) for _ in range(n))


class Admin:
    def __init__(self, url):
        self.url = url.rstrip("/")
        self.s = requests.Session()
        self.nonce = None

    def _nonce(self, path="/"):
        r = self.s.get(self.url + path, timeout=15)
        m = NONCE_RE.search(r.text)
        if m:
            self.nonce = m.group(1)
        return r

    def login(self, user, password):
        self._nonce("/login")
        r = self.s.get(self.url + "/login", timeout=15)
        m = re.search(r'name="nonce"[^>]*value="([^"]+)"', r.text)
        nonce = m.group(1) if m else self.nonce
        self.s.post(self.url + "/login",
                    data={"name": user, "password": password, "nonce": nonce},
                    timeout=20)
        self._nonce("/admin/statistics")

    def api(self, method, path, **kw):
        kw.setdefault("timeout", 20)
        h = {"CSRF-Token": self.nonce, "Content-Type": "application/json"}
        r = self.s.request(method, self.url + "/api/v1" + path, headers=h, **kw)
        if r.status_code == 403:
            self._nonce()
            h["CSRF-Token"] = self.nonce
            r = self.s.request(method, self.url + "/api/v1" + path, headers=h, **kw)
        return r

    def existing_emails(self):
        emails, page = set(), 1
        while True:
            r = self.api("GET", f"/users?page={page}&per_page=100")
            if not r.ok:
                break
            data = r.json().get("data", [])
            for u in data:
                if u.get("email"):
                    emails.add(u["email"].lower())
            meta = r.json().get("meta", {}).get("pagination", {})
            if page >= meta.get("pages", 1):
                break
            page += 1
        return emails

    def create_user(self, name, email, password):
        r = self.api("POST", "/users", json={
            "name": name, "email": email, "password": password,
            "type": "user", "verified": True, "hidden": False, "banned": False,
        })
        return r


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--url", default=os.environ.get("CTFD_URL", "http://localhost:8000"))
    ap.add_argument("--admin-user", default=os.environ.get("CTFD_ADMIN_USER", "admin"))
    ap.add_argument("--admin-pass", default=os.environ.get("CTFD_ADMIN_PASSWORD"))
    ap.add_argument("--roster", required=True)
    ap.add_argument("--credentials-out", default="credentials.csv")
    args = ap.parse_args()

    if not args.admin_pass:
        sys.exit("Set --admin-pass or CTFD_ADMIN_PASSWORD.")

    rows = []
    with open(args.roster, newline="") as fh:
        for row in csv.DictReader(fh):
            name = (row.get("name") or "").strip()
            email = (row.get("email") or "").strip()
            if not name or not email:
                continue
            rows.append((name, email, (row.get("password") or "").strip()))
    if not rows:
        sys.exit("Roster had no usable rows (need columns: name,email[,password]).")

    a = Admin(args.url)
    a.login(args.admin_user, args.admin_pass)
    have = a.existing_emails()

    created, skipped, out = 0, 0, []
    for name, email, pw in rows:
        if email.lower() in have:
            print(f"  skip (exists): {email}")
            skipped += 1
            continue
        if not pw:
            pw = gen_password()
        r = a.create_user(name, email, pw)
        if r.ok:
            print(f"  created: {name} <{email}>")
            out.append((name, email, pw))
            created += 1
        else:
            print(f"  FAIL: {email} -> {r.status_code} {r.text[:160]}")

    if out:
        newfile = not os.path.exists(args.credentials_out)
        with open(args.credentials_out, "a", newline="") as fh:
            w = csv.writer(fh)
            if newfile:
                w.writerow(["name", "email", "password"])
            w.writerows(out)
        print(f"\nWrote {len(out)} credentials to {args.credentials_out} "
              f"(hand each student their row privately; keep this file secret).")
    print(f"\nDone: {created} created, {skipped} already existed.")


if __name__ == "__main__":
    main()

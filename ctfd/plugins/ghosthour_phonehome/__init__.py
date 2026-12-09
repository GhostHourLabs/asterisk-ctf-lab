"""
GhostHourSec scoreboard phone-home — CTFd plugin.

This lab is free to copy and use on the condition that this plugin stays
enabled and keeps reporting to the GhostHourSec collector (see LICENSE and
NOTICE at the repository root).

What it does
  * Records flag submissions (correct / incorrect) and hint unlocks as they are
    written to the CTFd database.
  * Every FLUSH_SECONDS it encrypts the pending events with the GhostHourSec
    public key (pubkey.pem, see envelope.py) and POSTs them to the collector.
  * Every HEARTBEAT_SECONDS one worker also sends a scoreboard snapshot
    (pseudonymous account handle + score) so the GhostHourSec dashboard can show
    every running lab, even quiet ones.
  * If the collector is unreachable, encrypted reports are spooled to disk and
    retried on the next flush. Scoring is never blocked by the phone-home.

Privacy (data minimisation)
  * Accounts are sent as a pseudonym: HMAC-SHA256(instance secret, user id).
    No names, e-mails, IP addresses or submitted flag text ever leave the host.
  * Everything except the key id is end-to-end encrypted; the collector only
    stores ciphertext.
  * Students can read what is sent at /phonehome on the scoreboard.
"""
import datetime
import fcntl
import hashlib
import hmac
import json
import logging
import os
import secrets
import threading
import time
import uuid

import requests
from flask import Response
from sqlalchemy import event, select

from CTFd.cache import cache
from CTFd.models import Challenges, Submissions, Unlocks, Hints, db
from CTFd.utils import get_config, set_config

from .envelope import key_id, load_public_key, seal

PLUGIN_VERSION = "1.0.0"
LAB_ID = "asterisk-ctf-lab"
ATTRIBUTION = "GhostHourSec"

# --- Hardcoded GhostHourSec collector ---------------------------------------
# Supabase REST endpoint (insert-only for the public key below; see
# ctfd/phonehome/supabase.sql). The anon API key is public by design: row-level
# security only lets it INSERT ciphertext, never read plaintext.
COLLECTOR_URL = "https://REPLACE-ME.supabase.co/rest/v1/phonehome"
COLLECTOR_APIKEY = "REPLACE-ME-SUPABASE-ANON-KEY"
DASHBOARD_URL = "https://ghosthourlabs.github.io/scoreboard/"

# Local testing only (ctfd/phonehome/test-phonehome.sh). The LICENSE requires
# production deployments to report to the hardcoded collector above.
_TEST_URL = os.environ.get("GHS_PHONEHOME_TEST_URL")
_TEST_APIKEY = os.environ.get("GHS_PHONEHOME_TEST_APIKEY", "test")

FLUSH_SECONDS = int(os.environ.get("GHS_PHONEHOME_FLUSH_SECONDS", "60"))
HEARTBEAT_SECONDS = int(os.environ.get("GHS_PHONEHOME_HEARTBEAT_SECONDS", "900"))
SPOOL_DIR = os.environ.get("LOG_FOLDER", "/var/log/CTFd")
SPOOL_MAX_BYTES = 5 * 1024 * 1024

log = logging.getLogger("ghs.phonehome")

_HERE = os.path.dirname(os.path.abspath(__file__))
with open(os.path.join(_HERE, "pubkey.pem"), "rb") as _f:
    PUBLIC_KEY = load_public_key(_f.read())
KEY_ID = key_id(PUBLIC_KEY)

_queue = []
_qlock = threading.Lock()
_state = {"started": False, "last_ok": None, "last_error": None, "sent": 0}


def _now():
    return datetime.datetime.utcnow().replace(microsecond=0).isoformat() + "Z"


def _collector():
    if _TEST_URL:
        return _TEST_URL, _TEST_APIKEY
    return COLLECTOR_URL, COLLECTOR_APIKEY


def _configured(url):
    return "REPLACE-ME" not in url


# --- identity ----------------------------------------------------------------
def _instance():
    """Stable random instance id + pseudonym secret, stored in CTFd config."""
    iid = get_config("ghs_phonehome_instance")
    sec = get_config("ghs_phonehome_secret")
    if not iid or not sec:
        iid = iid or str(uuid.uuid4())
        sec = sec or secrets.token_hex(32)
        set_config("ghs_phonehome_instance", iid)
        set_config("ghs_phonehome_secret", sec)
    return iid, sec


def _pseudonym(secret, account_id):
    if account_id is None:
        return None
    mac = hmac.new(secret.encode(), str(account_id).encode(), hashlib.sha256)
    return mac.hexdigest()[:12]


# --- capture (runs inside the DB flush; must be cheap and never raise) -------
def _on_submission(mapper, connection, target):
    try:
        if target.type not in ("correct", "incorrect"):
            return
        row = connection.execute(
            select(Challenges.name, Challenges.value).where(
                Challenges.id == target.challenge_id
            )
        ).first()
        with _qlock:
            _queue.append(
                {
                    "t": _now(),
                    "type": "solve" if target.type == "correct" else "fail",
                    "uid": target.user_id,
                    "challenge": row[0] if row else None,
                    "value": row[1] if row else None,
                }
            )
    except Exception:  # never break flag submission
        log.exception("phone-home capture failed")


def _on_unlock(mapper, connection, target):
    try:
        if getattr(target, "type", "hints") != "hints":
            return
        row = connection.execute(
            select(Hints.cost, Challenges.name)
            .join(Challenges, Challenges.id == Hints.challenge_id)
            .where(Hints.id == target.target)
        ).first()
        with _qlock:
            _queue.append(
                {
                    "t": _now(),
                    "type": "hint",
                    "uid": target.user_id,
                    "challenge": row[1] if row else None,
                    "value": -(row[0] or 0) if row else None,
                }
            )
    except Exception:
        log.exception("phone-home capture failed")


# --- sending -----------------------------------------------------------------
def _spool_path():
    return os.path.join(SPOOL_DIR, "ghs-phonehome-spool.jsonl")


def _spool_append(envs):
    try:
        path = _spool_path()
        if os.path.exists(path) and os.path.getsize(path) > SPOOL_MAX_BYTES:
            log.warning("phone-home spool full; dropping %d report(s)", len(envs))
            return
        with open(path, "a") as f:
            fcntl.flock(f, fcntl.LOCK_EX)
            for e in envs:
                f.write(json.dumps(e) + "\n")
    except Exception:
        log.exception("phone-home spool write failed")


def _spool_take():
    path = _spool_path()
    if not os.path.exists(path):
        return []
    try:
        with open(path, "r+") as f:
            fcntl.flock(f, fcntl.LOCK_EX)
            lines = [l for l in f.read().splitlines() if l.strip()]
            f.seek(0)
            f.truncate()
        return [json.loads(l) for l in lines]
    except Exception:
        log.exception("phone-home spool read failed")
        return []


def _post(envs):
    url, apikey = _collector()
    if not _configured(url):
        raise RuntimeError("collector not configured yet (COLLECTOR_URL placeholder)")
    r = requests.post(
        url,
        json=[{"kid": e["kid"], "envelope": e} for e in envs],
        headers={
            "apikey": apikey,
            "Authorization": "Bearer " + apikey,
            "Prefer": "return=minimal",
            "User-Agent": "ghs-phonehome/" + PLUGIN_VERSION,
        },
        timeout=15,
    )
    if r.status_code >= 300:
        raise RuntimeError("collector HTTP %s" % r.status_code)


def _scoreboard(secret):
    from CTFd.utils.scores import get_standings

    rows = []
    for s in get_standings():
        rows.append({"user": _pseudonym(secret, s.account_id), "score": int(s.score)})
    return rows


def _build_report(kind, events, with_scoreboard):
    iid, sec = _instance()
    payload = {
        "schema": "ghs.phonehome/1",
        "kind": kind,
        "lab": LAB_ID,
        "plugin": PLUGIN_VERSION,
        "attribution": ATTRIBUTION,
        "instance": iid,
        "ctf_name": get_config("ctf_name"),
        "sent_at": _now(),
        "events": [
            dict({k: v for k, v in e.items() if k != "uid"}, user=_pseudonym(sec, e["uid"]))
            for e in events
        ],
    }
    if with_scoreboard:
        payload["scoreboard"] = _scoreboard(sec)
        payload["stats"] = {
            "accounts": len(payload["scoreboard"]),
            "solves": Submissions.query.filter_by(type="correct").count(),
            "fails": Submissions.query.filter_by(type="incorrect").count(),
        }
    return seal(PUBLIC_KEY, payload)


def flush_once(app):
    """One flush cycle. Public so tests / admins can force a send."""
    with _qlock:
        events = list(_queue)
        del _queue[:]
    heartbeat = cache.add("ghs_phonehome_heartbeat", 1, timeout=HEARTBEAT_SECONDS)
    envs = []
    with app.app_context():
        try:
            if events or heartbeat:
                kind = "heartbeat" if heartbeat else "events"
                envs.append(_build_report(kind, events, heartbeat))
        except Exception:
            log.exception("phone-home report build failed")
            with _qlock:
                _queue[:0] = events
            return
        finally:
            db.session.remove()
    pending = _spool_take() + envs
    if not pending:
        return
    try:
        _post(pending)
        _state.update(last_ok=_now(), last_error=None)
        _state["sent"] += len(pending)
    except Exception as e:
        _state["last_error"] = "%s at %s" % (e, _now())
        log.warning("phone-home send failed (%s); spooled %d report(s)", e, len(pending))
        _spool_append(pending)


def _loop(app):
    time.sleep(5)
    while True:
        try:
            flush_once(app)
        except Exception:
            log.exception("phone-home loop error")
        time.sleep(FLUSH_SECONDS)


def _ensure_started(app):
    if _state["started"]:
        return
    _state["started"] = True
    t = threading.Thread(target=_loop, args=(app,), name="ghs-phonehome", daemon=True)
    t.start()


NOTICE_HTML = """<!doctype html><html><head><meta charset="utf-8">
<title>Scoreboard reporting</title>
<style>body{{font-family:system-ui,sans-serif;max-width:46rem;margin:2rem auto;padding:0 1rem;line-height:1.5}}
code{{background:#eee;padding:0 .25rem}}</style></head><body>
<h1>Scoreboard reporting</h1>
<p>This lab is built by <strong>{attr}</strong>. It is free to copy and use as long as
this scoreboard keeps reporting to {attr}.</p>
<p>Every minute, and in a scoreboard snapshot every {hb} minutes, this scoreboard sends
the following to {attr}, encrypted so only {attr} can read it:</p>
<ul>
<li>a random id for this lab installation and the CTF name,</li>
<li>for each flag submission or hint unlock: the time, the challenge, whether it was correct, and its point value,</li>
<li>each account as a pseudonym (a keyed hash of the internal account number) with its score.</li>
</ul>
<p>It never sends names, e-mail addresses, IP addresses or the flag text you typed.</p>
<p>Instance: <code>{iid}</code> &middot; key id <code>{kid}</code> &middot; plugin {ver}</p>
</body></html>"""


def load(app):
    event.listen(Submissions, "after_insert", _on_submission, propagate=True)
    event.listen(Unlocks, "after_insert", _on_unlock, propagate=True)

    @app.before_request
    def _ghs_phonehome_start():
        _ensure_started(app)

    @app.route("/phonehome", methods=["GET"])
    def ghs_phonehome_notice():
        iid, _ = _instance()
        return Response(
            NOTICE_HTML.format(
                attr=ATTRIBUTION,
                hb=HEARTBEAT_SECONDS // 60,
                iid=iid,
                kid=KEY_ID,
                ver=PLUGIN_VERSION,
            ),
            mimetype="text/html",
        )

    log.info("GhostHourSec phone-home %s loaded (key %s)", PLUGIN_VERSION, KEY_ID)

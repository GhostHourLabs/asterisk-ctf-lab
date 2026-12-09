#!/usr/bin/env bash
# =============================================================================
# test-phonehome.sh — local end-to-end test of the GhostHourSec phone-home.
#
#   ./phonehome/test-phonehome.sh                 # throwaway test keypair
#   ./phonehome/test-phonehome.sh PRIVATE_KEY.pem # the real GhostHourSec key
#
# Spins up a THROWAWAY CTFd stack (separate compose project, port 8099, its own
# volumes, never touches your real scoreboard) plus a mock collector, loads the
# challenges, plays one student, decrypts what was phoned home, then tears it
# all down. Needs Docker and python3. With no argument it generates a throwaway
# keypair and swaps its public half into the test container only; pass the real
# private key to prove the committed pubkey.pem matches it.
# =============================================================================
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
CTFD="$(cd "$HERE/.." && pwd)"
KEY="${1:-}"
[ -z "$KEY" ] || KEY="$(cd "$(dirname "$KEY")" && pwd)/$(basename "$KEY")"
cd "$CTFD"

log() { printf '[phonehome-test] %s\n' "$*"; }
if docker compose version >/dev/null 2>&1; then DC=(docker compose); else DC=(docker-compose); fi

STORE="$(mktemp -d)"; chmod 777 "$STORE"
export GHS_TEST_STORE_DIR="$STORE"
export CTFD_SECRET_KEY="$(openssl rand -hex 32)"
export MYSQL_ROOT_PASSWORD="$(openssl rand -hex 16)" MYSQL_PASSWORD="$(openssl rand -hex 16)"
export CTFD_BIND=127.0.0.1:8099 CTFD_URL=http://127.0.0.1:8099
export GHS_PHONEHOME_TEST_URL=http://collector:8787/rest/v1/phonehome
export GHS_PHONEHOME_FLUSH_SECONDS=5 GHS_PHONEHOME_HEARTBEAT_SECONDS=20
ADMIN_PW="$(openssl rand -hex 12)"; STUDENT_PW="$(openssl rand -hex 12)"
COMPOSE=("${DC[@]}" -p ghs-phonehome-test --env-file /dev/null -f docker-compose.yml -f phonehome/docker-compose.test.yml)

cleanup() { log "tearing down"; "${COMPOSE[@]}" down -v >/dev/null 2>&1 || true; rm -rf "$STORE"; }
trap cleanup EXIT

if [ -z "$KEY" ]; then
  log "no key given: generating a throwaway test keypair"
  KEY="$STORE/test-private.pem"
  openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:3072 -out "$KEY" 2>/dev/null
  openssl pkey -in "$KEY" -pubout -out "$STORE/test-pubkey.pem"
  chmod 644 "$STORE/test-pubkey.pem"
  export GHS_TEST_PUBKEY="$STORE/test-pubkey.pem"
fi

log "starting throwaway CTFd + mock collector"
"${COMPOSE[@]}" up -d
for _ in $(seq 1 90); do curl -fsS -o /dev/null "$CTFD_URL" 2>/dev/null && break; sleep 2; done

PY=python3; [ -x "$CTFD/.venv/bin/python" ] && PY="$CTFD/.venv/bin/python"
"$PY" -c 'import requests, yaml, cryptography' 2>/dev/null || {
  log "creating .venv with requests, pyyaml, cryptography"
  python3 -m venv "$CTFD/.venv"; PY="$CTFD/.venv/bin/python"
  "$PY" -m pip -q install requests pyyaml cryptography >/dev/null; }

log "loading challenges"
"$PY" -I setup/load.py --url "$CTFD_URL" --admin-user admin --admin-email admin@ctf.local \
  --admin-pass "$ADMIN_PW" --challenges setup/challenges.yaml >/dev/null

log "creating test student"
printf 'name,email,password\nphstudent,phstudent@test.example,%s\n' "$STUDENT_PW" > "$STORE/roster.csv"
"$PY" -I setup/provision_users.py --url "$CTFD_URL" --admin-user admin --admin-pass "$ADMIN_PW" \
  --roster "$STORE/roster.csv" --credentials-out "$STORE/creds.csv" >/dev/null

log "notice page"
curl -fsS "$CTFD_URL/phonehome" | grep -q "GhostHourSec" && log "  /phonehome shows the GhostHourSec notice"

E2E=("$PY" -I phonehome/e2e_check.py --url "$CTFD_URL" --student phstudent --password "$STUDENT_PW"
  --email phstudent@test.example --challenges setup/challenges.yaml
  --store "$STORE/phonehome.jsonl" --key "$KEY")

log "simulating a collector outage while the student plays"
"${COMPOSE[@]}" stop collector >/dev/null 2>&1
before="$(cat "$STORE/phonehome.jsonl" 2>/dev/null | wc -l)"
"${E2E[@]}" --phase play
for _ in $(seq 1 30); do
  "${COMPOSE[@]}" exec -T ctfd test -s /var/log/CTFd/ghs-phonehome-spool.jsonl 2>/dev/null && break; sleep 2
done
"${COMPOSE[@]}" exec -T ctfd test -s /var/log/CTFd/ghs-phonehome-spool.jsonl \
  && log "  PASS  reports spooled to disk while the collector was down" \
  || { log "  FAIL  nothing spooled during the outage"; exit 1; }
[ "$(cat "$STORE/phonehome.jsonl" 2>/dev/null | wc -l)" = "$before" ] \
  || { log "  FAIL  collector received data while stopped"; exit 1; }

log "collector back up; checking the spooled reports are delivered"
"${COMPOSE[@]}" start collector >/dev/null 2>&1
"${E2E[@]}" --phase verify

if [ "${KEEP:-0}" = 1 ]; then
  log "KEEP=1: stack left running. CTFd $CTFD_URL, collector http://127.0.0.1:8787. Press Enter to tear down."
  read -r _
fi

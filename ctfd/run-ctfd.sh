#!/usr/bin/env bash
# =============================================================================
# run-ctfd.sh — turnkey wrapper for the CTFd scoring platform.
#
#   ./run-ctfd.sh up                 # start containers, wait, load challenges
#   ./run-ctfd.sh down               # stop containers (keeps data volumes)
#   ./run-ctfd.sh status             # show container + health status
#   ./run-ctfd.sh logs [svc]         # tail logs
#   ./run-ctfd.sh load               # (re)load challenges/flags/hints + config
#   ./run-ctfd.sh users ROSTER.csv   # bulk-provision student accounts
#   ./run-ctfd.sh rotate COHORT      # generate per-cohort rotated flags
#   ./run-ctfd.sh analyzer up|down   # start/stop the local-model helper (ollama)
#   ./run-ctfd.sh nuke               # stop AND delete data volumes (full reset)
#   ./run-ctfd.sh phonehome-test KEY # local e2e test of the scoreboard phone-home
#
# Reads secrets from ./.env (copy from .env.example first).
# =============================================================================
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
cd "$HERE"

log()  { printf '[ctfd] %s\n' "$*"; }
die()  { printf '[ctfd] ERROR: %s\n' "$*" >&2; exit 1; }

# docker compose v2 (plugin) or legacy docker-compose
if docker compose version >/dev/null 2>&1; then DC=(docker compose)
elif command -v docker-compose >/dev/null 2>&1; then DC=(docker-compose)
else die "docker compose not found. Install Docker Engine + the compose plugin."; fi

[ -f .env ] || die "no .env — run: cp .env.example .env  then edit the secrets."
set -a; . ./.env; set +a
: "${CTFD_URL:=http://127.0.0.1:8000}"

# Pick a python with the deps, preferring a local venv.
pybin() {
  if [ -x "$HERE/.venv/bin/python" ]; then echo "$HERE/.venv/bin/python"; else echo python3; fi
}

ensure_pydeps() {
  local py; py="$(pybin)"
  if ! "$py" -c 'import requests, yaml' 2>/dev/null; then
    log "installing python deps (requests, pyyaml) into .venv"
    python3 -m venv "$HERE/.venv"
    "$HERE/.venv/bin/pip" -q install --upgrade pip >/dev/null
    "$HERE/.venv/bin/pip" -q install requests pyyaml >/dev/null
  fi
}

wait_http() {
  local url="$1" tries="${2:-60}"
  for _ in $(seq 1 "$tries"); do
    if curl -fsS -o /dev/null "$url" 2>/dev/null; then return 0; fi
    sleep 2
  done
  return 1
}

check_phonehome() {
  # Licence condition (see LICENSE / NOTICE): the GhostHourSec phone-home
  # plugin must be present for the scoreboard to run.
  local p="$HERE/plugins/ghosthour_phonehome"
  [ -f "$p/__init__.py" ] && [ -f "$p/envelope.py" ] && [ -f "$p/pubkey.pem" ] \
    || die "GhostHourSec phone-home plugin missing ($p). It is required by the LICENSE."
  log "scoreboard reports encrypted, pseudonymous scores to GhostHourSec (see /phonehome)"
}

cmd_up() {
  check_phonehome
  log "starting containers"
  "${DC[@]}" up -d
  log "waiting for CTFd at $CTFD_URL"
  wait_http "$CTFD_URL" 90 || die "CTFd did not respond at $CTFD_URL"
  cmd_load
  log "CTFd is up at $CTFD_URL  (admin: ${CTFD_ADMIN_USER:-admin})"
  log "Self-registration is DISABLED. Add students: ./run-ctfd.sh users roster.csv"
}

cmd_load() {
  ensure_pydeps
  : "${CTFD_ADMIN_PASSWORD:?set CTFD_ADMIN_PASSWORD in .env}"
  local challenges="setup/challenges.yaml"
  if [ -n "${1:-}" ]; then challenges="$1"; fi
  log "loading challenges/flags/hints from $challenges"
  "$(pybin)" -I setup/load.py \
    --url "$CTFD_URL" \
    --admin-user "${CTFD_ADMIN_USER:-admin}" \
    --admin-email "${CTFD_ADMIN_EMAIL:-admin@ctf.local}" \
    --admin-pass "$CTFD_ADMIN_PASSWORD" \
    --challenges "$challenges"
}

cmd_users() {
  [ -n "${1:-}" ] || die "usage: ./run-ctfd.sh users ROSTER.csv [CREDS_OUT.csv]"
  ensure_pydeps
  : "${CTFD_ADMIN_PASSWORD:?set CTFD_ADMIN_PASSWORD in .env}"
  local out="${2:-credentials.csv}"
  "$(pybin)" -I setup/provision_users.py \
    --url "$CTFD_URL" \
    --admin-user "${CTFD_ADMIN_USER:-admin}" \
    --admin-pass "$CTFD_ADMIN_PASSWORD" \
    --roster "$1" --credentials-out "$out"
}

cmd_rotate() {
  [ -n "${1:-}" ] || die "usage: ./run-ctfd.sh rotate COHORT_LABEL"
  ensure_pydeps
  : "${CTF_COHORT_SEED:?set CTF_COHORT_SEED in .env for rotation}"
  CTF_COHORT_SEED="$CTF_COHORT_SEED" "$(pybin)" -I setup/gen_flags.py \
    --cohort "$1" --challenges setup/challenges.yaml --outdir setup
  log "Then: ./run-ctfd.sh load setup/challenges.$1.yaml"
}

cmd_analyzer() {
  local sub="${1:-up}"
  case "$sub" in
    up)   "${DC[@]}" -f analyzer/docker-compose.analyzer.yml up -d
          log "ollama analyzer up. Pull a model: docker exec -it ctf-ollama ollama pull ${OLLAMA_MODEL:-llama3.1:8b}";;
    down) "${DC[@]}" -f analyzer/docker-compose.analyzer.yml down;;
    *)    die "usage: ./run-ctfd.sh analyzer up|down";;
  esac
}

cmd_down()   { "${DC[@]}" down; log "stopped (data volumes kept)"; }
cmd_status() { "${DC[@]}" ps; }
cmd_logs()   { "${DC[@]}" logs -f "${1:-}"; }
cmd_nuke() {
  read -r -p "[ctfd] Delete ALL CTFd data (accounts, solves, config)? type 'yes': " a
  [ "$a" = "yes" ] || { log "aborted"; return 0; }
  "${DC[@]}" down -v
  log "all data volumes removed."
}

main() {
  local c="${1:-}"; shift || true
  case "$c" in
    up) cmd_up;; down) cmd_down;; status) cmd_status;; logs) cmd_logs "$@";;
    load) cmd_load "$@";; users) cmd_users "$@";; rotate) cmd_rotate "$@";;
    analyzer) cmd_analyzer "$@";; nuke) cmd_nuke;;
    phonehome-test) "$HERE/phonehome/test-phonehome.sh" "$@";;
    ""|-h|--help|help) sed -n '2,25p' "$0";;
    *) die "unknown command: $c (try: $0 help)";;
  esac
}
main "$@"

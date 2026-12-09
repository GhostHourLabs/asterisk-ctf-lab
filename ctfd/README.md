# CTFd scoring & hint platform — Asterisk PBX CTF

The scoreboard for the lab: progressive **point-costing hints**, flag submission
for all stages, **decaying scores**, per-cohort **flag rotation**, and the
anti-cheat that stops hint-farming. Plus an optional **local-model** helper that
explains captures to students (verified, never leaks flags).

> Authorized educational lab only.

## Why this is where anti-cheat lives

GhostHourSec's question: *"How do we stop a student burning all the hints, then making a
new account to score a full pot?"*

Hint-farming only works if a student can **restart clean with a new identity**.
The exploits themselves stay realistic (no planted shortcuts — the flags still
have to be earned on the VMs). We close the identity loophole on the platform:

1. **Self-registration is DISABLED** *(primary control)*. Instructors create
   every account (`run-ctfd.sh users roster.csv`). A student cannot mint a fresh
   identity, so the hint penalty is permanently tied to the one real person.
   Enforced two ways: CTFd config **and** the `REGISTRATION_VISIBILITY=private`
   container env (defence in depth).
2. **Decaying / dynamic scoring** — every challenge is a `dynamic` type, so late
   and re-submitted solves are worth less (`initial → minimum` over `decay`
   solves). Grinding hints then re-solving never recovers full points.
3. **Permanent per-user accounting** — in CTFd, hint unlocks and solves are
   per-account and permanent; combined with (1) the penalty can't be shed.
4. **Per-cohort flag rotation** — `gen_flags.py` derives fresh flags from a
   secret seed, so a dumped answer key from a prior class is useless.

> **Future (GitHub Pages sim):** that version has no server and no SSO, so
> control (1) won't exist there. Parked — it needs a different approach
> (e.g. signed per-student bundles / client attestation). The challenge/flag/
> hint content here is reusable; only the identity + scoring enforcement must be
> rethought. See the project memory note.

## What's here

```
docker-compose.yml          CTFd + MariaDB + Redis (pinned tags)
.env.example                secrets template -> copy to .env
run-ctfd.sh                 turnkey: up/down/status/load/users/rotate/analyzer/nuke
validate.sh / validate_ctfd.py   static checks (no Docker needed)
setup/
  challenges.yaml           authoritative challenges + flags + graduated hints
  load.py                   loads it into CTFd (idempotent); sets anti-abuse config
  provision_users.py        bulk-create student accounts from a roster CSV
  gen_flags.py              per-cohort flag rotation (+ target-flags.<cohort>.env)
  roster.example.csv        roster format
analyzer/
  docker-compose.analyzer.yml   optional ollama server (local model)
  analyze.py                explain captures to students; verified; never leaks flags
  README.md
```

## Host requirements

Docker Engine + the Compose plugin (`docker compose`). Runs **on the QEMU host**
(or any machine students can browse to) — *not* on the isolated lab hub. Python3
is used by the setup scripts; `run-ctfd.sh` auto-creates a `.venv` with
`requests`+`pyyaml` the first time.

## Quickstart

```bash
cd ctf-lab/ctfd
cp .env.example .env         # then edit: set strong CTFD_SECRET_KEY, admin &
                             # DB passwords (openssl rand -hex 32)
./run-ctfd.sh up             # start containers, run first-time setup, load the
                             # challenges/flags/hints, apply anti-abuse config
```

Open `http://127.0.0.1:8000` and log in as the admin from `.env`. To expose it
to the classroom, set `CTFD_BIND=<host-lan-ip>:8000` (ideally behind TLS).

Add students (self-registration is off, so you must):

```bash
cp setup/roster.example.csv roster.csv    # edit: name,email[,password]
./run-ctfd.sh users roster.csv creds.cohort-A.csv
# creds.cohort-A.csv gets each student's generated password — hand out privately.
```

## Per-cohort flag rotation

```bash
# set CTF_COHORT_SEED in .env (secret, unique per class), then:
./run-ctfd.sh rotate 2026A
# -> setup/challenges.2026A.yaml      (load into CTFd)
# -> setup/target-flags.2026A.env     (give to the TARGET VM build to plant)
./run-ctfd.sh load setup/challenges.2026A.yaml
```

The same seed drives both the planted flags and the CTFd flags, so they match.
**Both the target build and CTFd must use the same seed/cohort.** Without
rotation, the default static flags in `challenges.yaml` match the current
`target/FLAGS.md` answer key.

## Local-model capture helper (optional)

```bash
./run-ctfd.sh analyzer up
docker exec -it ctf-ollama ollama pull llama3.1:8b   # or a larger local model
# on the dumper, feed a capture summary through it:
/opt/ctf/sip-summary.sh /var/captures/lab-*.pcap | \
    OLLAMA_URL=http://<host>:11434 python3 -I analyzer/analyze.py
```

It explains the SIP/SDP/SRTP conceptually. Output is **verified** against
deterministic facts extracted from the capture, and **flags are redacted** before
the model sees them and scrubbed from the output. See `analyzer/README.md`.

## Scoreboard phone-home (GhostHourSec)

The lab is free to copy and use **as long as the scoreboard keeps reporting to
GhostHourSec** (see the root `LICENSE` and `NOTICE`). The CTFd plugin
`plugins/ghosthour_phonehome` does that. It is mounted into the CTFd container
by `docker-compose.yml`, and `run-ctfd.sh up` refuses to start without it.

**What it sends:** flag submissions (correct / wrong), hint unlocks and a
scoreboard snapshot, with accounts as pseudonyms (HMAC of the internal account
number with a per-installation secret). No names, e-mails, IPs or flag text.
Students can read this at `/phonehome` on the scoreboard.

**How:** events are captured as CTFd writes them, batched every 60 s (plus a
snapshot every 15 min from one worker), encrypted with the embedded GhostHourSec
public key (`pubkey.pem`; RSA-OAEP-SHA256 wraps a fresh AES-256-GCM key per
report) and POSTed to the hardcoded collector. If the collector is down, the
encrypted reports are spooled to `/var/log/CTFd/ghs-phonehome-spool.jsonl` and
retried. Scoring is never blocked by it.

**Where it goes:** a Supabase table (`phonehome/supabase.sql`) that only stores
ciphertext; the anon key in the plugin can insert and read ciphertext only.
The GhostHourSec dashboard (https://ghosthourlabs.github.io/scoreboard/,
source in the GhostHourLabs.github.io repo at `scoreboard/index.html`) fetches the rows and decrypts them **in the browser** with the
private key, which is never uploaded anywhere.

```
plugins/ghosthour_phonehome/   the CTFd plugin (+ envelope.py, pubkey.pem)
phonehome/supabase.sql         collector table + insert-only RLS
phonehome/test-phonehome.sh    local end-to-end test (throwaway stack, port 8099)
phonehome/e2e_check.py         plays a student, decrypts, asserts privacy
phonehome/mock_collector.py    local stand-in for Supabase
phonehome/decrypt.py           offline decrypt with the private key
phonehome/keygen.py            make/rotate the keypair (private key never committed)
```

Test it locally (needs Docker; no secrets):

```bash
./phonehome/test-phonehome.sh                      # throwaway test keypair
./phonehome/test-phonehome.sh ~/secure/ghs-phonehome-private.pem  # real key
# KEEP=1 leaves the stack + mock collector up so you can open the dashboard:
#   <GhostHourLabs.github.io>/scoreboard/index.html?collector=http://127.0.0.1:8787/rest/v1/phonehome&apikey=test
```

## Operate

```bash
./run-ctfd.sh status          # container state
./run-ctfd.sh logs ctfd       # tail logs
./run-ctfd.sh load            # re-apply challenges/hints after editing the yaml
./run-ctfd.sh down            # stop (keeps data)
./run-ctfd.sh nuke            # DANGER: wipe all accounts/solves/config
```

## Validate (CI / no Docker)

```bash
./validate.sh                 # bash+python syntax, YAML, challenge consistency
```

This is also picked up by the lab-wide `../common/validate.sh` run.

## Flag / point map

| Stage | Challenge | Points (initial→min) | Hints (cost each) |
|------:|-----------|----------------------|-------------------|
| 1 | Recon | 10→5 | 2×2 |
| 2 | CTI signaling | 20→8 | 3×4 |
| 3 | SRTP via SDES (easy) | 30→12 | 7,7,8 |
| 4 | SRTP via DTLS-SRTP (hard) | 50→25 | 5×~8 |
| 5 | Replay (bonus) | 20→8 | 3×5 |

Flag values live in `setup/challenges.yaml` (and mirror `../target/FLAGS.md`).
Hint wording mirrors `../target/HINTS.md`; hints are ordered with prerequisites
so cheaper hints unlock before the revealing ones.

# Progressive hints & scoring

Each flag offers tiered hints; **taking a hint deducts points**. Hint text below
is curated and correct, so scoring never depends on model output. The attacker's
local `analyst.sh` can *elaborate* a hint offline, but students verify it against
the ground-truth facts the tool prints (see `docs/TESTING.md`).

Suggested deduction: **−10% / −25% / −50%** of the flag's value for tiers 1/2/3.

## Stage 1 — Recon
1. The service you want speaks on a well-known UDP port used by IP phones.
2. Try `nmap -sU -p 5060 --script sip-methods 10.13.37.10`.
3. Run `/opt/ctf/sip-enum.sh 10.13.37.10`; read the `svmap` output.

## Stage 2 — Enumeration + SIP auth crack
1. Not every extension number exists; the server answers differently for real ones.
2. `svwar` enumerates extensions; `svcrack` brutes the password.
3. The passwords are weak (think PIN-length / the extension itself). Point a small
   wordlist at `svcrack`.

## Stage 3 — Traffic dump
1. The dumper sees everything on the hub — you just have to be recording.
2. `sudo systemctl start ctf-capture`, trigger a call, then stop and look in
   `/var/captures/`.
3. `/opt/ctf/victim-call.sh both` makes both calls happen now.

## Stage 4 — CTI signaling analysis
1. The interesting metadata is in the SDP of the call setup.
2. `/opt/ctf/sip-summary.sh <pcap>` — look at the `a=crypto` and the AMI events.
3. The 120→700 call hands you the SRTP key in clear; the 121→701 call does not.

## Stage 5a — Crack SRTP (SDES, easy)
1. For the 120 call, the media key is sitting in the signaling you just read.
2. That base64 after `inline:` is the SRTP master key|salt.
3. `/opt/ctf/srtp-crack.sh <pcap>` pulls it and decrypts for you.

## Stage 5b — Crack SRTP (DTLS-SRTP, hard, higher points)
1. The 121 call's key is NEVER in the signaling, and it can't be brute-forced.
   Ask *why* DTLS-SRTP is normally safe — and what it relies on.
2. It trusts the `a=fingerprint` in the SDP. That SDP rode over **cleartext,
   unauthenticated SIP**. What could an on-path attacker do to it?
3. Active MITM: get on-path (`mitm/arpspoof.py`), swap the fingerprint to your own
   cert (`mitm/sip-mitm.py` + `mitm/dtls-keyexport.sh`), terminate DTLS on both
   legs, export each leg's SRTP key, decrypt. `mitm/run-mitm.sh` walks it.

> Any genuine attacker technique that recovers the media is a valid solve (guided
> or fully manual MITM, or via a cracked account that grants media access).

## Stage 6 — Extract the message
1. The flag is spoken in the call audio, not in text.
2. `/opt/ctf/extract-media.sh <decrypted.pcap>` → a WAV. Listen to it.
3. Offline transcribe: `/opt/ctf/transcribe.sh stream-0.wav` (verify by ear).

## Stage 7 — Replay the message
1. SRTP without replay protection accepts packets it has seen before.
2. `rtp-replay.py raw --pcap <cap> --dst 10.13.37.10 --dport <port>` resends the
   captured media verbatim.
3. Or inject fresh audio: `rtp-replay.py inject --wav msg.wav ...`.

## Anti-abuse (burn hints, re-register for full score?)
This is enforced by the **scoreboard**, not the VMs. Recommended (own thread):
- Use **CTFd** — native per-hint cost + accounts.
- **Disable self-registration**; instructors provision accounts (this is a known
  class, not a public event).
- Use **per-team dynamic flag instances** so a fresh account gets a different flag
  and still carries its own recorded hint penalty — copying a teammate's flag or
  re-registering doesn't dodge the deduction.

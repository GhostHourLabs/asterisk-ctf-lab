# Learning path — what each level teaches

This is the student-facing map of the lab. It does **not** list the commands
that solve each stage; that would make the lab a copy-paste exercise. Instead it
tells you, per level, **what you are attacking, what to look for, and why it
works** — so you learn the protocol, not a recipe. The exact flag values and the
instructor solve notes live only in the target's answer key (`target/FLAGS.md`,
spoilers, instructor-only).

The levels are a ladder: each one assumes you understood the one before it. Do
them in order. The tools on the attacker and dumper boxes are **primitives** —
each does one real step and expects you to know which step you are on, what to
feed it, and how to read what it returns. None of them is a "solve" button.

## The ladder

| # | Level | Difficulty | Box | What you must understand to earn it |
|---|-------|-----------|-----|-------------------------------------|
| 1 | Recon | easy | attacker | How SIP announces itself. Every SIP responder tells you things about itself; find the service and read what it volunteers. |
| 2 | CTI signaling | medium | dumper / attacker | What the PBX's management plane is, that it can run in cleartext, and what a management client sees once it is trusted. |
| 3 | SRTP via SDES | medium-hard | dumper → attacker | How SDES keys SRTP: the key travels in the signaling. Find it, understand which direction of media it protects, and decrypt that media. |
| 4 | SRTP via DTLS | hard | attacker | Why DTLS-SRTP resists passive capture (forward secrecy), and why its *trust* — not its crypto — is the weakness on an unauthenticated SIP path. This level chains several skills. |
| 5 | Replay | bonus | attacker | Why a protocol with no freshness/nonce binding accepts a message it has already seen. |

Each level builds on the last: you cannot capture the SRTP for level 3/4 until
you can place/trigger and record a call (level 3's capture step relies on the
recon and signaling understanding from 1–2), and level 4 only makes sense once
you have seen how level 3's key reaches you *in the clear* and asked "what if it
didn't?".

## Level 1 — Recon

**Goal.** Find the telephony service on the target and get it to describe
itself. **Think about:** which transport and port IP phones use, and what a SIP
responder puts in its responses that it did not have to. The flag is a piece of
information the service leaks about itself — you are practising the habit of
reading every field a service hands you, not hunting a string.

## Level 2 — CTI signaling

**Goal.** Reach the PBX's computer-telephony/management interface and read what
it emits. **Think about:** Asterisk has more than one management surface, some of
which can speak in cleartext on well-known ports, and some of which accept
well-known default credentials. If the channel is cleartext, you do not even need
the credentials — the dumper can show you the traffic. Decide whether you are
going to *authenticate* to it or *observe* it, and what each choice costs you.

## Level 3 — SRTP via SDES (the key is in the signaling)

**Goal.** Recover and play back the encrypted media on the call that uses SDES
keying. **Think about:**

- SRTP encrypts the audio, but SDES negotiates the master key **in the SDP, in
  the clear**. So the "hard" part is not crypto — it is knowing to read the
  signaling you already captured.
- Media has a direction. The flag audio is spoken by the party that *answered*
  the call, encrypted with the key *it* announced. Decrypting the wrong
  direction (or with the caller's key) gives you noise. Work out which SDP, from
  which IP, carries the key you need.
- The flag is **spoken** in the audio. Decrypting gets you cleartext RTP;
  turning that into something you can hear, and reading the flag off it, is the
  rest of the level.

The attacker's `srtp-crack.sh` will do the SRTP decryption **once you hand it the
key you recovered** — it will not find the key for you. `extract-media.sh` turns
cleartext RTP into audio; `transcribe.sh` offers an offline transcript you still
verify by ear.

## Level 4 — SRTP via DTLS (no key leak — this is the hard one)

**Goal.** Recover the media on the call that uses DTLS-SRTP keying, where the key
is **never** in the signaling. **Think about:**

- DTLS-SRTP negotiates the key inside the handshake with ECDHE (forward
  secrecy). A passive capture cannot be decrypted after the fact, and the key
  cannot be brute-forced. So passive sniffing — your whole approach in level 3 —
  does not work here. That is deliberate.
- The weakness is **trust, not crypto**. Each side decides which peer certificate
  to trust from the `a=fingerprint` in the SDP, and that SDP rode over
  **cleartext, unauthenticated SIP**. Ask yourself: who controls what each party
  sees in that SDP?
- Earning this flag chains several skills, not one tool: get on the network path,
  rewrite the trust material so both legs trust *you*, terminate DTLS on each leg,
  export the correct direction's key, then decrypt → extract → transcribe. Each
  is a separate primitive under `mitm/`. `mitm/run-mitm.sh` prints a **map of the
  stages and the question each one poses** — it runs nothing for you.

> **Every realistic attacker technique that recovers this media is a valid
> solve** (per GhostHourSec) — a full active MITM, a by-hand MITM, or a
> credential pivot (register as an endpoint you have cracked and terminate DTLS
> as a legitimate peer). They differ in effort, not in legitimacy. The credential
> pivot still leaves you to decrypt and read the audio yourself.

Because this path is the realistic one and the one that requires the most
chained understanding, it is worth the **most points**. Hints are available but
each one deducts (see `docs/HINTS.md`).

## Level 5 — Replay (bonus)

**Goal.** Make the target act on a message it has already processed. **Think
about:** which SIP method here produces a response when its body carries a
particular value, and what a protocol *without* a nonce or timestamp binding does
when it sees that same message a second time. Capturing a legitimate instance and
resending it is the whole idea; `rtp-replay.py` is the mechanism.

## Moving captures between boxes

There is no internet in `lab` mode, but the hub still carries traffic between the
VMs. Getting a pcap from the dumper to the attacker is part of operating the lab;
work out a transfer that stays on the isolated segment.

## Scoring

Levels are worth more as they demand more understanding; the DTLS path (level 4)
carries the highest award because it is the realistic, multi-skill attack. Taking
a hint deducts from that level's value. The scoreboard (`ctfd/`) enforces the
point costs and the anti-farming controls — see `docs/HINTS.md`.

# Learning path — what each stage teaches

> **Public, student-facing.** This is the map of the lab. It does **not** list
> the commands that solve each stage, any credential, key, magic word, or flag
> value — that would make the lab a copy-paste exercise (and anything printed
> here can be pasted straight into an AI). It tells you, per stage, **what you
> are attacking, what to look for, and why it works**, so you learn the protocol
> rather than a recipe. The exact flag values and instructor solve notes live
> only in the answer key (`target/FLAGS.md`), which is not shipped to students.

The stages are a ladder: each one assumes you understood the one before it. Do
them in order. The attacker/dumper tools are **primitives** — each does one real
step and expects you to know which step you are on, what to feed it, and how to
read what it returns.

## The ladder

| # | Stage | Difficulty | Box | What you must understand to earn it |
|---|-------|-----------|-----|-------------------------------------|
| 1 | Recon | easy | attacker | How SIP announces itself; find the service and read what it volunteers. |
| 2 | CTI signaling | medium | dumper / attacker | What the PBX's management plane is, that it can run in cleartext, and what a management client sees once it is trusted. |
| 3 | SRTP via SDES | medium-hard | dumper → attacker | How SDES keys SRTP: the key travels in the signaling. Find it, understand which direction of media it protects, and decrypt that media. |
| 4 | SRTP via DTLS-SRTP | hard | attacker | Why DTLS-SRTP resists passive capture (forward secrecy), and why its *trust* — not its crypto — is the weakness on an unauthenticated SIP path. |
| 5 | Replay | bonus | attacker | Why a protocol with no freshness/nonce binding accepts a message it has already seen. |

## Stage 1 — Recon
**Goal.** Find the telephony service on the target and get it to describe
itself. **Think about:** which transport and port IP phones use, and what a SIP
responder puts in its responses that it did not have to. The flag is a piece of
information the service leaks about itself — you are practising the habit of
reading every field a service hands you.

## Stage 2 — CTI signaling
**Goal.** Reach the PBX's computer-telephony/management interface and read what
it emits. **Think about:** Asterisk has more than one management surface, some of
which can speak in cleartext on well-known ports, and some of which accept
well-known default credentials. If the channel is cleartext, you do not even need
the credentials — the dumper can show you the traffic. Decide whether you will
*authenticate* to it or *observe* it, and what each choice costs you.

## Stage 3 — SRTP via SDES (the key is in the signaling)
**Goal.** Recover and play back the encrypted media on the call that uses SDES
keying. **Think about:**
- SRTP encrypts the audio, but SDES negotiates the master key in the SDP, in the
  clear. The "hard" part is not crypto — it is knowing to re-read the signaling
  you already captured.
- Media has a direction. The flag audio is spoken by the party that *answered*
  the call, encrypted with the key *it* announced. Decrypting the wrong direction
  gives you noise. Work out which SDP, from which IP, carries the key you need.
- The flag is **spoken** in the audio: 24 letters, each one A, T, G or C, read out
  with the phonetic alphabet. Decryption gets you cleartext RTP; turning
  that into something you can hear, and reading the flag off it, is the rest of
  the stage.

The attacker's SRTP tool decrypts the media **once you hand it the key you
recovered** — it will not find the key for you. A media-extraction tool turns
cleartext RTP into audio; an offline transcriber offers a transcript you still
verify by ear.

## Stage 4 — SRTP via DTLS-SRTP (no key leak — this is the hard one)
**Goal.** Recover the media on the call that uses DTLS-SRTP keying, where the key
is **never** in the signaling. **Think about:**
- DTLS-SRTP negotiates the key inside the handshake with forward secrecy. A
  passive capture cannot be decrypted after the fact, and the key cannot be
  brute-forced. Your whole Stage-3 approach does not work here — deliberately.
- The weakness is **trust, not crypto**. Each side decides which peer certificate
  to trust from a value in the SDP, and that SDP rode over cleartext,
  unauthenticated SIP. Who controls what each party sees in that SDP?
- Earning this flag chains several skills, not one tool: get on the network path,
  rewrite the trust material so both legs trust *you*, terminate DTLS on each leg,
  export the correct direction's key, then decrypt → extract → transcribe. Each
  is a separate primitive under `mitm/`; the guided map prints the *shape* of the
  attack and the question each step poses — it runs nothing for you.

> **Every realistic attacker technique that recovers this media is a valid
> solve** — a full active MITM, a by-hand MITM, or a credential pivot (become a
> legitimate endpoint and terminate DTLS as a trusted peer). They differ in
> effort, not in legitimacy. The credential pivot still leaves the decrypt/
> extract/listen chain to you.

Because this path is the realistic one and demands the most chained
understanding, it is worth the **most points**. Hints are available but each one
deducts (see [HINTS.md](HINTS.md)).

## Stage 5 — Replay (bonus)
**Goal.** Make the target act on a message it has already processed. **Think
about:** which SIP method here produces a response when its body carries a
particular value, and what a protocol *without* a nonce or timestamp binding does
when it sees that same message a second time. Capturing a legitimate instance and
resending it is the whole idea.

## Moving captures between boxes
There is no internet in `lab` mode, but the hub still carries traffic between the
VMs. Getting a pcap from the dumper to the attacker is part of operating the lab;
work out a transfer that stays on the isolated segment.

## Scoring
Stages are worth more as they demand more understanding; the DTLS path (Stage 4)
carries the highest award. Taking a hint deducts from that stage's value. The
scoreboard (`ctfd/`) enforces the point costs and the anti-farming controls —
see [HINTS.md](HINTS.md) and [ANTI-AI.md](ANTI-AI.md).

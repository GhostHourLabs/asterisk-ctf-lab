# Progressive hints & scoring

> **Public, student-facing.** This file is served from the repo (GitHub Pages),
> so it deliberately contains **no commands, credentials, crack modes, magic
> words, keys or flag values**. Hints here *guide thinking* — they move you from
> "I'm stuck" to "I know what to try next", never to "paste this". The exact
> solve steps live only in the instructor answer key (`target/FLAGS.md`), which
> is not part of the student materials.

Each stage offers tiered hints, and **taking a hint deducts points**. A hint is
meant to unstick your reasoning, not hand you a recipe. If you can solve a stage
purely by reading its hints, the hints are too strong — tell the instructor.

The attacker box ships local tooling (`man <tool>` and the first lines of each
script tell you what it needs and why). Those tools are **primitives**: each
does one real step and expects you to know which step you are on and what to
feed it. None of them is a "solve" button.

Suggested deduction: **−10% / −25% / −50%** of the stage's value for tiers 1/2/3.

## Stage 1 — Recon
1. A SIP responder rarely stays quiet about itself. What does it volunteer in
   *every* response that it did not strictly have to? (Think headers.)
2. One well-known UDP port, one simple request method, then read the response
   field that names the software. (`man nmap`, `man sngrep`.)

## Stage 2 — CTI signaling
1. Besides placing calls, the PBX exposes a management/automation plane — more
   than one, in fact, on well-known ports.
2. At least one of those planes runs in cleartext. If it does, what do you
   actually need to read it — valid credentials, or just a seat on the wire? The
   dumper can give you the second.
3. What a *trusted* management client receives is the point, and here it arrives
   on a recurring schedule, not only when you ask.

## Stage 3 — SRTP via SDES
1. The call to the SDES endpoint is encrypted — step back and ask how its media
   key was *agreed*. SDES is named for doing that one specific way.
2. That key did not travel secretly. Re-read the **signaling** for this call;
   the key is a field in the session description (SDP).
3. Getting noise instead of audio? Media has a direction. Work out whose key you
   hold and which stream (which source) it protects, and match it to the party
   that *answered* the call.

## Stage 4 — SRTP via DTLS-SRTP (the hard one)
Any genuine attacker technique that recovers the media is a valid solve — a full
active MITM, a by-hand MITM, or becoming a legitimate party to the call.
1. Your Stage-3 move will fail here by design. Ask *why* DTLS-SRTP is normally
   considered safe against a passive sniffer, and the one thing it relies on
   being honest.
2. The media key is negotiated inside the handshake (forward secrecy): not in
   the signaling, not brute-forceable. But the handshake trusts a value that
   *was* in the signaling, and that signaling had no integrity protection. Which
   value, and who could see or alter it in transit?
3. To change what each party sees, you first have to sit between them. On a
   shared segment, how does one host insert itself into two others' conversation?
4. Once both legs trust *your* identity, you terminate the encryption yourself,
   one leg at a time, and hold key material per direction. Only one direction
   carries the flag audio — decide which before you decrypt.
5. *Different route, same flag:* if you can take part in the secure call as a
   legitimate endpoint instead of eavesdropping, you need not be in the middle
   at all. What would let you register and join as a trusted party? (Recovering a
   weak secret is in scope; the decrypt/extract/listen chain is still yours.)

## Stage 5 — Replay (bonus)
1. One SIP method here is answered only when its body carries a particular value.
2. The target never checks that a message is *fresh*. If you have captured a
   legitimate instance of that exchange, what stops you from presenting it again?

## Anti-abuse (burn hints, re-register for full score?)
Enforced by the **scoreboard** (`ctfd/`), not the VMs:
- **CTFd** — native per-hint cost + per-account accounting.
- **Self-registration disabled** — instructors provision accounts, so a hint
  penalty sticks to the real person and a "fresh account" dodge is impossible.
- **Per-instance flag rotation** — a dumped answer key, a teammate's flag, or a
  flag an AI produced from someone else's writeup does not validate on your own
  lab. See [ANTI-AI.md](ANTI-AI.md).

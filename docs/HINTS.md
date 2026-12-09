# Progressive hints & scoring

Each level offers tiered hints, and **taking a hint deducts points**. The hints
are written to *guide thinking*, not to hand over steps: a hint should move you
from "I'm stuck" to "I know what to try next", never to "paste this". None of
them prints a command line, a flag, or a key — those stay in the instructor
answer key. If you find yourself able to solve a level purely by reading its
hints, the hints are too strong; tell the instructor.

The attacker's local `analyst.sh` can *elaborate* a hint offline, but it prints
the capture's ground-truth facts first and tells you to verify its reading
against them — scoring never depends on model output.

Suggested deduction: **−10% / −25% / −50%** of the level's value for tiers 1/2/3.

## Level 1 — Recon
1. A SIP responder rarely stays quiet about itself. What does it put in its
   responses that it did not strictly have to?
2. One well-known UDP port, one simple request method, and read the response
   header that names the software.

## Level 2 — CTI signaling
1. The PBX has a management/automation plane as well as its call plane. More than
   one, in fact — on well-known ports.
2. At least one of those planes can run in **cleartext**. If it does, what do you
   actually need in order to read what it emits — credentials, or just a seat on
   the wire?
3. Think about what a legitimate management client *receives* once it is trusted
   — the interesting thing here arrives on a recurring schedule, not on demand.

## Level 3 — SRTP via SDES
1. The call to the SDES endpoint is encrypted — but step back: how was the media
   key agreed? SDES is named for the fact that it does this one specific way.
2. That key did not travel secretly. Re-read the **signaling** for this call; the
   key is sitting in a field of the session description.
3. You have the key, but your decryption is noise. Media has a direction — whose
   key is this, and which stream (which source) is encrypted with it? Match the
   key to the party that answered the call.

## Level 4 — SRTP via DTLS (keep it hard)
Any genuine path counts (active MITM, by-hand MITM, or a credential pivot).
1. Your level-3 approach — find the key in the signaling, decrypt — will fail
   here, by design. Ask *why* DTLS-SRTP is normally considered safe against a
   sniffer, and what single thing it relies on being honest.
2. The key is negotiated inside the handshake (forward secrecy), so it is not in
   the signaling and cannot be brute-forced. But the handshake trusts a value
   that *was* in the signaling — and that signaling had no integrity protection.
   Which value, and who got to see/alter it in transit?
3. To abuse that trust you must first be in a position to alter what each party
   sees. On a shared segment, how does one host end up in the middle of two
   others' conversation?
4. Once you are in the middle and both legs trust *your* identity, you terminate
   the encryption yourself — once per leg. You now hold key material per
   direction. Only one direction carries the flag audio; decide which before you
   decrypt.
5. *Different route, same flag:* if you can become a legitimate party to the
   secure call rather than an eavesdropper, you don't need to be in the middle at
   all. What would let you register and place/answer that call as a trusted
   endpoint? (The rest — decrypt, extract, listen — is still yours to do.)

## Level 5 — Replay (bonus)
1. One SIP method here is answered only when its body says a particular word.
2. The target does nothing to confirm a message is *fresh*. If you have seen a
   legitimate one, what stops you from presenting it again?

## Anti-abuse (burn hints, re-register for full score?)
This is enforced by the **scoreboard**, not the VMs. Recommended (own thread):
- Use **CTFd** — native per-hint cost + accounts.
- **Disable self-registration**; instructors provision accounts (this is a known
  class, not a public event), so a hint penalty sticks to the real person.
- Use **per-cohort flag rotation** so a dumped answer key from a prior run, or a
  teammate's flag, does not help — and the recorded hint penalty still applies.

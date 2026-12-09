# Graduated Hints (for a point-deducting hint system)

Each level has hints ordered least→most revealing. Load them into the scoring
platform (e.g. CTFd "hints") so unlocking one **deducts** from that level's
award. Suggested deduction is a % of the level's points; tune to taste.

> Philosophy (per GhostHourSec): the exploit paths are **realistic — no planted
> shortcuts**. Hints guide *thinking*, with increasing specificity, but never
> print a command, a credential, a key, or a flag. A student who reads every
> hint should understand what to attempt and why; they should still have to
> carry it out. Full spoilers belong in `FLAGS.md` (instructor-only), not here.

## Anti–hint-farming (how to stop "burn all hints, then re-score on a new account")

Hints are only worth gaming if a student can restart clean. Close that off at
the platform, not the VM:

1. **No open registration.** Instructor pre-creates accounts (or SSO against the
   school directory). A new identity can't be self-minted, so hint penalties
   stick to the real person. *(Primary control.)*
2. **Decaying/dynamic scoring** so late and re-submitted solves are worth less.
3. **One attempt context**: in CTFd, hint unlocks and solves are per-user/team
   and permanent; combined with (1) the penalty cannot be shed.
4. **Flag rotation per cohort**: rebuild flags per class (the target supports
   re-randomising), so a dumped answer key from a prior run is useless.

> Scope note: this is a **scoring-platform** feature, not part of the target VM.
> Recommend CTFd with self-registration disabled.

---

## Level 1 — Recon  (deduct ~20% / hint)
1. A SIP responder rarely stays quiet about itself. What does it volunteer in
   every response that it did not strictly have to?
2. One well-known UDP port, one simple request method, and read the response
   header that names the software.

## Level 2 — CTI signaling  (deduct ~20% / hint)
1. Besides placing calls, the PBX exposes a management/automation plane — on a
   well-known port, and in this build, in the clear.
2. If that plane is cleartext, decide what you actually need to read it: valid
   credentials, or just a position on the wire. The lab lets you do either.
3. What a trusted management client *receives* is the point — and here it arrives
   on a recurring schedule, not only when you ask.

## Level 3 — SRTP via SDES  (deduct ~25% / hint)
1. The call to the SDES endpoint is encrypted. Step back and ask how its media
   key was agreed — SDES is defined by doing that one specific way.
2. That key did not travel secretly. Re-read the **signaling** for this call; the
   key is a field in the session description.
3. Your decryption is noise? Media has a direction. Work out whose key you hold
   and which stream (which source) it protects, and match it to the party that
   answered.

## Level 4 — SRTP via DTLS  (deduct ~15% / hint — keep it hard)
Any realistic path counts (MITM, by-hand MITM, or a credential pivot).
1. Your level-3 move will fail here by design. Ask *why* DTLS-SRTP is normally
   safe against a sniffer, and the one thing it relies on being honest.
2. The media key is negotiated inside the handshake (forward secrecy): not in the
   signaling, not brute-forceable. But the handshake trusts a value that *was* in
   the signaling, and that signaling had no integrity protection. Which value,
   and who could see or change it in transit?
3. To change what each party sees, you first have to sit between them. On a shared
   segment, how does one host insert itself into two others' conversation?
4. Once both legs trust *your* identity, you terminate the encryption yourself,
   one leg at a time, and hold key material per direction. Only one direction
   carries the flag audio — decide which before decrypting.
5. *Alternative (pivot):* if you can become a legitimate party to the secure
   call rather than an eavesdropper, you need not be in the middle at all. What
   would let you register and take part as a trusted endpoint? (Recovering a weak
   secret is in scope — but the decrypt/extract/listen chain is still yours.)

## Level 5 — Replay (bonus)  (deduct ~25% / hint)
1. One SIP method here is answered only when its body carries a particular word.
2. The target never checks that a message is *fresh*. If you have captured a
   legitimate one, what stops you presenting it again?

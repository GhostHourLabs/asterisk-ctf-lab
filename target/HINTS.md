# Graduated Hints (for a point-deducting hint system)

Each stage has hints ordered least→most revealing. Load them into the scoring
platform (e.g. CTFd "hints") so unlocking one **deducts** from that stage's
award. Suggested deduction is a % of the stage's points; tune to taste.

> Philosophy (per GhostHourSec): the exploit paths are **realistic — no planted
> shortcuts**. Hints only guide technique; they never hand over a flag.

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
> It belongs to the lab's flag-submission/scoring piece (still an open choice in
> the project: manual self-check vs CTFd). Recommend CTFd with self-registration
> disabled. Coordinator asked to route this.

---

## Stage 1 — Recon  (deduct ~20% / hint)
1. The PBX answers SIP on UDP/5060. What does it tell you about itself in every
   response? (think headers)
2. Send an `OPTIONS` and read the `User-Agent` (sngrep, or `nmap --script
   sip-methods`).

## Stage 2 — CTI signaling  (deduct ~20% / hint)
1. There's a second management service on a well-known Asterisk TCP port.
2. It's AMI on 5038, cleartext. Default FreePBX-style creds get you in; then
   watch the events.
3. Log in as `admin`, wait ≤60s for the recurring `UserEvent`.

## Stage 3 — SRTP via SDES  (deduct ~25% / hint)
1. The "secure" call to 700 is encrypted — but how was the key exchanged?
2. SDES puts the SRTP key in the SIP/SDP in the clear. Find the `a=crypto` line
   in your capture.
3. Feed that inline key to `srtp-crack.sh`, then `extract-media.sh` the result.

## Stage 4 — SRTP via DTLS  (deduct ~15% / hint — keep it hard)
Any realistic path counts (MITM, manual MITM, or SIP-auth pivot).
1. The 701 call is DTLS-SRTP: the key is inside the handshake (ECDHE/forward
   secrecy), so passive sniffing and brute force are out. Attack the trust, not
   the crypto.
2. The DTLS `a=fingerprint` rides in the **cleartext SIP/SDP** with no integrity
   protection. Whoever controls what each party sees in that SDP controls which
   certificate is trusted.
3. Get on the path — ARP-spoof both legs on the hub (arpspoof/ettercap/scapy).
4. Rewrite each side's `a=fingerprint` to your own cert and run a DTLS-SRTP MITM
   proxy; you then hold both legs' SRTP keys → decrypt → the flag is spoken.
5. *Alternative (pivot):* crack ext 121's password (hashcat `-m 11400` on the
   captured SIP digest), register as a second contact, and just dial 701 over
   your own DTLS leg.

## Stage 5 — Replay (bonus)  (deduct ~25% / hint)
1. One SIP method here triggers a response when its body is a magic word.
2. It's a SIP `MESSAGE` with body `UNLOCK`. Capture a legit one…
3. …and replay it from the attacker — there's no nonce/timestamp binding.

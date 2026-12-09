# Target — Flag Answer Key (SPOILERS)

> Instructor only. Flag values are planted in `cloud-init-user-data.yaml`
> (edit there to change them). Suggested points reflect difficulty.

| # | Stage | Pts | Flag | Lives in | Weakness |
|---|-------|----:|------|----------|----------|
| 1 | Recon | 10 | `FLAG{r3c0n_s1p_ua_b4nn3r}` | SIP `User-Agent` header | Info leak in signaling |
| 2 | CTI signaling | 20 | `FLAG{cti_4mi_us3r3v3nt}` | AMI `UserEvent`, TCP/5038 | Cleartext AMI + default cred |
| 3 | SRTP via **SDES** | 30 | `FLAG{srtp_sd3s_k3y_1n_sdp}` | SRTP call to ext 700 | Key in cleartext SDP `a=crypto` |
| 4 | SRTP via **DTLS** | 50 | `FLAG{dtls_srtp_cr4ck3d_vi4_cr3ds}` | DTLS-SRTP call to ext 701 | Fingerprint rides in cleartext SIP → on-path MITM (no leak) |
| 5 | Replay (bonus) | 20 | `FLAG{r3pl4y3d_s1p_m3ss4g3}` | Reply to a replayed SIP MESSAGE | No replay/nonce protection |

## Credentials planted on the target

| Ext | Secret | Role | Cracks via |
|-----|--------|------|-----------|
| 100 | 100 | phone | svcrack / guess (pin==ext) |
| 101 | 1234 | phone | svcrack numeric |
| 102 | 0000 | phone | default svcrack smoke wordlist |
| 120 | 120 | **SDES** SRTP endpoint | svcrack (pin==ext) |
| 121 | voip2024 | **DTLS-SRTP** endpoint | hashcat `-m 11400` on captured digest |
| AMI `admin` | amp111 | CTI (TCP/5038) | known default / sniff |
| ARI `ariuser` | ariuser | CTI surface (HTTP/8088) | known default / sniff |

## Solve paths

**Stage 1 — Recon.** `nmap -sU -p5060 --script sip-methods 10.13.37.10` (or
`svmap`/`sngrep`); read `User-Agent: Asterisk PBX FLAG{...}` in any response.

**Stage 2 — CTI (AMI).** Log into AMI with `admin`/`amp111` on TCP/5038 (or
sniff it on the dumper); within 60 s the beacon `UserEvent` arrives carrying the
flag. ARI on 8088 (`ariuser`/`ariuser`) is a second CTI surface.

**Stage 3 — SRTP via SDES (easy).** The dumper captures a call to ext 700. The
SDES master key is in the SDP `a=crypto` line in the cleartext SIP → recover it
(`sip-summary.sh`) and decrypt the SRTP (`srtp-crack.sh`) → `extract-media.sh`
→ the flag is spoken in the WAV.

**Stage 4 — SRTP via DTLS (hard).** Realistic, **no planted leak**. DTLS-SRTP
uses ECDHE (forward secrecy), so a passive capture can't be decrypted and the
key can't be brute-forced. The weakness is trust, not crypto: the peer DTLS
cert is **not verified out-of-band** (`dtls_verify=no`), and in any case the
`a=fingerprint` only ever rides in the **cleartext SIP/SDP** with no integrity
protection — so an on-path attacker controls which cert is trusted.

**All realistic paths to this flag are valid solves** (per GhostHourSec). Any of:
- **Active MITM.** ARP-spoof onto the path on the hub, rewrite the SDP
  `a=fingerprint` to the attacker's cert, terminate/relay DTLS on both legs, and
  recover both SRTP keys → decrypt the call to 701.
- **Manual MITM.** Same, done step-by-step by hand (good for teaching).
- **SIP-auth pivot.** Crack ext 121's digest (`voip2024`, hashcat `-m 11400`),
  register as a second contact, and dial 701 directly over your own DTLS leg —
  credential compromise of the secure line. (701 lives only in 121's context,
  so this flag stays tied to the DTLS endpoint either way.)

Guided, point-costing hints for all of these: [HINTS.md](HINTS.md).
> **Knock-on:** the "no leak" choice changes the attacker box — its
> `srtp-dtls-decrypt.sh` (leaked-key `--keylog`/`--srtp-key`) no longer applies;
> the attacker thread needs an active **DTLS-MITM** tool. Flagged to coordinator.

**Stage 5 — Replay (bonus).** Capture a SIP `MESSAGE` with body `UNLOCK`, replay
it from the attacker (`sipexer`/saved packet) → the reply body is the flag.
Needs a reachable MESSAGE sender; kept as a bonus (see target README).

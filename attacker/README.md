# Attacker / red-team box

The toolkit students drive to earn the attack-path flags. Authorized,
isolated-lab use only.

## Boot
```bash
../common/download-base-image.sh     # once (shared with the dumper)
./run-attacker.sh provision          # first boot: installs toolkit (needs internet)
#   cloud-init runs install-extra.sh (sipvicious + srtp-decrypt); then poweroff
./run-attacker.sh lab                # sandboxed exercise run
```
Console login: `ctf` / `ctf`. IP `10.13.37.30` on `lab0`.

## In-guest tools (`/opt/ctf/`)
These are **primitives**, not solve buttons. Each does one real step and expects
you to know which step you are on and what to feed it. Reading the first dozen
lines of any script tells you what it needs and why.
- **`sip-enum.sh <ip> [range] [wordlist]`** — nmap SIP scripts + sipvicious
  `svmap`/`svwar`/`svcrack` for recon and enumeration (levels 1–2). Read its
  output; it does not tell you which results matter.
- **`srtp-crack.sh <pcap> --key <inline-b64> [outdir]`** — *level 3 (SDES)*:
  decrypts the SRTP media **once you supply the SDES key you recovered** from the
  signaling. It will not find the key for you — that is the level.
- **`mitm/` — *level 4 (DTLS-SRTP), the real active attack*** (no key leak; see
  `docs/FLAGS.md`):
  - `mitm/run-mitm.sh` — prints a **map of the attack's stages** and the question
    each one poses. It runs nothing and fills in no arguments.
  - `mitm/arpspoof.py <a> <b> [iface]` — ARP-poison onto the path.
  - `mitm/sip-mitm.py` — SDP/fingerprint rewriter (target has `dtls_verify=no`).
  - `mitm/dtls-keyexport.sh fingerprint|serve|connect` — attacker DTLS endpoint;
    prints the exported SRTP key|salt.
  - `mitm/dtls-cred-extract.sh` — credential-pivot primitive: terminates DTLS as
    a cracked endpoint and **exports the leg's key material**. It stops there;
    decrypt/extract/transcribe is still yours.
- **`srtp-dtls-decrypt.sh <pcap> (--keylog F | --srtp-key B64) [outdir]`** —
  decrypt SRTP once a key is in hand (from a MITM leg).
- **`cti-crack.sh <log|pcap> [wordlist]`** — crack SIP/CTI account hashes
  (`john`/`hashcat`); helps the account-access route, **not** an SRTP key leak.
- **`extract-media.sh <pcap> [outdir]`** — decrypted RTP → WAV (stage 6).
- **`transcribe.sh <wav>`** — *local* offline speech-to-text (whisper.cpp) for the
  flag audio; verify by ear.
- **`analyst.sh <pcap>`** — *local* LLM tutor (needs `CTF_MODELS=full`); prints the
  tshark ground truth first, then a grounded reading you verify against it.
- **`rtp-replay.py`** — replay attacks (stage 7):
  ```bash
  # resend captured packets byte-for-byte (works on SRTP if replay protection is off)
  ./rtp-replay.py raw    --pcap cap.pcap --dst 10.13.37.10 --dport 10000
  # inject fresh cleartext RTP built from a WAV (16-bit/8 kHz mono)
  ./rtp-replay.py inject --wav msg.wav   --dst 10.13.37.10 --dport 10000 --pt 0
  ```

## Installed via apt
`nmap sngrep tshark sox scapy sipp build-essential cmake libsrtp2-dev libpcap-dev
john hashcat wordlists openssl iptables curl`.
`install-extra.sh` adds `sipvicious` (venv) + builds `srtp-decrypt`;
`install-models.sh` adds local models (whisper by default; `CTF_MODELS=full` for ollama).

## Scope
Point tools only at `10.13.37.10` (the lab target). The box has no internet in
`lab` mode by design.

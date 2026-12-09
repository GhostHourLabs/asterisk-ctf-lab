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
- **`sip-enum.sh <ip> [range] [wordlist]`** — nmap SIP scripts + sipvicious
  `svmap`/`svwar`/`svcrack` (stages 1–2).
- **`srtp-crack.sh <pcap> [outdir]`** — *stage 5a (easy, SDES)*: recovers the SDES
  key from the captured SDP and decrypts SRTP to `outdir/decrypted.pcap`.
- **`mitm/` — *stage 5b (hard, DTLS-SRTP), the real active attack*** (no key
  leak; see `docs/FLAGS.md`):
  - `mitm/run-mitm.sh` — guided walk-through of the whole attack.
  - `mitm/arpspoof.py <a> <b> [iface]` — ARP-poison onto the path.
  - `mitm/sip-mitm.py` — SDP/fingerprint rewriter (optional: target has `dtls_verify=no`).
  - `mitm/dtls-keyexport.sh fingerprint|serve|connect` — attacker DTLS endpoint;
    prints the exported SRTP key|salt.
- **`srtp-dtls-decrypt.sh <pcap> (--keylog F | --srtp-key B64) [outdir]`** —
  decrypt SRTP once a key is in hand (from the MITM leg, or SDES).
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

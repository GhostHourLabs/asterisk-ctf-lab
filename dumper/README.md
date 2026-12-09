# Dumping / capture server

Passively records the lab segment and helps dissect what it caught. Does no
attacking and holds no keys.

## Boot
```bash
../common/download-base-image.sh     # once
./run-dumper.sh provision            # first boot: installs tools (needs internet)
#   wait for cloud-init to finish, then power off (sudo poweroff)
./run-dumper.sh lab                  # sandboxed exercise run
```
Console login: `ctf` / `ctf`. IP `10.13.37.20` on `lab0`.

## In-guest tools (`/opt/ctf/`)
- **`capture.sh`** — rotating pcap of SIP/RTP/SRTP + AMI(5038)/ARI(8088/8089).
  Runs as the `ctf-capture` systemd service (enabled, not auto-started):
  ```bash
  sudo systemctl start ctf-capture    # begin recording  (stage 3)
  sudo systemctl stop  ctf-capture
  ls /var/captures/                   # lab-YYYYMMDD-HHMMSS.pcap
  ```
  Tunables via env: `IFACE OUT SIZE_MB KEEP`.
- **`sip-summary.sh <pcap>`** — SIP requests/responses, SDP media + any SDES
  `a=crypto` keys, and cleartext AMI frames (stage 4).
- **`extract-media.sh <pcap> [outdir]`** — pull RTP streams and decode to WAV
  (assumes PCMU/8 kHz). Use on **cleartext** RTP, or on the decrypted pcap the
  attacker produces.
- **`victim-call.sh [sdes|dtls|both]`** — headless baresip auto-caller that
  places the capturable calls to the target (SDES: ext120→700, DTLS-SRTP:
  ext121→701). Config in `/etc/ctf-baresip/`. Runs on a 5-minute timer
  (`ctf-victim-call.timer`, enabled); run it now for an immediate call.
  Mirrored from `../target/autocaller/` (the target thread owns that content).

## Notes
- Capture is promiscuous on purpose — the QEMU hub delivers all frames here.
- The dumper hosts the victim softphone so encrypted media crosses the hub; it
  is still passive for capture. (Could live on a separate helper instead — see
  the thread. The media is sniffable wherever the caller runs.)
- Nothing leaves the box in `lab` mode; copy pcaps to the attacker over the hub
  with `scp` (see `docs/FLAGS.md`).

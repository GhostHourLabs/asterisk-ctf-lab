# Target — Exploitable Asterisk CTI/SIP PBX

The deliberately vulnerable PBX students attack. It fits the shared lab
framework in this repo: addressing, network, and boot modes come from
[`../common/lib.sh`](../common/lib.sh); see
[`../docs/TOPOLOGY.md`](../docs/TOPOLOGY.md).

> ⚠️ **Authorized training lab only.** Every weakness is intentional. In `lab`
> mode the VM has no WAN nic, so there is no route off the isolated hub
> (`10.13.37.0/24`). Never attach it to a real network.

## What it exposes

- **SIP** UDP/5060, cleartext, weak digest creds (exts 100/101/102/120/121).
- **CTI = AMI** TCP/5038 cleartext, default cred `admin`/`amp111`, with a
  60 s `UserEvent` beacon. **ARI** HTTP/8088 (`ariuser`/`ariuser`) as a second
  CTI surface.
- **Two SRTP keying paths:** ext **120 = SDES** (key in cleartext SDP → easy)
  and ext **121 = DTLS-SRTP** (key negotiated encrypted → hard; reached by
  cracking the SIP digest hash with hashcat).
- Flags for recon, CTI signaling, both SRTP cracks, and SIP MESSAGE replay.
  Values + full solve paths: **[FLAGS.md](FLAGS.md)** (spoilers).

## Zero to running

Fully automated — four commands from a bare Linux host to a booted, flag-planted
target. The whole lab is one command (`../lab.sh all`); the steps below drive the
target VM by hand. (Minimal footprint: thin qcow2 overlays on two shared base
images — Debian genericcloud for dumper/attacker, Ubuntu noble for this target,
which needs the distro `asterisk` package Debian doesn't ship.)

```bash
# 0) one-time: preflight the host (RAM/disk/CPU/KVM) + install deps (qemu, seed
#    builder, curl). Resource checks run before anything is installed.
../common/preflight.sh

# 1) one-time: fetch + checksum-verify the base images (shared)
../common/download-base-image.sh

# 2) first boot WITH internet so cloud-init installs Asterisk, generates the
#    DTLS cert + flag audio, plants flags, and runs an in-guest self-test:
./run-target.sh provision
#    It auto-powers-off when provisioning finishes (so lab.sh can detect it);
#    the console shows the self-test summary + "CTF-SELFTEST target RESULT=OK",
#    also saved in the guest at /var/log/ctf-selftest.log

# 3) every exercise run after that: isolated, sandboxed hub nic only (no internet)
./run-target.sh lab
```

Console login (instructor, not a CTF cred): **`ctf` / `ctf`**. Asterisk CLI:
`sudo asterisk -rvvv`.

## Testing

```bash
./test-target.sh            # static checks: YAML parses, scripts lint, every
                            # flag + config + dialplan context present (no VM)
./test-target.sh --boot     # also provisions a THROWAWAY copy in a VM and waits
                            # for the in-guest self-test (needs qemu/KVM + net)
```

The build also self-tests itself on first boot: `/opt/ctf/selftest.sh` runs at
the end of provisioning and checks that Asterisk is up, all five endpoints
loaded, `res_srtp` present, the SDES/DTLS/decoy audio exists, the DTLS cert is
generated, the beacon timer is enabled, SIP/AMI/ARI are listening, and the
secure-announcement contexts are wired. It prints `SELFTEST: OK` (or
`SELFTEST: FAILURES`) and writes `/var/log/ctf-selftest.log`.

## Troubleshooting

| Symptom | Cause / fix |
|---------|-------------|
| Boots very slowly | No KVM. `../common/preflight.sh` reports this; enable VT-x/AMD-V, or expect slow TCG. |
| `provision` can't install packages | `provision` mode needs internet (user-mode NAT nic). Check the host has outbound access; `lab` mode is offline by design. |
| `res_srtp.so not found` in the log | libsrtp missing — the package list installs `libsrtp2-1`; re-run `provision`. |
| No SRTP call to capture | The victim auto-caller must run on the **dumper**, not the target (see below). |
| Self-test shows FAILURES | Read `/var/log/ctf-selftest.log` and `/var/log/ctf-provision*`; usually a package or network hiccup on first boot — re-run `provision`. |
| VMs can't see each other | All three must use the same hub (`mcast=230.13.37.1:13370` via `common/lib.sh`) and boot in `lab` (or `provision`) together. |

## Verify it's live (from the attacker VM)

```bash
nmap -sU -p5060 --script sip-methods 10.13.37.10   # Stage 1 banner
nc 10.13.37.10 5038                                # AMI greeting (Stage 2)
```
On the target console:
```bash
sudo asterisk -rx "pjsip show endpoints"
sudo asterisk -rx "module show like srtp"          # res_srtp loaded?
sudo systemctl status cti-beacon.timer
```

## Generating the SRTP flag calls (important)

Stages 3–4 need an SRTP call *on the wire* for the dumper to capture. That call
must originate from a **second VM** (a call placed on the target would stay on
loopback and never hit the hub). The ready-made generator is in
[`autocaller/`](autocaller/) and is meant to run on the **dumper (.20)**:

```bash
sudo apt-get install -y baresip
sudo mkdir -p /etc/ctf-baresip
sudo cp autocaller/baresip-accounts /etc/ctf-baresip/accounts
sudo cp autocaller/baresip-config   /etc/ctf-baresip/config
BARESIP_CONF=/etc/ctf-baresip ./autocaller/victim-call.sh both   # SDES + DTLS
```

It registers as ext 120 (SDES) and 121 (DTLS-SRTP) and calls 700/701, which
speak the two SRTP flags. Run it on a timer for a steady stream of calls.

> This victim-caller logically belongs with the dumper VM. I've shipped it here
> so the target is self-contained; it should be dropped onto the dumper (or a
> small 4th "softphone" helper). Raised with the coordinator so the dumper
> thread picks it up.

## Open items / assumptions (confirm)

1. **DTLS = realistic active MITM, no leak** (decided). Ext 121 has
   `dtls_verify=no`, so an on-path attacker MITMs the DTLS-SRTP handshake — no
   planted key anywhere. This **changes the attacker box**: its
   `srtp-dtls-decrypt.sh` (leaked-key `--keylog`/`--srtp-key`) no longer applies;
   it needs an active DTLS-MITM tool. Flagged to the coordinator for the attacker
   thread. Graduated hints for this stage are in [HINTS.md](HINTS.md).
2. **DTLS endpoint password** is `voip2024` (crackable with hashcat `-m 11400`) —
   a reward on the enum/crack path, not required for the media MITM. Swap for a
   class wordlist entry if you prefer.
3. **ARI** (8088) is enabled as a secondary CTI surface with a weak cred but has
   no dedicated flag yet — say if you want one there too.
4. Replay (Stage 5) is wired as a bonus; needs a reachable MESSAGE sender.
5. Codec is **PCMU/8 kHz** (matches the dumper's `extract-media.sh`).

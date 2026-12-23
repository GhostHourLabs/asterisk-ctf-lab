# Asterisk CTF — target, capture & attacker sandboxes

Provisioning for all three QEMU VMs in the Asterisk PBX capture-the-flag lab:
the exploitable Asterisk CTI/SIP **target**, the **dumping server** (traffic
capture + signaling/media analysis), and the **attacker box** (SIP enumeration,
SRTP decryption, RTP/SRTP replay).

**Authorized educational lab only.** Everything runs on one isolated virtual
network with no route off the QEMU host during exercises.

**Your computer stays protected.** In lab mode the VMs can only reach each
other: one hub network pinned to the host loopback, no NAT/tap/bridge, QEMU in
a seccomp sandbox as your normal user, and a default-deny firewall inside
every VM. Nothing on your LAN can reach them and they cannot reach your
services, LAN or the internet. Run `./lab.sh audit` to check it on your
machine, and read [docs/SECURITY.md](docs/SECURITY.md) for host-side advice.

> **No system is safe: verify it yourself before you start.** Follow
> [docs/SECURITY.md → Verify it yourself](docs/SECURITY.md#verify-it-yourself)
> to check on your own machine that the firewall rules don't leak and that the
> only thing leaving your computer is the encrypted scoreboard report, with no
> data from your system in it. Compare with
> [our test results](docs/SECURITY.md#our-test-results).

## Layout
```
lab.sh     one-command orchestrator (deps/fetch/validate/provision/up/verify/...)
common/    shared bash lib, base-image fetch, host preflight, static validator
target/    cloud-init + run-target.sh  (vulnerable Asterisk; FLAGS.md answer key)
dumper/    cloud-init + run-dumper.sh  (capture, sip-summary, extract, victim caller)
attacker/  cloud-init + run-attacker.sh (sip-enum, srtp-crack, mitm/, rtp-replay,
           local models: transcribe.sh / analyst.sh)
ctfd/      scoring & hint platform (Docker Compose): point-costing hints,
           decaying scores, flag rotation, anti-hint-farming, local-model helper
docs/      TOPOLOGY, FLAGS, RUNBOOK, TESTING, HINTS, SECURITY (host safety),
           ANTI-AI (resisting AI-assisted cheating; per-instance flag rotation)
```

## Scoreboard
The VMs are the lab; `ctfd/` is the scoreboard students submit to. It runs on
the host (Docker), not on the isolated hub. Self-registration is disabled
(instructor-provisioned accounts) to stop hint-farming. See `ctfd/README.md`:
```bash
cd ctfd && cp .env.example .env   # set secrets
./run-ctfd.sh up                  # start + load challenges/flags/hints
./run-ctfd.sh users roster.csv    # create student accounts
```

## Host requirements
Linux QEMU host. `./lab.sh deps` installs them on Debian/Ubuntu
(`qemu-system-x86`, `qemu-utils`, `cloud-image-utils`, `socat`, `curl`). KVM
(`/dev/kvm`) is used if present; otherwise it falls back to slow TCG.

**RAM: provision each VM with at least 3 GB (`VM_RAM_MB=3072`).** The attacker
box compiles `whisper.cpp` during first boot; at the 1 GB runtime default the
compiler is OOM-killed (`cc1plus` killed, whisper never built) and cloud-init
reports a failed provision. 3 GB is a *provision-time* requirement — once built,
the VMs run fine at the default. Budget ~9 GB free on the host to provision all
three at once (or provision them one at a time). Example:
```bash
VM_RAM_MB=3072 ./lab.sh provision        # build-heavy first boot
./lab.sh up                               # normal run (1 GB default is fine)
```

## Quickstart (zero to lab)
```bash
cd ctf-lab
VM_RAM_MB=3072 ./lab.sh all   # deps -> fetch -> validate -> provision -> verify
./lab.sh up                   # boot all three in sandboxed lab mode
./lab.sh status
./lab.sh audit                # confirm the VMs are sealed off from your host/LAN
```
See `docs/RUNBOOK.md` for details, `docs/FLAGS.md` for the stage-by-stage run,
`docs/TESTING.md` for how it self-verifies. (The individual `run-<vm>.sh
provision|lab` scripts still work for driving one VM by hand with a live console.)

## Conventions (see docs/TOPOLOGY.md)
Isolated hub net `10.13.37.0/24`; target `.10`, dumper `.20`, attacker `.30`.
SIP/5060 cleartext, CTI = AMI (5038) + ARI (8088), PCMU audio. SRTP is keyed
**both** ways, and per GhostHourSec every realistic attack path is a valid solve:
**SDES** (ext 120 — key in signaling, easy flag) and **DTLS-SRTP** (ext 121 —
no key leak; cracked by an active on-path MITM that abuses the unauthenticated
cleartext SIP, harder flag, higher points).

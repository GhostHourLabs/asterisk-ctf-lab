# Asterisk CTF — target, capture & attacker sandboxes

Provisioning for all three QEMU VMs in the Asterisk PBX capture-the-flag lab:
the exploitable Asterisk CTI/SIP **target**, the **dumping server** (traffic
capture + signaling/media analysis), and the **attacker box** (SIP enumeration,
SRTP decryption, RTP/SRTP replay).

**Authorized educational lab only.** Everything runs on one isolated virtual
network with no route off the QEMU host during exercises.

## Layout
```
lab.sh     one-command orchestrator (deps/fetch/validate/provision/up/verify/...)
common/    shared bash lib, base-image fetch, host preflight, static validator
target/    cloud-init + run-target.sh  (vulnerable Asterisk; FLAGS.md answer key)
dumper/    cloud-init + run-dumper.sh  (capture, sip-summary, extract, victim caller)
attacker/  cloud-init + run-attacker.sh (sip-enum, srtp-crack, mitm/, rtp-replay,
           local models: transcribe.sh / analyst.sh)
office01/  cloud-init + run-office01.sh   (fullchain: compromised office workstation,
           vulnerable helpdesk LFI, planted pivot creds)
voiceops01/cloud-init + run-voiceops01.sh (fullchain: dual-homed voice-ops bastion,
           nftables segmentation; vulnerable + hardened profiles)
ctfd/      scoring & hint platform (Docker Compose): point-costing hints,
           decaying scores, flag rotation, anti-hint-farming, local-model helper
docs/      TOPOLOGY, FLAGS, RUNBOOK, TESTING, HINTS,
           THREAT_MODEL, SCENARIOS, DEFENDER, VALIDATION (fullchain)
```

## Two scenarios (profiles)
The lab ships two tracks over the same PBX — pick one with `LAB_PROFILE`:

- **`voice-foothold`** (default) — the original 3-VM lab: the attacker box is
  already on the voice VLAN and goes straight at the PBX. **Unchanged.**
- **`fullchain`** — adds `office01` + `voiceops01` for a realistic *assumed
  breach* kill-chain: a phished foothold on an office workstation → helpdesk LFI
  for credential access → pivot through a voice-ops bastion → reach the voice
  VLAN → the same voice stages. One wall (office LAN ↔ voice VLAN) enforced by
  the bastion's firewall, with vulnerable and hardened variants.

```bash
./lab.sh all                         # voice-foothold (default), 3 VMs
LAB_PROFILE=fullchain ./lab.sh all   # fullchain, 5 VMs  (or: ./lab.sh --profile fullchain all)
```
See `docs/SCENARIOS.md`, `docs/THREAT_MODEL.md`, `docs/DEFENDER.md`,
`docs/VALIDATION.md`. The default profile is unaffected by any of this.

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

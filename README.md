# Asterisk CTF — target, capture & attacker sandboxes

A self-contained, capture-the-flag lab for teaching red-team VoIP skills against
an Asterisk PBX: SIP recon, CTI (AMI/ARI) signaling, traffic capture, SRTP
cracking (SDES **and** DTLS-SRTP), and RTP replay. Everything runs as QEMU VMs
on one isolated virtual network with **no route off the host** during exercises.

**Authorized educational use only.**

## One command, zero to running lab

```bash
git clone https://github.com/ghosthourlabs/asterisk-ctf-lab.git
cd asterisk-ctf-lab
./lab.sh all            # default voice-foothold profile (3 VMs)
```

`./lab.sh all` does **everything**: host preflight (RAM/disk/CPU/KVM), install
missing host packages, download + checksum the base images, static-validate
every script/config, provision each VM (cloud-init installs the tools, runs a
self-test, powers off), then boot every VM in the sandboxed lab network.

```bash
./lab.sh status         # which VMs are running
./lab.sh ctfd up        # optional: start the CTFd scoreboard on the host
```

It is safe to re-run; every step is idempotent.

### Two profiles

| Profile | Command | VMs | Scenario |
|---------|---------|-----|----------|
| `voice-foothold` *(default)* | `./lab.sh all` | 3 — target, dumper, attacker | Direct attack on the PBX: recon → CTI → capture → crack SRTP → replay. |
| `fullchain` | `LAB_PROFILE=fullchain ./lab.sh all` | 5 — adds office01, voiceops01 | Assumed-breach kill-chain: office LAN → voice-ops bastion → PBX, then the full voice attack. |

The default profile is unchanged by the fullchain track. (The fullchain VMs and
`LAB_PROFILE` selector land with that track; preflight, docs, and the CTFd flow
here are already profile-aware.)

## System requirements

- **Linux host** with QEMU. KVM (`/dev/kvm`) is strongly recommended — without
  it VMs fall back to slow TCG emulation and the attacker's first-boot
  `whisper.cpp` build becomes very slow.
- Host packages (auto-installed on Debian/Ubuntu by `./lab.sh deps`):
  `qemu-system-x86`, `qemu-utils`, `cloud-image-utils`, `socat`, `curl`.
- Internet access **once**, for host packages, the base images, and the
  in-guest package install during provisioning. Lab mode is fully offline.
- **Docker + the compose plugin** — only if you run the CTFd scoreboard.

### Resource budget

Sized from the lab's configured VM sizing — the orchestrator provisions VMs
**one at a time** (each powers itself off before the next boots), so the
provision-time RAM peak is a *single* VM, while lab mode runs them all at once.

| Profile | Provision RAM peak¹ | Lab-run RAM² | Free disk³ | CPU |
|---------|---------------------|--------------|-----------|-----|
| voice-foothold (3 VMs) | ~3 GB (one VM) | ~3 GB | ~9 GB | 2+ cores (4 comfortable) |
| fullchain (5 VMs) | ~3 GB (one VM) | ~5 GB | ~14 GB | 2+ cores (4 comfortable) |

¹ The attacker box compiles `whisper.cpp` on first boot; `cc1plus` is OOM-killed
at the 1 GB runtime default, so `lab.sh provision` boots each VM at
`PROVISION_RAM_MB` (default **3072**). This is a *provision-time* requirement
only — once built, VMs run fine at the 1 GB `VM_RAM_MB` default.
² All VMs up concurrently at `VM_RAM_MB` (1 GB each) + host overhead.
³ Two shared base images (Debian genericcloud + Ubuntu noble, ~1.2 GB total)
plus one thin qcow2 overlay per VM. `./lab.sh deps` prints the measured
total/available RAM and free disk for your host before anything is installed.

Tune anything via env: `VM_RAM_MB`, `PROVISION_RAM_MB`, `VM_CPUS`,
`VM_DISK_SIZE`, `LAB_ROOT` (where images/overlays live; default `~/asterisk-ctf`).

## Layout

```
lab.sh     one-command orchestrator (deps/fetch/validate/provision/up/verify/ctfd/...)
common/    shared bash lib, base-image fetch, host preflight, static validator
target/    cloud-init + run-target.sh  (vulnerable Asterisk; FLAGS.md answer key)
dumper/    cloud-init + run-dumper.sh  (capture, sip-summary, extract, victim caller)
attacker/  cloud-init + run-attacker.sh (sip-enum, srtp-crack, mitm/, rtp-replay,
           local models: transcribe.sh / analyst.sh)
ctfd/      scoring & hint platform (Docker Compose): point-costing hints,
           decaying scores, flag rotation, anti-hint-farming, local-model helper
docs/      TOPOLOGY, FLAGS, RUNBOOK, TESTING, HINTS
```

## Scoreboard (optional)

The VMs are the lab; `ctfd/` is the scoreboard students submit to. It runs on
the host via Docker, **not** on the isolated hub, so it is a deliberate
follow-up step rather than part of `all`:

```bash
./lab.sh ctfd up                 # seeds ctfd/.env with random secrets, starts
                                 # CTFd, loads challenges/flags/hints
./lab.sh ctfd users roster.csv   # bulk-create student accounts (self-reg is off)
./lab.sh ctfd status             # container health
```

First run generates `ctfd/.env` (gitignored) with strong random secrets; the
admin password is written into that file. To choose your own, copy
`ctfd/.env.example` to `ctfd/.env` and edit before starting. See
`ctfd/README.md`.

## Troubleshooting

- **`No /dev/kvm` / very slow boots** — the host has no KVM. On a physical Linux
  host, enable VT-x/AMD-V in firmware; inside a VM, enable nested virtualization.
  If `/dev/kvm` exists but isn't writable: `sudo usermod -aG kvm "$USER"`, then
  re-login. The lab still works under TCG, just slowly.
- **Provision reports FAIL / `cc1plus` killed on the attacker** — not enough RAM
  at first boot. Re-run with more: `PROVISION_RAM_MB=3072 ./lab.sh provision
  attacker` (the default already does this). On a small host, provision one VM
  at a time.
- **"no space left" during provisioning** — overlays grew past free disk. Point
  the lab at a bigger disk with `LAB_ROOT=/path/with/space ./lab.sh all`, or free
  space and re-run (`./lab.sh clean` removes overlays/seeds, keeps base images).
- **`checksum mismatch` on fetch** — a partial/corrupt download. Delete the
  `.part`/image under `$LAB_ROOT/images` and re-run `./lab.sh fetch`.
- **Host package install declined / non-Debian host** — `deps` prints the exact
  packages; install them, then re-run. Set `LAB_ASSUME_YES=1` to install without
  the prompt (used automatically in non-interactive shells).
- **A VM won't power down** — `./lab.sh down <vm>` sends ACPI then kills; check
  the serial log at `$LAB_ROOT/run/<vm>.serial.log`.
- **CTFd didn't come up** — ensure Docker + the compose plugin are installed and
  running; `./lab.sh ctfd logs` tails the containers. Full reset:
  `./lab.sh ctfd nuke`.
- **Skip or tune the resource preflight** — `LAB_SKIP_RESOURCE_CHECK=1` skips the
  RAM/disk/CPU checks (KVM + package checks still run).

See `docs/RUNBOOK.md` for a step-by-step walkthrough, `docs/FLAGS.md` for the
stage-by-stage run, and `docs/TESTING.md` for how the lab self-verifies. The
individual `run-<vm>.sh provision|lab` scripts still work for driving one VM by
hand with a live console.

## Conventions (see docs/TOPOLOGY.md)

Isolated hub net `10.13.37.0/24`; target `.10`, dumper `.20`, attacker `.30`.
SIP/5060 cleartext, CTI = AMI (5038) + ARI (8088), PCMU audio. SRTP is keyed
**both** ways, and per GhostHourSec every realistic attack path is a valid solve:
**SDES** (ext 120 — key in signaling, easy flag) and **DTLS-SRTP** (ext 121 —
no key leak; cracked by an active on-path MITM that abuses the unauthenticated
cleartext SIP, harder flag, higher points).

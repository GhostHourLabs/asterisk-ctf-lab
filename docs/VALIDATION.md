# Validation & build (fullchain)

How to build the full 5-VM lab cleanly, what a healthy boot looks like, how to
check the planted flags, and how to reset. For the 3-VM voice lab the existing
[`TESTING.md`](TESTING.md) and [`RUNBOOK.md`](RUNBOOK.md) still apply unchanged;
this doc adds the `fullchain`-specific parts.

## 0. Static validation (no VM, no root)

Runs anywhere, including CI. Checks shell + python syntax, that every
cloud-init parses, and that embedded scripts are sane:

```bash
./lab.sh validate
# expect: "ALL STATIC CHECKS PASSED"  (all 5 cloud-inits, all run scripts)
```

## 1. Clean build

```bash
LAB_PROFILE=fullchain ./lab.sh all
# == deps -> fetch -> validate -> provision (5 VMs) -> verify -> up ==
```

`provision` first-boots each VM with a NAT NIC, cloud-init installs tools, then
the guest powers itself off. `office01`/`voiceops01` are thin and build in well
under the attacker's whisper.cpp pole, so the default `PROV_TIMEOUT` is ample.

Requirements beyond the 3-VM lab: nothing new on the host. The two new guests
use the same Debian 12 base image as `dumper`/`attacker` (no extra download).
Each runs happily in the 1 GB `lab`-mode default.

## 2. Expected logs (healthy provision)

`./lab.sh verify` re-reads the serial logs and must report OK for every VM.
The per-VM self-test sentinels to look for in `~/asterisk-ctf/run/<vm>.serial.log`:

```
CTF-SELFTEST target     RESULT=OK
CTF-SELFTEST dumper     RESULT=OK
CTF-SELFTEST attacker   RESULT=OK
CTF-SELFTEST office01   RESULT=OK
CTF-SELFTEST voiceops01 RESULT=OK
```

`office01` additionally prints `office01-dep <name>=ok` lines (helpdesk user is
non-root, deploy conf + key present, agent enabled). `voiceops01` prints
`voiceops01-dep <name>=ok` (svcdeploy user, authorized_keys present, both fw
profile scripts present, sshd enabled).

## 3. Flag checks (planted answer key)

The `fullchain` chain adds two pivot flags (voice-stage flags are unchanged and
covered in [`FLAGS.md`](FLAGS.md) / `target/FLAGS.md`):

| Flag | Planted on | Reachable only after |
|------|-----------|----------------------|
| `FLAG{0ff1ce_h3lpd3sk_lfi}` | `office01:/opt/helpdesk/private/notes.txt` (mode 0640, owner `helpdesk`) | exploiting the helpdesk LFI (not readable by `analyst`) |
| `FLAG{p1v0t_t0_v01ce0ps_jump}` | `voiceops01:/home/svcdeploy/BASTION-README.txt` | landing a shell on the bastion |

Operator spot-check from each guest console (`ctf` / `ctf`):

```bash
# office01: the flag must NOT be readable as analyst, only as helpdesk/root
sudo -u analyst cat /opt/helpdesk/private/notes.txt   # -> Permission denied (correct)
sudo cat /opt/helpdesk/private/notes.txt              # -> FLAG{0ff1ce_h3lpd3sk_lfi}
# voiceops01
cat /home/svcdeploy/BASTION-README.txt                # -> FLAG{p1v0t_t0_v01ce0ps_jump}
```

Rotate flags per cohort with `ctfd/setup/gen_flags.py` as for the voice flags
(wire the two pivot flags into `challenges.yaml` when scoring the fullchain
track — the VM-side planting is independent of CTFd).

## 4. Boundary checks (segmentation holds)

```bash
# voiceops01 must not route, and FORWARD must be drop:
cat /proc/sys/net/ipv4/ip_forward                      # -> 0
sudo nft list ruleset | sed -n '/table inet bastion/,/^}/p'
# office01 (lab mode) egress is contained to the bastion only:
sudo nft list ruleset | sed -n '/table inet office/,/^}/p'
```

In the **vulnerable** profile: bastion `input` accepts tcp/22 on `office0`;
`forward` policy drop. In the **hardened** profile (after `voiceops-harden.sh`):
tcp/22 only from the mgmt host. See [`DEFENDER.md`](DEFENDER.md).

## 5. Reset / teardown

```bash
LAB_PROFILE=fullchain ./lab.sh down     # graceful ACPI shutdown of all 5
LAB_PROFILE=fullchain ./lab.sh clean    # drop overlays+seeds (keeps base image)
```

Re-running `./lab.sh clean` then `all` gives a pristine lab. To reset only the
firewall profile without a rebuild, re-run `voiceops-firewall.sh` on the bastion
(§5 of `DEFENDER.md`).

## Known limitation

As with the rest of the lab, these checks were validated **statically** here (no
KVM in the build container): syntax, YAML, embedded scripts, and the addressing
model all pass. Boot-level and end-to-end pivot testing require a KVM-capable
host — run §1–§4 above there.

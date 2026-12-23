# Runbook — zero to running lab

One orchestrator drives everything: `ctf-lab/lab.sh`. It auto-discovers the VMs
(`target`, `dumper`, `attacker`) by their `cloud-init-user-data.yaml`.

## Fastest path
```bash
cd ctf-lab
./lab.sh all        # deps -> fetch -> validate -> provision -> verify
./lab.sh up         # boot all three in sandboxed lab mode
./lab.sh status
```
`all` is safe to re-run; each step is idempotent.

## What each step does
| Command | Needs root? | Needs internet? | Needs QEMU host? |
|---------|-------------|-----------------|------------------|
| `deps`       | yes (apt) | yes | — |
| `fetch`      | no  | yes (once) | — |
| `validate`   | no  | no  | no |
| `provision`  | no* | yes (apt in guest) | yes |
| `up`/`down`/`status` | no* | no | yes |
| `verify`     | no  | no  | — |
| `audit`      | no  | no  | yes (Linux `/proc`) |
| `clean`      | no  | no  | — |

\* `/dev/kvm` access usually means being in the `kvm` group; otherwise it still
runs under slow TCG.

## How provisioning works (and self-verifies)
- `provision` boots each VM with a temporary NAT nic so cloud-init can install
  packages, then the guest **powers itself off** (`power_state: poweroff`).
- Just before shutdown each guest runs `/opt/ctf/selftest.sh`, which prints
  `CTF-SELFTEST <vm> RESULT=OK|FAIL` to the serial console.
- `lab.sh` watches the serial log (`~/asterisk-ctf/run/<vm>.serial.log`), reports
  the verdict, and lists any missing dependency. `verify` re-reads those logs.

## Flags and the secret
Flags are derived from `LAB_SECRET`, never stored in the repo. The first
`provision` generates a random secret in `.env` (gitignored); use `--secret KEY`
or `LAB_SECRET=KEY` to choose it. A disk keeps the flags it was first provisioned
with, so changing the secret means `./lab.sh rotate`. Details: `docs/ANTI-AI.md`.

## Lab mode vs provision mode
- **provision**: NAT online, one-time, installs everything.
- **lab** (`up`): isolated hub nic only — no host/internet route. This is the
  sandbox students use.

## Minimal footprint
All three VMs share ONE ~350 MB Debian 12 cloud base image; each VM is a thin
qcow2 overlay on top. `clean` removes overlays/seeds but keeps the base image.

## Local models (optional, offline)
The attacker can run local models with no network at exercise time:
- `whisper` (default): offline speech-to-text for the flag audio.
- `full`: adds an ollama LLM analyst. Enable at provision:
  `CTF_MODELS=full ./lab.sh provision attacker`  (or `none` to stay minimal).
See `docs/TESTING.md` for how model output is kept verifiable.

## Common operations
```bash
./lab.sh up dumper attacker      # boot a subset
./lab.sh down                    # graceful ACPI shutdown of all
./lab.sh provision attacker      # re-provision one VM
./lab.sh rotate                  # new flags: rebuilds the target, then reload CTFd
./lab.sh clean                   # tear down overlays/seeds (keep base image)
```

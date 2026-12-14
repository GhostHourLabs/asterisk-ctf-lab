# Testing & verification

Three layers, cheapest first. "Verify the work and correct where needed" is
built into each layer, including the local models.

## One command: the end-to-end suite

Everything below is wrapped by a single profile-aware runner that works both as
an **automated gate** and as a **manual runbook**:

```bash
./tests/e2e/run-tests.sh                       # static gate (no VM) — what CI runs
./tests/e2e/run-tests.sh --vm                  # add the boot-level layers (needs KVM)
./tests/e2e/run-tests.sh --profile fullchain --vm
```

It runs eight modules covering the full test plan — **build, provisioning,
network/segmentation, end-to-end attack path, hardening/negative, reset, the
fullchain pivot, and the browser practice range**. Boot-level checks print the
exact commands + the evidence each must produce when run without `--vm`, so the
suite doubles as the manual procedure. Modules for parts not in the checkout
(e.g. the fullchain VMs before PR #5 merges) **skip cleanly**. Full details,
resource requirements, and timing: [`../tests/e2e/README.md`](../tests/e2e/README.md).
The master results matrix and how to read it: [`VALIDATION.md`](VALIDATION.md).

The three layers below are what that suite automates — kept here as the
conceptual model.

## 1. Static validation — no VM, no root, no QEMU
```bash
./lab.sh validate      # == common/validate.sh
```
Checks, over the whole tree:
- `bash -n` on every `*.sh` (including scripts embedded in cloud-init).
- `ast.parse` on every embedded Python.
- each `cloud-init-user-data.yaml` parses, starts with `#cloud-config`, and every
  `write_files` entry decodes.
- `power_state: poweroff` present (WARN if not — that VM won't self-terminate).
- advisory `shellcheck` and `cloud-init schema` **if** those tools are installed.

Run this on any machine (it needs only `python3` + PyYAML). It is the gate in
`./lab.sh all`. **Status: the whole tree passes today** (dumper 10, attacker 15,
target 12 embedded scripts valid; one WARN on the target's missing power_state).

## 2. Provisioning self-test — needs a QEMU host
Each VM proves its own dependencies landed. During the provision boot
`/opt/ctf/selftest.sh` runs and prints `CTF-SELFTEST <vm> RESULT=OK|FAIL` plus a
`<vm>-dep <tool>=ok|MISSING` line per tool. `./lab.sh provision` / `verify`
parse these from the serial logs and surface failures with the exact missing
tool. No manual poking required.

## 3. Integration (end-to-end) — needs a QEMU host with the lab up
With all three VMs `up`:
```bash
# on the dumper: capture a real victim call and confirm media crossed the hub
sudo systemctl start ctf-capture
/opt/ctf/victim-call.sh both
sudo systemctl stop ctf-capture
/opt/ctf/sip-summary.sh /var/captures/lab-*.pcap   # expect SIP + SDES a=crypto
```
A passing integration run shows: SIP dialogs 120→700 and 121→701, an SDES
`a=crypto` line for the 120 call, and a DTLS handshake for the 121 call.

## Verifying the LOCAL MODELS (important)
Model output is a hint, never ground truth. The tools enforce this:
- `analyst.sh <pcap>` prints the raw tshark **GROUND TRUTH first**, then the LLM
  reading, and tells you to check every value (IPs/keys/exts) against it. The
  prompt forbids inventing values; discard anything not in the facts.
- `transcribe.sh <wav>` keeps the WAV so you can listen and confirm the
  transcript. For flag-critical audio, confirm by ear, not by the transcript alone.

## Environment note / limitation
These tests that boot VMs require a Linux host with QEMU (KVM strongly
preferred). They were authored and **statically** validated in a container that
has no QEMU/KVM, so the boot-level layers (2 and 3) have **not yet been executed
here** — run them on a QEMU host with `./tests/e2e/run-tests.sh --vm`, or ask and
they can be driven on a linked machine.

Layer 1 (static) **and** the browser practice-range headless smoke
(`tests/e2e/08-practice-site.sh`, which needs no QEMU) have been run here and
pass for both the `voice-foothold` and `fullchain` profiles.

# End-to-end test suite (`tests/e2e/`)

A single harness that tests the whole lab, usable **two ways**:

- as an **automated runner** — `./tests/e2e/run-tests.sh` — that prints a PASS/FAIL
  summary and exits non-zero on any failure, and
- as a **manual runbook** — every module that needs a booted VM prints the exact
  commands and the evidence each step must produce, so an instructor can walk the
  same checks by hand on a QEMU host.

The suite is **profile-aware** (`voice-foothold` default, `fullchain`) and
**self-discovering**: modules that depend on VMs not present in the checkout
(e.g. the fullchain pivot VMs before PR #5 merges) **skip cleanly** rather than
fail, and light up automatically once those files land.

## Quick start

```bash
# fast static gate — no VM, no root; this is exactly what CI runs
./tests/e2e/run-tests.sh

# full boot-level run on a KVM-capable host
./tests/e2e/run-tests.sh --vm

# the assumed-breach track
./tests/e2e/run-tests.sh --profile fullchain --vm

# just a couple of modules
./tests/e2e/run-tests.sh 01 08
```

Options: `--static` (default), `--vm` (needs QEMU/KVM), `--fetch` (really
download + checksum the base images), `--profile voice-foothold|fullchain`.

## The eight modules (the 7 test categories + the browser range)

| # | Module | Category | Static (CI) | Needs KVM |
|---|--------|----------|:-----------:|:---------:|
| 01 | `01-build.sh`        | **Build** — images/checksums, all syntax, flags planted, CTFd, practice files | ✅ | fetch opt. |
| 02 | `02-provision.sh`    | **Provisioning** — documented resources, self-test per VM, measured RAM/time | ✅ (contract) | ✅ (boot) |
| 03 | `03-network.sh`      | **Network** — lab-mode isolation, ports per segment, no internet egress | ✅ (contract) | ✅ (probe) |
| 04 | `04-attack-path.sh`  | **Attack path** — each stage→tool→flag→evidence, both SRTP paths differ | ✅ (map) | ✅ (run) |
| 05 | `05-hardening.sh`    | **Hardening / negative** — hardened profile closes the pivot, same attack fails | ✅ (diff) | ✅ (prove) |
| 06 | `06-reset.sh`        | **Reset** — clean is scoped, re-run is identical, timing recorded | ✅ (logic) | ✅ (compare) |
| 07 | `07-fullchain.sh`    | **Fullchain** — office01→voiceops01→PBX pivot, keypair, segmentation, flags | ✅ (static) | ✅ (pivot) |
| 08 | `08-practice-site.sh`| **Browser range** — no dead consoles, no JS errors, tools respond (headless) | ✅ | n/a |

Module 08 runs a real headless browser (`practice-smoke.js`, Playwright/Chromium)
with **no QEMU needed**, so the browser "consoles" are exercised on every push.
If node/Playwright is absent it skips.

## Resource requirements

| What | CPU | RAM | Disk | Time (KVM) | Time (TCG) |
|------|-----|-----|------|-----------|-----------|
| Static suite (`--static`) | any | ~256 MB | repo only | < 30 s | — |
| Base-image fetch (`--fetch`) | any | — | ~1.5 GB | 1–5 min (network) | — |
| Provision, voice-foothold (3 VMs) | 2+ | **3 GB/VM at provision** (whisper.cpp build on attacker) | ~8 GB/overlay | ~15–30 min | hours |
| Lab mode, voice-foothold | 3× 1 | **1 GB/VM** (measured by module 02) | overlays | boot ~1 min | slow |
| Provision, fullchain (5 VMs) | 2+ | 3 GB/VM provision; office01/voiceops01 are thin | +2 overlays | +~5–10 min | hours |

Numbers above are the **documented** contract; module 02 records the **measured**
provision wall-clock and per-VM lab-mode RSS on your host so the docs stay honest.

## Interpreting results

- **PASS** — the check held. **FAIL** — a real defect; the line prints the failing
  command / the missing string. **SKIP** — not applicable here (no KVM, no node,
  or a profile VM absent); never counts as failure.
- The suite exits non-zero **only** on FAIL, so CI is green with many expected
  SKIPs on a no-VM runner.
- Boot-level modules without `--vm` print their **runbook** and skip — that text
  is the manual procedure and the evidence contract for a human on a QEMU host.

## CI vs KVM

`.github/workflows/ci.yml` runs the static layers + the headless browser smoke on
every push/PR, for **both** profiles. The boot-level layers (`--vm`) need
`/dev/kvm`; run them on a KVM host or a self-hosted runner. See
[`../../docs/TESTING.md`](../../docs/TESTING.md) and
[`../../docs/VALIDATION.md`](../../docs/VALIDATION.md).

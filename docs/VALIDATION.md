# Validation & results matrix

The single reference for **how the whole lab is proven to work**, how to read the
results, and what it costs to run. Pairs with [`TESTING.md`](TESTING.md) (the
three-layer model) and the suite runbook
[`../tests/e2e/README.md`](../tests/e2e/README.md).

Everything here is driven by one command:

```bash
./tests/e2e/run-tests.sh [--vm] [--fetch] [--profile voice-foothold|fullchain]
```

## 0. Static validation (no VM, no root — runs in CI)

Runs anywhere; the gate in `./lab.sh all` and in `.github/workflows/ci.yml`:

```bash
./lab.sh validate           # whole tree, profile-aware (set LAB_PROFILE=fullchain)
./ctfd/validate.sh          # the scoreboard platform
./tests/e2e/run-tests.sh    # the end-to-end suite, static layers + browser smoke
# expect each to end: "ALL ... PASSED" / "RESULT: PASS"
```

`lab.sh validate` checks shell + python syntax, that every cloud-init parses and
its embedded scripts are sane, and (profile-aware) that the active profile's VMs
are present. The browser practice range is additionally exercised in a **real
headless browser** (no QEMU needed) — see §6.

## 1. The results matrix (what proves what)

| Category | Module | Proves | Independent evidence |
|----------|--------|--------|----------------------|
| Build | `01-build` | images/checksums declared+verified, all syntax clean, flags planted, CTFd valid, practice files present | validator exit codes; flag tokens in `target/` cloud-init |
| Provisioning | `02-provision` | each VM boots, installs tools, self-reports OK on documented resources | `CTF-SELFTEST <vm> RESULT=OK` in the serial log; measured RSS/time |
| Network | `03-network` | right ports per segment, lab mode has **no** internet egress, segments isolated | `nmap` from attacker; absent default route; mcast hub config |
| Attack path | `04-attack-path` | each stage runnable from its start box, flag + evidence recovered | pcap on disk, `a=crypto` in summary, decrypted WAV, spoken flag |
| Hardening | `05-hardening` | the hardened profile makes the **same** attack fail for the right reason | SSH refused from office LAN after `voiceops-harden.sh` |
| Reset | `06-reset` | `clean` → re-run yields identical verdicts; base image preserved | identical self-test verdict strings across two runs |
| Fullchain | `07-fullchain` | office01→voiceops01→PBX pivot wired; keypair matches; flags access-gated | matching ed25519 key; LFI-only flag; FORWARD=drop |
| Browser range | `08-practice-site` | no dead consoles, no JS errors, simulated tools respond | headless window-open + command-output report |

## 2. Reading the output

- **PASS** held · **FAIL** real defect (the line prints the failing command or the
  missing string) · **SKIP** not applicable here (no KVM, no node, or a profile VM
  absent) and never a failure.
- The run exits non-zero **only** on FAIL. A clean no-VM runner shows many
  expected SKIPs and still `RESULT: PASS`.
- Without `--vm`, each boot-level module prints its **runbook** (the exact
  commands + the evidence each step must produce) and skips — that is the manual
  procedure for a human on a QEMU host.

## 3. Resource requirements & timing

| Run | CPU | RAM | Disk | Time (KVM) |
|-----|-----|-----|------|-----------|
| Static suite | any | ~256 MB | repo | < 30 s |
| Base-image fetch (`--fetch`) | any | — | ~1.5 GB | 1–5 min |
| Provision voice-foothold (3 VMs) | 2+ | **3 GB/VM** (whisper.cpp build) | ~8 GB/overlay | ~15–30 min |
| Lab mode voice-foothold | 3×1 | **1 GB/VM** (measured, §module 02) | overlays | ~1 min boot |
| Provision fullchain (5 VMs) | 2+ | 3 GB/VM; office01/voiceops01 thin | +2 overlays | +~5–10 min |

Module 02 records the **measured** provision wall-clock and per-VM lab-mode RSS
on your host, so these figures stay grounded rather than guessed.

---

# Fullchain profile (assumed-breach track)

The `fullchain` profile adds `office01` + `voiceops01` for a realistic
kill-chain: office LAN → voice-ops bastion → PBX. The 3-VM `voice-foothold` lab
is unchanged and still the default. (This section merges with the fullchain
track's own validation notes; keep it in step with `docs/SCENARIOS.md` and
`docs/DEFENDER.md`.)

## F1. Clean build

```bash
LAB_PROFILE=fullchain ./lab.sh all        # deps → fetch → validate → provision(5) → verify → up
```

Nothing new on the host: both new guests use the same Debian 12 base image as
`dumper`/`attacker`, and each runs in the 1 GB lab-mode default.

## F2. Healthy provision

`./lab.sh verify` (or `./tests/e2e/run-tests.sh --profile fullchain --vm`) must
report OK for every VM:

```
CTF-SELFTEST target     RESULT=OK
CTF-SELFTEST dumper     RESULT=OK
CTF-SELFTEST attacker   RESULT=OK
CTF-SELFTEST office01   RESULT=OK
CTF-SELFTEST voiceops01 RESULT=OK
```

## F3. Pivot flag checks (operator answer key)

| Flag | Planted on | Reachable only after |
|------|-----------|----------------------|
| `FLAG{0ff1ce_h3lpd3sk_lfi}` | `office01` helpdesk-owned file (mode 0640) | exploiting the helpdesk LFI (not readable as `analyst`) |
| `FLAG{p1v0t_t0_v01ce0ps_jump}` | `voiceops01:/home/svcdeploy/BASTION-README.txt` | landing a shell on the bastion |

```bash
# office01: must NOT be readable as analyst, only via the LFI / as root
sudo -u analyst cat /opt/helpdesk/private/notes.txt   # -> Permission denied (correct)
sudo cat          /opt/helpdesk/private/notes.txt     # -> FLAG{0ff1ce_h3lpd3sk_lfi}
```

Module 07 asserts the VM-side planting + access model statically; the live pivot
run is in its `--vm` runbook. Wire the two pivot flags into
`ctfd/setup/challenges.yaml` only if the fullchain track is scored.

## F4. Segmentation holds

```bash
cat /proc/sys/net/ipv4/ip_forward            # voiceops01 -> 0 (does not route)
sudo nft list ruleset                        # FORWARD policy drop; office LAN L2-isolated from voice VLAN
```

Vulnerable profile: bastion accepts tcp/22 from the office LAN (the intended
pivot). Hardened profile (`voiceops-harden.sh`): tcp/22 only from the mgmt host —
module 05 proves the pivot then fails. See [`DEFENDER.md`](DEFENDER.md).

## F5. Reset

```bash
LAB_PROFILE=fullchain ./lab.sh down && LAB_PROFILE=fullchain ./lab.sh clean
```

`clean` drops overlays + seeds (keeps the base image); re-running `all` gives a
pristine lab. Module 06 proves a reset reproduces identical self-test verdicts.

## Known limitation

Boot-level and live-pivot checks need a KVM-capable host. The static layers,
the addressing model, and the browser range smoke were run here and pass for both
profiles; the `--vm` layers must be run on a QEMU host (or a linked machine).

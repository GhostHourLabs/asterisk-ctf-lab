# Lab topology & conventions

> Shared contract between all three VMs. The **target** VM (Asterisk CTI/SIP
> frontend) is built in a separate thread and must follow the addressing and
> keying conventions below for the capture/attack path to work.

## Network

All VMs attach to one isolated virtual Ethernet segment implemented as a QEMU
**socket multicast** network (`mcast=230.13.37.1:13370`). This behaves like a
**hub**: every frame is seen by every VM, which is what lets the dumper sniff
traffic it is not addressed to. The segment is link-local to the QEMU host and
has **no route to the host or the internet** during a `lab` run — the sandbox.

```
            ┌──────────────── isolated hub (10.13.37.0/24) ────────────────┐
            │                                                              │
   ┌────────┴────────┐      ┌─────────────────┐      ┌────────────────────┐
   │  target (.10)   │      │  dumper (.20)   │      │  attacker (.30)    │
   │ Asterisk CTI/SIP│      │ tcpdump/tshark  │      │ sipvicious/srtp/   │
   │   [other thread]│      │ sngrep, extract │      │ scapy replay       │
   └─────────────────┘      └─────────────────┘      └────────────────────┘
```

| VM       | Hostname | IP           | MAC                 |
|----------|----------|--------------|---------------------|
| target   | target   | 10.13.37.10  | 52:54:00:13:37:10   |
| dumper   | dumper   | 10.13.37.20  | 52:54:00:13:37:20   |
| attacker | attacker | 10.13.37.30  | 52:54:00:13:37:30   |

Change these in `common/lib.sh` (one place) if you re-address the lab.

## Fullchain profile (optional second segment)

The default lab above is the `voice-foothold` profile and is unchanged. The
optional `fullchain` profile (`LAB_PROFILE=fullchain`) adds an **office LAN** and
two VMs for the assumed-breach pivot chain (see [`SCENARIOS.md`](SCENARIOS.md),
[`THREAT_MODEL.md`](THREAT_MODEL.md)). A second, independent hub
(`mcast=230.13.20.1:13200`, `10.13.20.0/24`) models the office network; it is
isolated at L2 from the voice VLAN. `voiceops01` is the only dual-homed host and
acts as the bastion / policy boundary (it does **not** route).

```
   OFFICE LAN 10.13.20.0/24 (hub 230.13.20.1:13200)   VOICE VLAN 10.13.37.0/24 (hub 230.13.37.1:13370)
   ┌─────────────────────────────┐                    ┌──────────────────────────────────┐
   │ attacker   .30 (fullchain)  │                    │ target .10 · dumper .20            │
   │ office01   .50              │                    │                                    │
   │ voiceops01 office0 .40 ─────┼──── bastion ───────┼──── voiceops01 voice0 .40          │
   └─────────────────────────────┘ FORWARD=drop       └──────────────────────────────────┘
```

| VM         | Hostname   | Office IP / MAC                       | Voice IP / MAC                        |
|------------|------------|---------------------------------------|---------------------------------------|
| office01   | office01   | 10.13.20.50 / 52:54:00:13:20:50       | —                                     |
| voiceops01 | voiceops01 | 10.13.20.40 / 52:54:00:13:20:40       | 10.13.37.40 / 52:54:00:13:37:40       |
| attacker¹  | attacker   | 10.13.20.30 / 52:54:00:13:20:30       | (voice-foothold: 10.13.37.30)         |

¹ In `fullchain` the attacker box starts on the **office** LAN (its primary NIC
`lab0` is simply attached to the office hub); in `voice-foothold` it is on the
voice VLAN exactly as before. One profile switch, no change to its tooling.

All of this is defined once in `common/lib.sh`.

## Two boot modes

- **provision** — adds a user-mode NAT nic so cloud-init can `apt install` and
  build tools. Run once per VM.
- **lab** — isolated hub nic only. No internet. This is the sandboxed mode
  students use.

## Assumed signaling / media (confirm against the target build)

- **SIP** on UDP/5060, cleartext (so recon + enumeration are in scope).
- **SRTP keying = BOTH paths are in scope** (confirmed by GhostHourSec — train both,
  higher points for the harder one):
  - **SDES (easy, stage 5a)**: the media key travels in the SDP `a=crypto` line
    over cleartext SIP; `srtp-crack.sh` lifts it directly.
  - **DTLS-SRTP (hard, stage 5b)**: the key is negotiated encrypted, so it is
    **not** in signaling. Instead the CTI logs must leak a crackable hash whose
    recovered secret yields the DTLS keying material. `cti-crack.sh` cracks the
    hash; `srtp-dtls-decrypt.sh` decrypts given a keylog or exported SRTP key.
    **Open:** the target build must decide exactly what the logs leak — a DTLS
    (pre-)master-secret keylog, or an exported SRTP master key — so the two
    sub-cases of `srtp-dtls-decrypt.sh` match reality.
- **CTI** is read here as **Asterisk AMI** (TCP/5038) and/or **ARI** (HTTP
  8088/8089). The capture filter records these when they are in cleartext. For
  5b the Asterisk logs (full/messages, or AMI/ARI) must contain the leaked hash.
- **Audio codec** assumed **PCMU (G.711 µ-law), 8 kHz** for media extraction.

These are assumptions — see the thread for the remaining open question (5b leak).

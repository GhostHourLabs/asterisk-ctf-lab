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

## Two boot modes

- **provision** — adds a user-mode NAT nic so cloud-init can `apt install` and
  build tools. Run once per VM.
- **lab** — isolated hub nic only. No internet. This is the sandboxed mode
  students use.

## Assumed signaling / media (confirm against the target build)

- **SIP** on UDP/5060, cleartext (so recon + enumeration are in scope).
- **SRTP keying = BOTH paths are in scope** (confirmed by GhostHourSec — train both,
  higher points for the harder one):
  - **SDES (medium-hard, level 3)**: the media key travels in the SDP `a=crypto`
    line over cleartext SIP; the student recovers it from the signaling, then
    `srtp-crack.sh` decrypts the media once given that key.
  - **DTLS-SRTP (hard, level 4)**: the key is negotiated inside the handshake
    with forward secrecy (ECDHE), so it is **not** in signaling and cannot be
    brute-forced — and there is **no planted key leak**. The weakness is trust,
    not crypto: the peer DTLS fingerprint rides in the cleartext, unauthenticated
    SIP/SDP, so an on-path attacker controls which certificate each leg trusts.
    The realistic solve is an active DTLS-SRTP MITM (`mitm/`); a credential pivot
    (register as a cracked endpoint and terminate DTLS as a legitimate peer) is an
    equally valid path. `srtp-dtls-decrypt.sh` decrypts once a leg's SRTP key has
    been exported.
- **CTI** is read here as **Asterisk AMI** (TCP/5038) and/or **ARI** (HTTP
  8088/8089). The capture filter records these when they are in cleartext — the
  level-2 flag rides a cleartext AMI beacon. (The DTLS level plants no leak in
  these logs; its solve is the active MITM / credential pivot above.)
- **Audio codec** assumed **PCMU (G.711 µ-law), 8 kHz** for media extraction.

These match the target build as finalised (DTLS = realistic active MITM, no leak).

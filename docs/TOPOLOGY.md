# Lab topology & conventions

> Shared contract between all three VMs. The **target** VM (Asterisk CTI/SIP
> frontend) is built in a separate thread and must follow the addressing and
> keying conventions below for the capture/attack path to work.

## Network

All VMs attach to one isolated virtual Ethernet segment implemented as a QEMU
**socket multicast** network (`mcast=230.13.37.1:13370`). This behaves like a
**hub**: every frame is seen by every VM, which is what lets the dumper sniff
traffic it is not addressed to. The hub is pinned to the host loopback
(`localaddr=127.0.0.1`), so frames never reach the host's physical LAN, and it
has **no route to the host or the internet** during a `lab` run — the sandbox.
Every VM also runs a default-deny firewall that only allows the lab segments.
See [SECURITY.md](SECURITY.md).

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
  build tools. Run once per VM. The guest firewall limits that nic to public
  HTTP/HTTPS + QEMU's DNS; the host (`10.0.2.2`), private LANs and cloud
  metadata stay blocked.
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
